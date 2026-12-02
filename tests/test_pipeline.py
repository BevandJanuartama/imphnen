import unittest

from scout.classifier import Verdict
from scout.fetch import PageResult
from scout.pipeline import Store, run_scan
from tests.test_classifier import BETTING_HTML, NEWS_HTML, SHOP_HTML


class FakeFetcher:
    def __init__(self, pages):
        self.pages = pages  # url -> html | None (skip)
        self.pages_fetched = 0

    def fetch_html(self, url):
        if self.pages.get(url) is None:
            return PageResult(url, url, None, skipped_reason="robots.txt melarang")
        self.pages_fetched += 1
        return PageResult(url, url, self.pages[url])


class FakeStore(Store):
    def __init__(self, known=()):
        self.rows = {}
        self.known = set(known)

    def existing(self, canonicals):
        return {c for c in canonicals if c in self.known or c in self.rows}

    def insert(self, row):
        if row["canonical"] in self.rows:
            return False
        self.rows[row["canonical"]] = row
        return True


def search_factory(mapping):
    return lambda q: [{"url": u, "title": "", "snippet": ""} for u in mapping.get(q, [])]


class RunScanTest(unittest.TestCase):
    def test_simpan_kandidat_dan_lewati_berita_dan_toko(self):
        search = search_factory({"q1": ["https://www.bet.example/", "https://news.example/a", "https://toko.example/"]})
        fetcher = FakeFetcher({
            "https://www.bet.example/": BETTING_HTML,
            "https://news.example/a": NEWS_HTML,
            "https://toko.example/": SHOP_HTML,
        })
        store = FakeStore()
        stats = run_scan(["q1"], search, fetcher, store, max_pages=10, log=lambda m: None)

        self.assertEqual(stats.saved, 1)
        self.assertEqual(list(store.rows), ["bet.example"])
        self.assertEqual(store.rows["bet.example"]["category"], "judi_online")
        self.assertEqual(stats.below_threshold, 2)

    def test_dedupe_dalam_run_dan_terhadap_database(self):
        search = search_factory({
            "q1": ["https://a.example/x", "http://A.example/x/"],
            "q2": ["https://a.example/x?utm=1"],
            "q3": ["https://old.example/"],
        })
        fetcher = FakeFetcher({"https://a.example/x": BETTING_HTML})
        store = FakeStore(known=["old.example"])
        stats = run_scan(["q1", "q2", "q3"], search, fetcher, store, max_pages=10, log=lambda m: None)

        # a.example/x muncul 3x dengan variasi, tetap dihitung sekali; old.example = 2 URL unik
        self.assertEqual(stats.unique_urls, 2)
        self.assertEqual(stats.skipped_known, 1)    # old.example sudah di database
        self.assertEqual(fetcher.pages_fetched, 1)  # hanya a.example/x yang diambil

    def test_skip_database_tidak_mengambil_halaman(self):
        search = search_factory({"q1": ["https://old.example/"]})
        fetcher = FakeFetcher({"https://old.example/": BETTING_HTML})
        store = FakeStore(known=["old.example"])
        stats = run_scan(["q1"], search, fetcher, store, max_pages=10, log=lambda m: None)
        self.assertEqual(stats.skipped_known, 1)
        self.assertEqual(fetcher.pages_fetched, 0)

    def test_batas_halaman_per_run(self):
        urls = [f"https://site{i}.example/" for i in range(5)]
        search = search_factory({"q1": urls})
        fetcher = FakeFetcher({u: BETTING_HTML for u in urls})
        store = FakeStore()
        stats = run_scan(["q1"], search, fetcher, store, max_pages=2, log=lambda m: None)
        self.assertEqual(fetcher.pages_fetched, 2)
        self.assertEqual(stats.saved, 2)

    def test_skip_tidak_dihitung_ke_batas(self):
        urls = ["https://gov.example.go.id/", "https://ok.example/"]
        search = search_factory({"q1": urls})
        fetcher = FakeFetcher({"https://gov.example.go.id/": None, "https://ok.example/": BETTING_HTML})
        store = FakeStore()
        stats = run_scan(["q1"], search, fetcher, store, max_pages=1, log=lambda m: None)
        self.assertEqual(stats.saved, 1)
        self.assertEqual(stats.skipped_fetch.get("robots.txt melarang"), 1)

    def test_gemini_hanya_untuk_skor_tengah(self):
        calls = []

        def fake_mid(title, text, verdict):
            calls.append(verdict.score)
            return Verdict(verdict.category, 0.9, verdict.evidence, verdict.groups_matched, False)

        search = search_factory({"q1": ["https://bet.example/", "https://toko.example/"]})
        fetcher = FakeFetcher({"https://bet.example/": BETTING_HTML, "https://toko.example/": SHOP_HTML})
        store = FakeStore()
        stats = run_scan(["q1"], search, fetcher, store, max_pages=10,
                         classify_mid=fake_mid, log=lambda m: None)
        # betting skornya tinggi (tidak dipanggil), toko tidak pasti (skor rendah, tidak dipanggil)
        self.assertEqual(calls, [])
        self.assertEqual(stats.gemini_calls, 0)


class ScannedTest(unittest.TestCase):
    def test_url_yang_sudah_diperiksa_dilewati_dan_hasil_dicatat(self):
        class ScanStore(FakeStore):
            def __init__(self):
                super().__init__()
                self.marked = []

            def scanned(self, canonicals):
                return {"done.example"} & set(canonicals)

            def mark_scanned(self, rows):
                self.marked.extend(rows)

        search = search_factory({"q1": ["https://done.example/", "https://bet.example/", "https://toko.example/"]})
        fetcher = FakeFetcher({"https://bet.example/": BETTING_HTML, "https://toko.example/": SHOP_HTML,
                               "https://done.example/": BETTING_HTML})
        store = ScanStore()
        stats = run_scan(["q1"], search, fetcher, store, max_pages=10, log=lambda m: None)

        self.assertEqual(fetcher.pages_fetched, 2)            # done.example tidak diambil
        self.assertEqual(stats.skipped_known, 1)
        results = {r["canonical"]: r["result"] for r in store.marked}
        self.assertEqual(results, {"bet.example": "kandidat", "toko.example": "bawah_ambang"})


if __name__ == "__main__":
    unittest.main()
