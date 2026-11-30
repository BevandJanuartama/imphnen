"""Klasifikasi awal berbasis aturan lokal (tanpa AI).

- Skor dihitung dari kata kunci per kategori, dikelompokkan per jenis indikasi.
- Kategori hanya berlaku jika minimal DUA jenis indikasi (grup) cocok.
- Halaman berita (tag <article>, tanggal publikasi, og:type=article) diberi skor rendah.
- Teks halaman hanya dibaca sebagai data.
"""

import re
from dataclasses import dataclass, field
from typing import Dict, List, Tuple

MIN_GROUPS = 2
NEWS_PENALTY = 0.2
SAVE_THRESHOLD = 0.35     # di bawah ini tidak disimpan sebagai kandidat
GEMINI_LOW = 0.35         # band tengah untuk klasifikasi Gemini (opsional)
GEMINI_HIGH = 0.70

# kategori -> {nama grup indikasi: [kata kunci (huruf kecil)]}
CATEGORY_GROUPS: Dict[str, Dict[str, List[str]]] = {
    "judi_online": {
        "jenis_judi": ["judi", "taruhan", "togel", "casino", "sportsbook", "poker online", "live casino"],
        "slot": ["slot gacor", "slot online", "slot88", "slot demo", "gacor", "maxwin", "pragmatic play", "pg soft"],
        "deposit": ["deposit", "minimal deposit", "depo", "withdraw", "bonus new member", "freebet"],
        "ajakan_daftar": ["daftar sekarang", "link alternatif", "situs resmi", "link login", "daftar situs"],
        "rtp": ["rtp"],
    },
    "penipuan_investasi": {
        "janji_untung": ["untung harian", "profit harian", "cuan", "pasti untung", "dijamin untung",
                         "imbal hasil", "bunga tetap", "per hari"],
        "investasi": ["investasi", "robot trading", "kripto", "crypto mining", "forex", "binary option"],
        "transfer": ["usdt", "rekening", "transfer", "saldo", "top up", "wallet"],
        "rekrut": ["referral", "rekrut", "ajak teman", "komisi", "upline", "downline"],
    },
    "pinjol_ilegal": {
        "pinjaman": ["pinjaman online", "pinjol", "pinjam uang", "cair cepat", "dana cair", "tanpa jaminan"],
        "tanpa_izin": ["tanpa izin", "tanpa ojk", "tidak terdaftar ojk", "pinjol ilegal", "ilegal"],
        "akses_data": ["akses kontak", "akses galeri", "data kontak", "sebar data", "teror"],
        "syarat": ["ktp", "selfie", "cair dalam 5 menit", "tanpa survei"],
    },
    "phishing": {
        "akun": ["verifikasi akun", "konfirmasi data", "perbarui data", "login ulang",
                 "akun diblokir", "saldo dibekukan", "dibekukan"],
        "bank_dompet": ["bca", "bri", "bni", "mandiri", "ovo", "gopay", "shopeepay", "linkaja"],
        "otp": ["kode otp", "pin atm", "kirim otp", "nomor pin", "kode verifikasi"],
        "mendesak": ["dalam 24 jam", "batas waktu", "hari ini juga", "segera"],
    },
}

_PATTERNS: Dict[str, Dict[str, List[Tuple[str, "re.Pattern[str]"]]]] = {
    cat: {
        group: [(kw, re.compile(r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])")) for kw in kws]
        for group, kws in groups.items()
    }
    for cat, groups in CATEGORY_GROUPS.items()
}


@dataclass
class Verdict:
    category: str
    score: float
    evidence: List[dict] = field(default_factory=list)
    groups_matched: List[str] = field(default_factory=list)
    is_news: bool = False


def _snippet(text: str, start: int, end: int, radius: int = 80) -> str:
    a = max(0, start - radius)
    b = min(len(text), end + radius)
    return re.sub(r"\s+", " ", text[a:b]).strip()


def _category_raw(lower: str, original: str, cat: str):
    groups_hit: List[str] = []
    evidence: List[dict] = []
    hits = 0
    for group, pats in _PATTERNS[cat].items():
        group_matched = False
        for kw, pat in pats:
            for m in pat.finditer(lower):
                hits += 1
                group_matched = True
                if len(evidence) < 5:
                    evidence.append({
                        "grup": group,
                        "kata": kw,
                        "kutipan": _snippet(original, m.start(), m.end()),
                    })
                break  # satu kutipan per kata kunci sudah cukup
        if group_matched:
            groups_hit.append(group)
    n = len(groups_hit)
    raw = 0.6 * min(n, 4) / 4 + 0.4 * min(hits, 8) / 8
    return raw, n, groups_hit, evidence


def classify(title: str, text: str, is_news: bool = False) -> Verdict:
    original = f"{title} {text}"
    lower = original.lower()

    best: Verdict = None
    best_raw_any = 0.0
    for cat in CATEGORY_GROUPS:
        raw, n, groups_hit, evidence = _category_raw(lower, original, cat)
        best_raw_any = max(best_raw_any, raw)
        if n < MIN_GROUPS:
            continue
        score = raw
        if is_news:
            score *= NEWS_PENALTY
        v = Verdict(cat, round(score, 3), evidence, groups_hit, is_news)
        if best is None or v.score > best.score:
            best = v

    if best is None:
        # Tidak memenuhi syarat dua jenis indikasi
        return Verdict("tidak_pasti", round(best_raw_any * 0.5, 3), [], [], is_news)
    return best


def is_candidate(verdict: Verdict) -> bool:
    return verdict.score >= SAVE_THRESHOLD


def needs_gemini(verdict: Verdict) -> bool:
    return GEMINI_LOW <= verdict.score < GEMINI_HIGH
