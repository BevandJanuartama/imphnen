"""CLI scout.

  python -m scout run
  python -m scout export --status siap_submit [--status valid ...] [--out file.csv]

Konfigurasi dibaca dari environment (lihat .env.example). Tidak ada pengiriman
otomatis ke form mana pun: `run` hanya mencari, memeriksa, dan menyimpan.
"""

import argparse
import os
import sys

import time
from urllib.parse import urlsplit

from .canonical import canonicalize
from .ctlog import CT_KEYWORDS, crt_domains, domains_to_urls
from .extract import extract_links
from .feeds import load_feeds
from .fetch import Fetcher, DomainThrottle, is_blocked_host
from .gemini import classify_gemini
from .pipeline import run_scan
from .queries import QUERIES
from .search import SearchUnavailable, google_cse_search
from .storage import SupabaseRestStore, export_csv

DEFAULT_UA = "ScoutVerifikasi/0.1"
MAX_LINKS_PER_SEED = 200
CRT_PAUSE_SECONDS = 3.0


class _CachedFetcher:
    """Membungkus Fetcher agar halaman seed yang sudah diambil tidak diminta dua kali."""

    def __init__(self, inner):
        self.inner = inner
        self.cache = {}

    @property
    def pages_fetched(self):
        return self.inner.pages_fetched

    def fetch_html(self, url):
        if url not in self.cache:
            self.cache[url] = self.inner.fetch_html(url)
        return self.cache[url]


def _seed_links(seed_url, page, log):
    """Link keluar dari halaman seed: beda host, bukan domain yang diabaikan, tanpa duplikat."""
    seed_host = (urlsplit(seed_url).hostname or "").lower()
    out, seen = [], set()
    for link in extract_links(page.html or "", seed_url):
        host = (urlsplit(link).hostname or "").lower()
        if not host or host == seed_host or is_blocked_host(host):
            continue
        try:
            c = canonicalize(link)
        except (ValueError, TypeError):
            continue
        if c in seen:
            continue
        seen.add(c)
        out.append(link)
        if len(out) >= MAX_LINKS_PER_SEED:
            break
    log(f"[seed] {seed_url}: {len(out)} link keluar")
    return out


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name, "").strip()
    try:
        return max(1, int(raw)) if raw else default
    except ValueError:
        sys.exit(f"{name} harus berupa angka")


def _require(names):
    missing = [n for n in names if not os.environ.get(n, "").strip()]
    if missing:
        sys.exit("Env belum di-set: " + ", ".join(missing))


def run_until_target(queries, search_all, fetcher, store, per_round, target, max_rounds,
                     classify_mid=None, log=print):
    """Ulangi run_scan sampai jumlah kandidat di database mencapai target.

    Tiap ronde punya anggaran halaman sendiri (per_round). Berhenti jika target
    tercapai, batas ronde habis, atau satu ronde tidak mengambil halaman baru
    (artinya semua URL dari sumber sudah pernah diperiksa).
    """
    last = None
    for rnd in range(1, max_rounds + 1):
        total = store.count_candidates()
        log(f"[ronde {rnd}] kandidat di database: {total} / target {target}")
        if total >= target:
            break
        before = fetcher.pages_fetched
        last = run_scan(queries, search_all, fetcher, store, before + per_round,
                        classify_mid=classify_mid, log=log)
        if fetcher.pages_fetched == before:
            log("Ronde ini tidak menemukan halaman baru. Berhenti.")
            break
    return last


def cmd_run(args) -> int:
    feeds = getattr(args, "feeds", None) or []
    seeds = getattr(args, "seeds", None) or []
    crt_kws = list(CT_KEYWORDS) if getattr(args, "crt", False) else []
    key = os.environ.get("GOOGLE_CSE_KEY", "").strip()
    cx = os.environ.get("GOOGLE_CSE_CX", "").strip()
    has_cse = bool(key and cx)
    pivot = getattr(args, "pivot", False)
    if not feeds and not seeds and not crt_kws and not pivot and not has_cse:
        _require(["GOOGLE_CSE_KEY", "GOOGLE_CSE_CX"])  # tanpa sumber lain, CSE wajib
    _require(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"])
    user_agent = os.environ.get("SCOUT_USER_AGENT", "").strip() or DEFAULT_UA
    max_pages = _env_int("SCOUT_MAX_PAGES", 30)
    allow = {d.strip().lower() for d in os.environ.get("SCOUT_ALLOW_DOMAINS", "").split(",") if d.strip()}
    gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
    gemini_model = os.environ.get("GEMINI_MODEL", "").strip() or "gemini-3.8-flash"

    def search(q):
        return google_cse_search(q, key, cx, user_agent=user_agent)

    fetcher = _CachedFetcher(Fetcher(user_agent, throttle=DomainThrottle(), allow_domains=allow))
    classify_mid = None
    if gemini_key:
        classify_mid = lambda t, x, v: classify_gemini(t, x, v, gemini_key, gemini_model)  # noqa: E731

    queries = list(QUERIES) if has_cse else []
    if not has_cse and not (feeds or seeds or crt_kws):
        print("GOOGLE_CSE_KEY/CX kosong: pencarian dilewati.", file=sys.stderr)
    feed_urls = {}
    if feeds:
        feed_urls.update(load_feeds(feeds))

    # Mode seed: halaman seed sendiri + link keluar (satu lompatan, tanpa mengikuti lagi)
    for s in seeds:
        page = fetcher.fetch_html(s)
        if page.skipped_reason or not page.html:
            print(f"[seed] {s} dilewati: {page.skipped_reason or 'kosong'}", file=sys.stderr)
            feed_urls[f"seed:{s}"] = [s]
            continue
        feed_urls[f"seed:{s}"] = [s] + _seed_links(s, page, lambda m: print(m, file=sys.stderr))

    # Pivot: kandidat judi yang sudah tersimpan dijadikan seed untuk satu lompatan lagi
    if getattr(args, "pivot", False):
        store_p = SupabaseRestStore(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
        judi_rows = store_p._request("GET", {
            "select": "url", "category": "eq.judi_online",
            "order": "score.desc,id.asc", "limit": str(args.pivot_limit),
        }) or []
        for row in judi_rows:
            s = row["url"]
            if f"seed:{s}" in feed_urls:
                continue
            page = fetcher.fetch_html(s)
            if page.skipped_reason or not page.html:
                continue
            feed_urls[f"seed:{s}"] = [s] + _seed_links(s, page, lambda m: print(m, file=sys.stderr))
        print(f"[pivot] {len(judi_rows)} kandidat judi dipakai sebagai seed", file=sys.stderr)

    # Mode crt.sh: domain dari log sertifikat publik yang mengandung kata kunci
    for kw in crt_kws:
        try:
            domains = crt_domains(kw, user_agent)
        except Exception as e:  # noqa: BLE001 - crt.sh sering sibuk, jangan hentikan run
            print(f"[crt] {kw} gagal: {type(e).__name__}", file=sys.stderr)
            domains = []
        feed_urls[f"crt:{kw}"] = domains_to_urls(domains)
        print(f"[crt] {kw}: {len(domains)} domain", file=sys.stderr)
        time.sleep(CRT_PAUSE_SECONDS)

    queries += list(feed_urls)

    def search_all(q):
        if q in feed_urls:
            return [{"url": u, "title": "", "snippet": ""} for u in feed_urls[q]]
        return search(q)

    store = SupabaseRestStore(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    # Bersihkan cache lama dulu supaya URL itu diperiksa ulang dengan ambang terbaru
    prune_days = _env_int("SCOUT_PRUNE_DAYS", 0) if os.environ.get("SCOUT_PRUNE_DAYS", "").strip() else 0
    if prune_days > 0:
        n = store.prune_scanned(PRUNABLE, prune_days)
        print(f"[prune] {n} cache lama (> {prune_days} hari) dihapus", file=sys.stderr)
    target = getattr(args, "target", None)
    if target is None:
        target = _env_int("SCOUT_TARGET_CANDIDATES", 0) if os.environ.get("SCOUT_TARGET_CANDIDATES", "").strip() else 0
    try:
        if target and target > 0:
            max_rounds = _env_int("SCOUT_MAX_ROUNDS", 20)
            stats = run_until_target(queries, search_all, fetcher, store, max_pages, target,
                                     max_rounds, classify_mid=classify_mid)
        else:
            stats = run_scan(queries, search_all, fetcher, store, max_pages,
                             classify_mid=classify_mid)
    except SearchUnavailable as e:
        print(f"BERHENTI: {e}", file=sys.stderr)
        print("Google CSE tidak bisa dipakai. Lihat README bagian 'Pencarian' untuk alternatif.",
              file=sys.stderr)
        return 3

    print("--- ringkasan ---")
    print(f"hasil pencarian        : {stats.searched}")
    print(f"URL unik (canonical)   : {stats.unique_urls}")
    print(f"sudah di database      : {stats.skipped_known}")
    print(f"halaman diambil        : {stats.pages_fetched}")
    print(f"dilewati saat ambil    : {sum(stats.skipped_fetch.values())} {dict(stats.skipped_fetch)}")
    print(f"di bawah ambang        : {stats.below_threshold}")
    print(f"panggilan Gemini       : {stats.gemini_calls}")
    print(f"disimpan (baru)        : {stats.saved}")
    return 0


PRUNABLE = ["bawah_ambang", "dilewati"]


def cmd_prune(args) -> int:
    _require(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"])
    store = SupabaseRestStore(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    results = args.results or PRUNABLE
    n = store.prune_scanned(results, args.older_than_days)
    umur = f" yang lebih dari {args.older_than_days} hari" if args.older_than_days else ""
    print(f"dihapus dari scanned_urls{umur} ({', '.join(results)}): {n}")
    return 0


def cmd_count(args) -> int:
    _require(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"])
    store = SupabaseRestStore(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    print(store.count_candidates())
    return 0


def cmd_export(args) -> int:
    _require(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"])
    store = SupabaseRestStore(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    out = open(args.out, "w", newline="", encoding="utf-8") if args.out else sys.stdout
    try:
        n = export_csv(store, args.status, out)
    finally:
        if args.out:
            out.close()
    print(f"{n} baris diekspor", file=sys.stderr)
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="scout", description="Scout kandidat situs ilegal untuk verifikasi manual")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_run = sub.add_parser("run", help="cari, periksa, simpan kandidat")
    p_run.add_argument("--feeds", nargs="+", choices=["openphish", "phishtank"],
                       help="tambahkan URL dari feed publik (phishing)")
    p_run.add_argument("--seeds", nargs="+", metavar="URL",
                       help="halaman awal (mis. situs nonton); scout memeriksa halaman itu dan link keluarnya")
    p_run.add_argument("--pivot", action="store_true",
                       help="pakai kandidat judi yang sudah tersimpan sebagai seed (satu lompatan lagi)")
    p_run.add_argument("--pivot-limit", type=int, default=100,
                       help="jumlah maksimal kandidat judi untuk --pivot (default 100)")
    p_run.add_argument("--target", type=int, default=None,
                       help="ulangi scan sampai kandidat di database mencapai angka ini (atau env SCOUT_TARGET_CANDIDATES)")
    p_run.add_argument("--crt", action="store_true",
                       help="ambil domain dari log sertifikat publik (crt.sh) untuk kata kunci judi")
    p_run.set_defaults(func=cmd_run)

    p_prune = sub.add_parser("prune", help="hapus cache scanned_urls (bawah_ambang dan dilewati secara default)")
    p_prune.add_argument("--results", nargs="+", choices=["kandidat", "bawah_ambang", "dilewati"],
                         help="hasil yang dihapus (default: bawah_ambang dilewati)")
    p_prune.add_argument("--older-than-days", type=int, default=0,
                         help="hanya hapus yang lebih tua dari N hari (default 0 = semua)")
    p_prune.set_defaults(func=cmd_prune)

    p_cnt = sub.add_parser("count", help="cetak jumlah kandidat di database")
    p_cnt.set_defaults(func=cmd_count)

    p_exp = sub.add_parser("export", help="ekspor CSV untuk status tertentu")
    p_exp.add_argument("--status", action="append", required=True,
                       choices=["pending", "siap_submit", "sudah_submit", "valid", "ditolak", "duplikat"],
                       help="bisa diulang: --status siap_submit --status valid")
    p_exp.add_argument("--out", help="file tujuan (default: stdout)")
    p_exp.set_defaults(func=cmd_export)

    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
