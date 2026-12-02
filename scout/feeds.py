"""Sumber URL dari feed publik (gratis).

- OpenPhish: https://openphish.com/feed.txt (satu URL per baris)
- PhishTank: https://data.phishtank.com/data/online-valid.csv (kolom url)

Feed ini berisi phishing, bukan situs judi. Hanya URL yang dikembalikan
sebagai kueri "feed:<nama>" dan tetap melewati pipeline yang sama
(robots.txt, jeda, klasifikasi, dedupe).
"""

import csv
import io
import urllib.request
from typing import Dict, List

FEEDS = {
    "openphish": "https://openphish.com/feed.txt",
    "phishtank": "https://data.phishtank.com/data/online-valid.csv",
}
USER_AGENT = "ScoutVerifikasi/0.1"
TIMEOUT = 60


def parse_openphish(text: str) -> List[str]:
    out = []
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("http://") or line.startswith("https://"):
            out.append(line)
    return out


def parse_phishtank(text: str) -> List[str]:
    reader = csv.DictReader(io.StringIO(text))
    out = []
    for row in reader:
        url = (row.get("url") or "").strip()
        if url.startswith("http://") or url.startswith("https://"):
            out.append(url)
    return out


PARSERS = {"openphish": parse_openphish, "phishtank": parse_phishtank}


def download(name: str) -> str:
    req = urllib.request.Request(FEEDS[name], headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
        return resp.read().decode("utf-8", errors="replace")


def load_feeds(names: List[str]) -> Dict[str, List[str]]:
    """Kembalikan {"feed:<nama>": [url, ...]}. Feed yang gagal dicatat kosong."""
    out: Dict[str, List[str]] = {}
    for name in names:
        if name not in PARSERS:
            raise ValueError(f"feed tidak dikenal: {name}")
        try:
            out[f"feed:{name}"] = PARSERS[name](download(name))
        except Exception as e:  # noqa: BLE001 - feed gagal tidak menghentikan run
            import sys
            print(f"[peringatan] feed {name} gagal diunduh: {type(e).__name__}", file=sys.stderr)
            out[f"feed:{name}"] = []
    return out
