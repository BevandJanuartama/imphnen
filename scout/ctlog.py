"""Sumber domain dari log Certificate Transparency (crt.sh), data publik.

Kita hanya membaca daftar nama domain yang sudah punya sertifikat HTTPS dan
mengandung kata kunci. Tidak ada tebakan URL dan tidak ada permintaan ke situs
target. Hasilnya tetap melewati pipeline biasa (robots.txt, jeda, klasifikasi).
"""

import json
import urllib.parse
import urllib.request
from typing import Iterable, List, Set

CRT_URL = "https://crt.sh/?q={q}&output=json"
TIMEOUT = 60

# Kata kunci judi/penipuan yang umum dipakai pada nama domain Indonesia.
CT_KEYWORDS = [
    "slot", "gacor", "judi", "judol", "togel", "casino", "maxwin", "sbobet", "bandar",
    "pragmatic", "rtp", "mahjong", "zeus", "pgsoft", "depo", "bonus", "live22",
    "sicbo", "baccarat", "roulette", "poker", "dominoqq", "bola", "parlay",
    "toto", "hoki", "jackpot", "scatter", "spaceman", "olympus", "starlight",
]


def parse_crt_json(data) -> List[str]:
    """Ubah respons JSON crt.sh menjadi daftar nama domain unik (huruf kecil)."""
    names: Set[str] = set()
    for row in data or []:
        for name in str(row.get("name_value", "")).split("\n"):
            name = name.strip().lower()
            if name.startswith("*."):
                name = name[2:]
            if not name or " " in name or "." not in name:
                continue
            names.add(name)
    return sorted(names)


def crt_domains(keyword: str, user_agent: str, timeout: int = TIMEOUT) -> List[str]:
    q = urllib.parse.quote("%" + keyword + "%", safe="")
    req = urllib.request.Request(CRT_URL.format(q=q), headers={"User-Agent": user_agent})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return parse_crt_json(json.loads(resp.read().decode("utf-8", errors="replace")))


def domains_to_urls(domains: Iterable[str]) -> List[str]:
    return [f"https://{d}/" for d in domains]
