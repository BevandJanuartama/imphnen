import unittest

from scout.classifier import classify, is_candidate, needs_gemini
from scout.extract import extract

NEWS_HTML = """
<html><head>
<title>Polisi Bongkar Jaringan Judi Online Lintas Provinsi</title>
<meta property="og:type" content="article">
<meta property="article:published_time" content="2026-11-20T09:00:00+07:00">
</head><body>
<article>
<h1>Polisi Bongkar Jaringan Judi Online Lintas Provinsi</h1>
<p>Kepolisian menangkap tiga tersangka pengelola situs judi online yang menawarkan
permainan slot dan menerima deposit melalui rekening bank, menurut keterangan resmi.</p>
</article>
</body></html>
"""

BETTING_HTML = """
<html><head><title>Slot Gacor Hari Ini Maxwin Pragmatic Play</title></head>
<body>
<h1>SLOT GACOR HARI INI - RTP TINGGI</h1>
<p>Daftar sekarang dan dapatkan bonus new member 100%. Minimal deposit 10rb,
withdraw cepat 5 menit. Mainkan slot gacor pragmatic play dan pg soft maxwin.</p>
<a href="#">Daftar Sekarang</a> <a href="#">Link Alternatif</a>
<p>Situs resmi judi online terpercaya, live casino dan togel.</p>
</body></html>
"""

INVEST_HTML = """
<html><head><title>Robot Trading Untung Harian Pasti Untung</title></head>
<body>
<p>Investasi robot trading kripto dengan profit harian 3% per hari, dijamin untung.
Deposit ke rekening kami atau transfer USDT. Ajak teman dan dapat komisi referral.</p>
</body></html>
"""

SHOP_HTML = """
<html><head><title>Toko Kopi Nusantara</title></head>
<body><p>Biji kopi arabika pilihan dari petani lokal. Kirim ke seluruh Indonesia.</p></body></html>
"""

ONE_SIGNAL_HTML = """
<html><head><title>Artikel</title></head>
<body><p>Pemerintah membahas judi online dalam rapat kerja hari ini.</p></body></html>
"""


class NewsDetectionTest(unittest.TestCase):
    def test_halaman_berita_terdeteksi(self):
        ex = extract(NEWS_HTML)
        self.assertTrue(ex.is_news)
        self.assertIn("og:type=article", ex.news_signals)

    def test_halaman_taruhan_bukan_berita(self):
        self.assertFalse(extract(BETTING_HTML).is_news)


class ClassifierTest(unittest.TestCase):
    def test_berita_judi_diberi_skor_rendah(self):
        ex = extract(NEWS_HTML)
        v = classify(ex.title, ex.text, is_news=ex.is_news)
        self.assertEqual(v.category, "judi_online")  # kata kunci memang ada
        self.assertTrue(v.is_news)
        self.assertLess(v.score, 0.35)
        self.assertFalse(is_candidate(v))

    def test_halaman_taruhan_jadi_kandidat_judi(self):
        ex = extract(BETTING_HTML)
        v = classify(ex.title, ex.text, is_news=ex.is_news)
        self.assertEqual(v.category, "judi_online")
        self.assertGreaterEqual(v.score, 0.7)
        self.assertTrue(is_candidate(v))
        self.assertFalse(needs_gemini(v))
        self.assertGreaterEqual(len(v.groups_matched), 2)
        self.assertTrue(v.evidence)
        self.assertIn("kutipan", v.evidence[0])

    def test_penipuan_investasi(self):
        ex = extract(INVEST_HTML)
        v = classify(ex.title, ex.text, is_news=ex.is_news)
        self.assertEqual(v.category, "penipuan_investasi")
        self.assertTrue(is_candidate(v))

    def test_toko_biasa_tidak_pasti_dan_skor_rendah(self):
        ex = extract(SHOP_HTML)
        v = classify(ex.title, ex.text, is_news=ex.is_news)
        self.assertEqual(v.category, "tidak_pasti")
        self.assertFalse(is_candidate(v))

    def test_satu_jenis_indikasi_tidak_cukup(self):
        ex = extract(ONE_SIGNAL_HTML)
        v = classify(ex.title, ex.text, is_news=ex.is_news)
        self.assertEqual(v.category, "tidak_pasti")
        self.assertEqual(v.groups_matched, [])

    def test_kata_pendek_tidak_cocok_di_tengah_kata(self):
        # "bri" tidak boleh cocok di dalam "tribun" atau "ibrida"
        v = classify("Tribun ibrida", "jaringan rtp slot deposit", is_news=False)
        self.assertNotIn("bank_dompet", v.groups_matched)

    def test_band_gemini(self):
        from scout.classifier import Verdict
        self.assertTrue(needs_gemini(Verdict("judi_online", 0.5)))
        self.assertFalse(needs_gemini(Verdict("judi_online", 0.9)))
        self.assertFalse(needs_gemini(Verdict("judi_online", 0.1)))


if __name__ == "__main__":
    unittest.main()
