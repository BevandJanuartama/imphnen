"""Pengambilan HTML awal dengan batasan etika.

- Hanya GET, tanpa menjalankan JavaScript, tanpa form, tanpa login.
- robots.txt wajib dicek. Jika robots.txt tidak bisa dibaca karena error jaringan
  (atau 5xx), domain dianggap TIDAK diizinkan.
- Jeda minimal 3 detik per domain.
- Hanya respons text/html.
- Domain media besar dan situs pemerintah diabaikan kecuali di-allow manual.
"""

import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Callable, Optional, Set
from urllib.robotparser import RobotFileParser
from urllib.parse import urlsplit

MIN_DELAY_SECONDS = 3.0
TIMEOUT_SECONDS = 15
MAX_HTML_BYTES = 2_000_000

# Suffix host pemerintah: dilewati dari antrean
GOV_SUFFIXES = (".go.id", ".gov.id", ".gov", ".mil", ".mil.id")

# Domain media besar dan platform umum: dilewati dari antrean
BIG_MEDIA_DOMAINS = {
    "kompas.com", "detik.com", "tribunnews.com", "cnnindonesia.com", "cnbcindonesia.com",
    "liputan6.com", "tempo.co", "kumparan.com", "antaranews.com", "okezone.com",
    "sindonews.com", "republika.co.id", "kontan.co.id", "bisnis.com", "merdeka.com",
    "suara.com", "viva.co.id", "metrotvnews.com", "mediaindonesia.com", "jawapos.com",
    "bbc.com", "bbc.co.uk", "cnn.com", "reuters.com", "theguardian.com",
    "youtube.com", "youtu.be", "facebook.com", "instagram.com", "tiktok.com",
    "twitter.com", "x.com", "linkedin.com", "reddit.com", "t.me", "wa.me",
    "wikipedia.org", "google.com", "play.google.com", "apple.com", "microsoft.com",
}

ROBOTS_DENY = ["User-agent: *", "Disallow: /"]
ROBOTS_ALLOW = ["User-agent: *", "Allow: /"]


def _host_of(url: str) -> str:
    return (urlsplit(url).hostname or "").lower()


def is_blocked_host(host: str, allow: Optional[Set[str]] = None) -> Optional[str]:
    """Kembalikan alasan jika host diabaikan, None jika boleh diantrekan."""
    h = host.lower()
    allow = allow or set()
    if any(h == a or h.endswith("." + a) for a in allow):
        return None
    for suffix in GOV_SUFFIXES:
        if h == suffix.lstrip(".") or h.endswith(suffix):
            return "situs pemerintah"
    for d in BIG_MEDIA_DOMAINS:
        if h == d or h.endswith("." + d):
            return "domain media/platform besar"
    return None


@dataclass
class PageResult:
    url: str
    final_url: str
    html: Optional[str]
    skipped_reason: Optional[str] = None


class DomainThrottle:
    def __init__(self, delay: float = MIN_DELAY_SECONDS,
                 clock: Callable[[], float] = time.monotonic,
                 sleep: Callable[[float], None] = time.sleep):
        self.delay = delay
        self._clock = clock
        self._sleep = sleep
        self._last: dict = {}

    def wait(self, host: str) -> None:
        last = self._last.get(host)
        if last is not None:
            remaining = self.delay - (self._clock() - last)
            if remaining > 0:
                self._sleep(remaining)
        self._last[host] = self._clock()


class Fetcher:
    def __init__(self, user_agent: str, throttle: Optional[DomainThrottle] = None,
                 allow_domains: Optional[Set[str]] = None, timeout: int = TIMEOUT_SECONDS):
        self.user_agent = user_agent
        self.throttle = throttle or DomainThrottle()
        self.allow_domains = allow_domains or set()
        self.timeout = timeout
        self.pages_fetched = 0  # hanya halaman target yang benar-benar diminta (untuk SCOUT_MAX_PAGES)
        self._robots: dict = {}

    def _get(self, url: str):
        """GET dengan jeda per domain. Mengembalikan (status, headers, body_bytes)."""
        self.throttle.wait(_host_of(url))
        req = urllib.request.Request(url, headers={"User-Agent": self.user_agent})
        with urllib.request.urlopen(req, timeout=self.timeout) as resp:
            body = resp.read(MAX_HTML_BYTES)
            return resp.status, resp.headers, body

    def _load_robots(self, origin: str) -> RobotFileParser:
        parser = RobotFileParser()
        try:
            _, _, body = self._get(origin + "/robots.txt")
            parser.parse(body.decode("utf-8", errors="replace").splitlines())
        except urllib.error.HTTPError as e:
            if e.code in (401, 403):
                parser.parse(ROBOTS_DENY)
            elif 400 <= e.code < 500:
                parser.parse(ROBOTS_ALLOW)  # 404 dll: tidak ada robots.txt
            else:
                parser.parse(ROBOTS_DENY)  # 5xx: anggap tidak bisa dibaca
        except Exception:
            # Error jaringan / timeout: anggap TIDAK diizinkan
            parser.parse(ROBOTS_DENY)
        return parser

    def robots_allowed(self, url: str) -> bool:
        parts = urlsplit(url)
        origin = f"{parts.scheme}://{parts.netloc}"
        if origin not in self._robots:
            self._robots[origin] = self._load_robots(origin)
        return self._robots[origin].can_fetch(self.user_agent, url)

    def fetch_html(self, url: str) -> PageResult:
        host = _host_of(url)
        reason = is_blocked_host(host, self.allow_domains)
        if reason:
            return PageResult(url, url, None, skipped_reason=reason)
        if not self.robots_allowed(url):
            return PageResult(url, url, None, skipped_reason="robots.txt melarang")

        self.pages_fetched += 1
        try:
            status, headers, body = self._get(url)
        except Exception as e:  # noqa: BLE001 - kegagalan jaringan dicatat, tidak dihentikan
            return PageResult(url, url, None, skipped_reason=f"gagal ambil: {type(e).__name__}")

        final_url = url  # urllib mengikuti redirect; URL akhir tidak dilacak di sini
        if status != 200:
            return PageResult(url, final_url, None, skipped_reason=f"status {status}")

        ctype = (headers.get("Content-Type") or "").lower()
        if not (ctype.startswith("text/html") or ctype.startswith("application/xhtml+xml")):
            return PageResult(url, final_url, None, skipped_reason="bukan HTML")

        charset = "utf-8"
        if "charset=" in ctype:
            charset = ctype.split("charset=", 1)[1].split(";")[0].strip() or "utf-8"
        try:
            html = body.decode(charset, errors="replace")
        except LookupError:
            html = body.decode("utf-8", errors="replace")
        return PageResult(url, final_url, html)
