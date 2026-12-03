"""Penyimpanan ke Supabase lewat REST (PostgREST), memakai urllib dari stdlib.

Memakai SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY (hanya untuk scraper, jangan
dibawa ke browser). Tidak perlu DATABASE_URL dan tidak perlu dependensi tambahan.

Insert memakai on_conflict=canonical dengan resolution=ignore-duplicates: status
dan catatan yang sudah diubah manual di dashboard tidak pernah ditimpa.
"""

import csv
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Iterable, List, Sequence, Set, TextIO

from .pipeline import Store

EXPORT_COLUMNS = [
    "id", "canonical", "url", "title", "category", "score", "status",
    "query", "found_at", "review_note", "reviewed_at",
]
CHUNK = 100
RETRIES = 3


class SupabaseRestStore(Store):
    def __init__(self, supabase_url: str, service_key: str, timeout: int = 60):
        self.table_url = supabase_url.rstrip("/") + "/rest/v1/candidates"
        self.key = service_key
        self.timeout = timeout

    def _request(self, method: str, query: dict = None, body=None, prefer: str = None):
        url = self.table_url
        if query:
            url += "?" + urllib.parse.urlencode(query)
        headers = {"apikey": self.key, "Content-Type": "application/json"}
        if prefer:
            headers["Prefer"] = prefer
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        # Error jaringan sementara (timeout, koneksi putus) dicoba ulang dengan jeda naik
        for attempt in range(RETRIES + 1):
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                    raw = resp.read()
                break
            except urllib.error.HTTPError as e:
                # Jangan cetak URL/header (memuat key). Cukup status dan potongan pesan.
                detail = e.read()[:200].decode("utf-8", errors="replace")
                raise RuntimeError(f"Supabase HTTP {e.code}: {detail}") from None
            except (urllib.error.URLError, TimeoutError, ConnectionError, OSError):
                if attempt == RETRIES:
                    raise RuntimeError("Supabase tidak merespons setelah beberapa percobaan") from None
                time.sleep(5 * (attempt + 1))
        return json.loads(raw) if raw else None

    def existing(self, canonicals: Iterable[str]) -> Set[str]:
        items = list(canonicals)
        found: Set[str] = set()
        for i in range(0, len(items), CHUNK):
            chunk = items[i:i + CHUNK]
            quoted = ",".join('"' + c.replace('"', '\\"') + '"' for c in chunk)
            rows = self._request("GET", {"select": "canonical", "canonical": f"in.({quoted})"})
            found.update(r["canonical"] for r in rows or [])
        return found

    def scanned(self, canonicals: Iterable[str]) -> Set[str]:
        return ScannedUrls(self).scanned(canonicals)

    def prune_scanned(self, results: Sequence[str], older_than_days: int = 0) -> int:
        return ScannedUrls(self).delete(results, older_than_days)

    def mark_scanned(self, rows: List[dict]) -> None:
        ScannedUrls(self).mark(rows)

    def count_candidates(self) -> int:
        """Jumlah total baris di tabel candidates (dari header Content-Range)."""
        url = self.table_url + "?" + urllib.parse.urlencode({"select": "id", "limit": "1"})
        req = urllib.request.Request(url, headers={
            "apikey": self.key, "Prefer": "count=exact", "Range": "0-0",
        })
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                content_range = resp.headers.get("Content-Range", "") or ""
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"Supabase HTTP {e.code}") from None
        tail = content_range.split("/")[-1]
        return int(tail) if tail.isdigit() else 0

    def insert(self, row: dict) -> bool:
        rows = self._request(
            "POST",
            {"on_conflict": "canonical"},
            body=row,
            prefer="resolution=ignore-duplicates,return=representation",
        )
        return bool(rows)


class ScannedUrls:
    """Tabel scanned_urls lewat REST, memakai koneksi yang sama dengan SupabaseRestStore."""

    def __init__(self, store: SupabaseRestStore):
        self.store = store
        self.table_url = store.table_url.replace("/candidates", "/scanned_urls")

    def _req(self, method, query=None, body=None, prefer=None):
        original = self.store.table_url
        self.store.table_url = self.table_url
        try:
            return self.store._request(method, query, body=body, prefer=prefer)
        finally:
            self.store.table_url = original

    def scanned(self, canonicals: Iterable[str]) -> Set[str]:
        items = list(canonicals)
        found: Set[str] = set()
        for i in range(0, len(items), CHUNK):
            chunk = items[i:i + CHUNK]
            quoted = ",".join('"' + c.replace('"', '\\"') + '"' for c in chunk)
            rows = self._req("GET", {"select": "canonical", "canonical": f"in.({quoted})"})
            found.update(r["canonical"] for r in rows or [])
        return found

    def delete(self, results: Sequence[str], older_than_days: int = 0) -> int:
        """Hapus cache hasil tertentu. Mengembalikan jumlah baris yang dihapus (perkiraan dari Content-Range)."""
        query = {"result": "in.(" + ",".join(results) + ")"}
        if older_than_days > 0:
            cutoff = datetime.now(timezone.utc) - timedelta(days=older_than_days)
            query["scanned_at"] = "lt." + cutoff.isoformat()
        url = self.table_url.replace("/candidates", "/scanned_urls") + "?" + urllib.parse.urlencode(query)
        req = urllib.request.Request(url, method="DELETE", headers={
            "apikey": self.store.key, "Prefer": "count=exact,return=minimal",
        })
        try:
            with urllib.request.urlopen(req, timeout=self.store.timeout) as resp:
                content_range = resp.headers.get("Content-Range", "") or ""
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"Supabase HTTP {e.code}") from None
        tail = content_range.split("/")[-1]
        return int(tail) if tail.isdigit() else 0

    def mark(self, rows: List[dict]) -> None:
        for i in range(0, len(rows), CHUNK):
            self._req(
                "POST",
                {"on_conflict": "canonical"},
                body=rows[i:i + CHUNK],
                prefer="resolution=merge-duplicates,return=minimal",
            )


def export_csv(store: SupabaseRestStore, statuses: Sequence[str], out: TextIO) -> int:
    rows = store._request("GET", {
        "select": ",".join(EXPORT_COLUMNS),
        "status": "in.(" + ",".join(statuses) + ")",
        "order": "score.desc,id.asc",
        "limit": "100000",
    }) or []
    writer = csv.DictWriter(out, fieldnames=EXPORT_COLUMNS)
    writer.writeheader()
    writer.writerows(rows)
    return len(rows)
