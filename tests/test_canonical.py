import unittest

from scout.canonical import canonicalize


class CanonicalizeTest(unittest.TestCase):
    def test_contoh_wajib(self):
        cases = {
            "https://www.TokoBudi.id/": "tokobudi.id",
            "http://TOKOBUDI.id/?utm=ig#promo": "tokobudi.id",
            "tokobudi.id/produk": "tokobudi.id/produk",
            "https://blog.tokobudi.id/": "blog.tokobudi.id",
            "TokoBudi.id/Produk": "tokobudi.id/Produk",
        }
        for raw, expected in cases.items():
            with self.subTest(raw=raw):
                self.assertEqual(canonicalize(raw), expected)

    def test_subdomain_berbeda_dari_domain_utama(self):
        self.assertNotEqual(
            canonicalize("https://blog.tokobudi.id/"), canonicalize("https://tokobudi.id/")
        )

    def test_path_case_sensitive(self):
        self.assertNotEqual(
            canonicalize("https://tokobudi.id/Produk"), canonicalize("https://tokobudi.id/produk")
        )

    def test_banyak_garis_miring_dan_spasi(self):
        self.assertEqual(canonicalize("  https://a.com/x///  "), "a.com/x")

    def test_fragmen_dengan_tanda_tanya(self):
        self.assertEqual(canonicalize("https://a.com/p#frag?x=1"), "a.com/p")

    def test_www_hanya_di_awal_host(self):
        self.assertEqual(canonicalize("https://a.www.com/"), "a.www.com")

    def test_host_kosong_error(self):
        with self.assertRaises(ValueError):
            canonicalize("https://")

    def test_idempoten(self):
        once = canonicalize("https://www.TokoBudi.id/Produk/?a=1")
        self.assertEqual(canonicalize(once), once)


if __name__ == "__main__":
    unittest.main()
