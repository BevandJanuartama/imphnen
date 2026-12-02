import unittest

from scout.ctlog import domains_to_urls, parse_crt_json
from scout.extract import extract_links


SEED_HTML = """
<html><body>
  <a href="/film/1">lokal</a>
  <a href="https://momoplay057.example/daftar#x">judi</a>
  <a href="https://momoplay057.example/daftar">judi dup</a>
  <a href="mailto:a@b.example">mail</a>
  <a href="javascript:void(0)">js</a>
  <a href="https://essenet.example/">slot</a>
</body></html>
"""


class ExtractLinksTest(unittest.TestCase):
    def test_link_absolut_tanpa_fragmen_dan_tanpa_duplikat(self):
        links = extract_links(SEED_HTML, "https://nonton.example/start")
        self.assertEqual(links, [
            "https://nonton.example/film/1",
            "https://momoplay057.example/daftar",
            "https://essenet.example/",
        ])

    def test_html_kosong(self):
        self.assertEqual(extract_links("", "https://a.example/"), [])


class CrtParseTest(unittest.TestCase):
    def test_parse_dan_bersihkan_wildcard(self):
        data = [
            {"name_value": "*.slot-gacor.example\nslot-gacor.example"},
            {"name_value": "Judi88.example"},
            {"name_value": "bukan domain"},
            {"name_value": ""},
        ]
        self.assertEqual(parse_crt_json(data), ["judi88.example", "slot-gacor.example"])

    def test_domains_to_urls(self):
        self.assertEqual(domains_to_urls(["a.example"]), ["https://a.example/"])

    def test_data_kosong(self):
        self.assertEqual(parse_crt_json(None), [])


if __name__ == "__main__":
    unittest.main()
