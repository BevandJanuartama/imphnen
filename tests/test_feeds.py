import unittest

from scout.feeds import parse_openphish, parse_phishtank


class FeedParsingTest(unittest.TestCase):
    def test_openphish(self):
        text = "https://bca-verifikasi.example/login\nhttp://a.example/x\n\nbukan-url\n"
        self.assertEqual(parse_openphish(text),
                         ["https://bca-verifikasi.example/login", "http://a.example/x"])

    def test_phishtank_csv(self):
        text = (
            "phish_id,url,phish_detail_url,submission_time,verified,verification_time,online,target\n"
            "1,https://fake-ovo.example/otp,https://x,2026-11-01T00:00:00+00:00,yes,t,yes,OVO\n"
            "2,,https://x,2026-11-01T00:00:00+00:00,yes,t,yes,Other\n"
            "3,ftp://bukan-http.example,https://x,t,yes,t,yes,Other\n"
        )
        self.assertEqual(parse_phishtank(text), ["https://fake-ovo.example/otp"])


if __name__ == "__main__":
    unittest.main()
