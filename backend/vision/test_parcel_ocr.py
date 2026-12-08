import unittest
from unittest.mock import patch

from PIL import Image

from parcel_ocr import TrackingReader, tracking_token


class TrackingTest(unittest.TestCase):
    def test_rejects_unrelated_text(self):
        self.assertEqual(tracking_token("test-100001"), "TEST100001")
        self.assertIsNone(tracking_token("https://example.test/12345678"))
        self.assertIsNone(tracking_token("B-12-03"))

    def test_barcode_skips_ocr(self):
        with patch("parcel_ocr.scan_barcode", return_value={"text": "TEST100001"}):
            reader = TrackingReader()
            with patch.object(reader, "load") as load:
                self.assertEqual(reader.read(Image.new("RGB", (20, 20))), {"barcode": {"text": "TEST100001"}})
                load.assert_not_called()
