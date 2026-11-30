"""Pencarian URL lewat Google Programmable Search JSON API.

PERHATIAN: Google menutup Custom Search JSON API untuk akun baru (berhenti
pada 1 Jan 2027). Jika API ini tidak bisa dipakai, kode ini akan melempar
SearchUnavailable dan `run` berhenti. Lihat README bagian "Pencarian".
"""

import json
import urllib.error
import urllib.parse
import urllib.request
from typing import List, Dict

ENDPOINT = "https://www.googleapis.com/customsearch/v1"


class SearchUnavailable(RuntimeError):
    """API pencarian tidak bisa dipakai (kredensial salah, akses ditolak, kuota habis)."""


def google_cse_search(query: str, key: str, cx: str, num: int = 10,
                      user_agent: str = "ScoutVerifikasi/0.1", timeout: int = 15) -> List[Dict[str, str]]:
    if not key or not cx:
        raise SearchUnavailable("GOOGLE_CSE_KEY atau GOOGLE_CSE_CX belum di-set")

    params = urllib.parse.urlencode({"key": key, "cx": cx, "q": query, "num": min(num, 10)})
    req = urllib.request.Request(f"{ENDPOINT}?{params}", headers={"User-Agent": user_agent})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        # Pesan HTTPError tidak memuat URL, sehingga key tidak ikut tercetak.
        raise SearchUnavailable(f"Google CSE menolak permintaan (HTTP {e.code})") from None
    except (urllib.error.URLError, TimeoutError) as e:
        raise SearchUnavailable(f"Gagal menghubungi Google CSE: {type(e).__name__}") from None

    out = []
    for item in data.get("items", []):
        link = item.get("link")
        if link:
            out.append({"url": link, "title": item.get("title", ""), "snippet": item.get("snippet", "")})
    return out
