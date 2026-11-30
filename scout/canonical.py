"""Pembentukan bentuk canonical URL untuk dedupe.

Aturan (sesuai halaman hackathon):
- hapus skema http:// atau https://
- hapus www. di awal host
- host dijadikan huruf kecil
- hapus query (?...) dan fragmen (#...)
- hapus garis miring di akhir
- path dipertahankan dan peka huruf besar-kecil
- subdomain dipertahankan (tidak digabung ke domain terdaftar)
"""

import re

_SCHEME_RE = re.compile(r"^https?://", re.IGNORECASE)


def canonicalize(url: str) -> str:
    if not isinstance(url, str):
        raise TypeError("url harus str")

    s = url.strip()
    s = _SCHEME_RE.sub("", s)
    # Fragmen dulu, lalu query (fragmen bisa mengandung '?')
    s = s.split("#", 1)[0]
    s = s.split("?", 1)[0]

    host, sep, path = s.partition("/")
    host = host.lower()
    if host.startswith("www."):
        host = host[len("www."):]

    path = path.rstrip("/")
    result = host + (("/" + path) if path else "")

    if not host:
        raise ValueError(f"URL tidak valid: {url!r}")
    return result
