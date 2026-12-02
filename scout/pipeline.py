"""Alur utama `run`: cari -> periksa -> simpan.

Dependensi (search, fetcher, store, klasifikasi Gemini) disuntikkan agar bisa diuji
tanpa jaringan dan tanpa database. Tidak ada pengiriman otomatis ke form apa pun.
"""

from dataclasses import dataclass, field
from typing import Callable, Dict, Iterable, List, Optional, Set

from .canonical import canonicalize
from .classifier import Verdict, classify, is_candidate, needs_gemini
from .extract import extract


@dataclass
class RunStats:
    searched: int = 0          # total hasil pencarian
    unique_urls: int = 0       # setelah dedupe canonical dalam run ini
    skipped_known: int = 0     # sudah ada di database
    pages_fetched: int = 0
    skipped_fetch: Dict[str, int] = field(default_factory=dict)
    below_threshold: int = 0
    saved: int = 0
    gemini_calls: int = 0

    def skip(self, reason: str) -> None:
        self.skipped_fetch[reason] = self.skipped_fetch.get(reason, 0) + 1


class Store:
    """Antarmuka penyimpanan. Implementasi nyata ada di storage.py."""

    def existing(self, canonicals: Iterable[str]) -> Set[str]:  # pragma: no cover - interface
        raise NotImplementedError

    def insert(self, row: dict) -> bool:  # pragma: no cover - interface
        raise NotImplementedError

    def scanned(self, canonicals: Iterable[str]) -> Set[str]:
        """URL yang sudah pernah diperiksa (di tabel scanned_urls). Default: tidak ada."""
        return set()

    def mark_scanned(self, rows: List[dict]) -> None:
        """Catat hasil pemeriksaan. Default: tidak mencatat apa-apa."""
        return None


def run_scan(
    queries: List[str],
    search: Callable[[str], List[dict]],
    fetcher,
    store: Store,
    max_pages: int,
    classify_mid: Optional[Callable[[str, str, Verdict], Verdict]] = None,
    log: Callable[[str], None] = print,
) -> RunStats:
    stats = RunStats()

    # 1) Cari dan dedupe internal memakai canonical
    pending = []  # (canonical, url, query)
    seen: Set[str] = set()
    for q in queries:
        results = search(q)  # SearchUnavailable dibiarkan naik: run berhenti
        stats.searched += len(results)
        for r in results:
            try:
                c = canonicalize(r["url"])
            except (ValueError, TypeError, KeyError):
                continue
            if c in seen:
                continue
            seen.add(c)
            pending.append((c, r["url"], q))
    stats.unique_urls = len(pending)

    # 2) Lewati yang sudah ada sebagai kandidat ATAU sudah pernah diperiksa
    known = store.existing([c for c, _, _ in pending])
    known |= store.scanned([c for c, _, _ in pending])

    # 3) Periksa halaman, batasi SCOUT_MAX_PAGES
    to_mark: List[dict] = []
    for c, url, query in pending:
        if c in known:
            stats.skipped_known += 1
            continue
        if fetcher.pages_fetched >= max_pages:
            log(f"Batas SCOUT_MAX_PAGES={max_pages} tercapai, berhenti.")
            break

        page = fetcher.fetch_html(url)
        if page.skipped_reason:
            stats.skip(page.skipped_reason)
            # Gagal jaringan dicoba lagi di run berikutnya; alasan lain dicatat
            if not page.skipped_reason.startswith("gagal ambil"):
                to_mark.append({"canonical": c, "result": "dilewati", "reason": page.skipped_reason})
            continue

        ex = extract(page.html or "")
        verdict = classify(ex.title, ex.text, is_news=ex.is_news)
        if classify_mid and needs_gemini(verdict):
            stats.gemini_calls += 1
            verdict = classify_mid(ex.title, ex.text, verdict)

        if not is_candidate(verdict):
            stats.below_threshold += 1
            to_mark.append({"canonical": c, "result": "bawah_ambang", "reason": verdict.category})
            continue

        inserted = store.insert({
            "canonical": c,
            "url": url,
            "title": ex.title[:300],
            "category": verdict.category,
            "score": verdict.score,
            "evidence": verdict.evidence,
            "query": query,
        })
        to_mark.append({"canonical": c, "result": "kandidat", "reason": verdict.category})
        if inserted:
            stats.saved += 1
            log(f"[simpan] {verdict.category} {verdict.score:.2f} {c}")
        else:
            stats.skipped_known += 1

    if to_mark:
        store.mark_scanned(to_mark)
    stats.pages_fetched = fetcher.pages_fetched
    return stats
