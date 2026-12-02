import unittest

from scout.__main__ import run_until_target
from scout.pipeline import Store
from tests.test_classifier import BETTING_HTML
from tests.test_pipeline import FakeFetcher, FakeStore, search_factory


class CountingStore(FakeStore):
    def count_candidates(self):
        return len(self.rows)


class RunUntilTargetTest(unittest.TestCase):
    def test_berhenti_saat_target_tercapai(self):
        urls = [f"https://s{i}.example/" for i in range(10)]
        search = search_factory({"q1": urls})
        fetcher = FakeFetcher({u: BETTING_HTML for u in urls})
        store = CountingStore()
        run_until_target(["q1"], search, fetcher, store, per_round=3, target=4,
                         max_rounds=10, log=lambda m: None)
        self.assertGreaterEqual(len(store.rows), 4)
        self.assertLessEqual(len(store.rows), 6)  # ronde 2 menambah 3, berhenti setelahnya

    def test_berhenti_jika_ronde_tidak_ada_halaman_baru(self):
        urls = ["https://a.example/"]
        search = search_factory({"q1": urls})
        fetcher = FakeFetcher({"https://a.example/": BETTING_HTML})
        store = CountingStore()
        run_until_target(["q1"], search, fetcher, store, per_round=5, target=100,
                         max_rounds=10, log=lambda m: None)
        self.assertEqual(fetcher.pages_fetched, 1)  # ronde kedua tidak mengambil apa-apa


if __name__ == "__main__":
    unittest.main()
