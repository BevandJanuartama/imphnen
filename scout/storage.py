"""Penyimpanan ke Supabase lewat REST (PostgREST), memakai urllib dari stdlib.

Memakai SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY (hanya untuk scraper, jangan
dibawa ke browser). Tidak perlu DATABASE_URL dan tidak perlu dependensi tambahan.

Insert memakai on_conflict=canonical dengan resolution=ignore-duplicates: status
dan catatan yang sudah diubah manual di dashboard tidak pernah ditimpa.
"""

import csv
import json
import urllib.parse
import urllib.request
from typing import Iterable, List, Sequence, Set, TextIO

from .pipeline import Store

EXPORT_COLUMNS = [
    "id", "canonical", "url", "title", "category", "score", "status",
    "query", "found_at", "review_note", "reviewed_at",
]
CHUNK = 100


class SupabaseRestStore(Store):
    def __init__(self, supabase_url: str, service_key: str, timeout: int = 30):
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
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read()
        except urllib.error.HTTPError as e:
            # Jangan cetak URL/header (memuat key). Cukup status dan potongan pesan.
            detail = e.read()[:200].decode("utf-8", errors="replace")
            raise RuntimeError(f"Supabase HTTP {e.code}: {detail}") from None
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

    def insert(self, row: dict) -> bool:
        rows = self._request(
            "POST",
            {"on_conflict": "canonical"},
            body=row,
            prefer="resolution=ignore-duplicates,return=representation",
        )
        return bool(rows)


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
