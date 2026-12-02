"""Ekstraksi teks, judul, dan sinyal halaman berita dari HTML awal.

Teks halaman hanya dipakai sebagai DATA. Tidak pernah dieksekusi atau diikuti.
"""

import re
from dataclasses import dataclass, field
from html.parser import HTMLParser
from typing import List

SKIP_TAGS = {"script", "style", "noscript", "template", "svg", "head"}
ARTICLE_JSONLD_RE = re.compile(
    r'"@type"\s*:\s*"(NewsArticle|Article|BlogPosting|ReportageNewsArticle)"'
)
PUBLISH_META_KEYS = {
    "article:published_time", "pubdate", "publishdate", "datepublished",
    "parsely-pub-date", "date.issued",
}


class _Extractor(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title_parts: List[str] = []
        self.text_parts: List[str] = []
        self.meta: dict = {}
        self.has_article_tag = False
        self.jsonld_parts: List[str] = []
        self._in_title = False
        self._in_jsonld = False
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "title":
            self._in_title = True
        elif tag == "meta":
            key = (a.get("property") or a.get("name") or "").strip().lower()
            if key and "content" in a:
                self.meta[key] = a["content"].strip()
        elif tag == "article":
            self.has_article_tag = True
        elif tag == "script" and a.get("type", "").strip().lower() == "application/ld+json":
            self._in_jsonld = True
        if tag in SKIP_TAGS:
            self._skip += 1

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        elif tag == "script":
            self._in_jsonld = False
        if tag in SKIP_TAGS and self._skip > 0:
            self._skip -= 1

    def handle_data(self, data):
        if self._in_title:
            self.title_parts.append(data)
        elif self._in_jsonld:
            self.jsonld_parts.append(data)
        elif self._skip == 0:
            self.text_parts.append(data)


@dataclass
class Extracted:
    title: str
    text: str
    news_signals: List[str] = field(default_factory=list)

    @property
    def is_news(self) -> bool:
        """Halaman dianggap berita jika og:type=article, atau minimal dua sinyal berita."""
        if "og:type=article" in self.news_signals:
            return True
        return len(self.news_signals) >= 2


class _LinkParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hrefs: List[str] = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            for k, v in attrs:
                if k.lower() == "href" and v:
                    self.hrefs.append(v.strip())


def extract_links(html: str, base_url: str) -> List[str]:
    """Link http(s) keluar dari halaman, sudah dijadikan absolut dan tanpa fragmen.

    Hanya dibaca dari atribut href. Tidak ada link yang diklik atau diikuti di sini.
    """
    from urllib.parse import urldefrag, urljoin

    p = _LinkParser()
    p.feed(html)
    p.close()
    out: List[str] = []
    seen = set()
    for h in p.hrefs:
        absolute, _ = urldefrag(urljoin(base_url, h))
        if absolute.startswith(("http://", "https://")) and absolute not in seen:
            seen.add(absolute)
            out.append(absolute)
    return out


def _clean(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def extract(html: str) -> Extracted:
    p = _Extractor()
    p.feed(html)
    p.close()

    title = _clean("".join(p.title_parts)) or _clean(p.meta.get("og:title", ""))
    text = _clean(" ".join(p.text_parts))

    signals: List[str] = []
    if p.has_article_tag:
        signals.append("tag <article>")
    if p.meta.get("og:type", "").lower() == "article":
        signals.append("og:type=article")
    if any(k in p.meta for k in PUBLISH_META_KEYS):
        signals.append("tanggal publikasi")
    if ARTICLE_JSONLD_RE.search(" ".join(p.jsonld_parts)):
        signals.append("JSON-LD artikel")

    return Extracted(title=title, text=text, news_signals=signals)
