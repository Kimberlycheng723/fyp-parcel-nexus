import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from PIL import Image

from parcel_crop import ParcelCropper, choose_box


class CropTest(unittest.TestCase):
    def test_ranking_and_padding(self):
        boxes = [[20, 20, 40, 40], [10, 10, 50, 50]]
        self.assertEqual(choose_box(boxes, [.50, .48], (100, 100), .35), [8, 8, 52, 52])
        self.assertEqual(choose_box(boxes, [.50, .45], (100, 100), .35), [19, 19, 41, 41])
        self.assertEqual(choose_box([[0, 0, 100, 100]], [.6], (100, 100), .35), [0, 0, 100, 100])
        self.assertIsNone(choose_box(boxes, [.34, float("nan")], (100, 100), .35))

    def test_stored_crop_and_fallback_are_reused(self):
        with tempfile.TemporaryDirectory() as folder:
            detector = Mock(side_effect=[([[10, 10, 20, 20]], [.8]), ([], [])])
            cropper = ParcelCropper(folder, detector)
            image = Image.new("RGB", (100, 100), "red")
            original = image.tobytes()
            cropped, info = cropper.prepare(b"stored", image, True)
            self.assertEqual(cropped.size, (12, 12))
            self.assertEqual(image.tobytes(), original)
            self.assertEqual(cropper.prepare(b"stored", image, True)[1], info)
            self.assertFalse(cropper.prepare(b"no parcel", image, True)[1]["cropped"])
            self.assertFalse(cropper.prepare(b"no parcel", image, True)[1]["cropped"])
            self.assertEqual(detector.call_count, 2)
            self.assertEqual(len(list(Path(folder).rglob("*.png"))), 1)
            self.assertEqual(len(list(Path(folder).rglob("*.json"))), 2)

    def test_upload_is_memory_only_and_threshold_changes_cache_key(self):
        with tempfile.TemporaryDirectory() as folder:
            detector = Mock(return_value=([[10, 10, 20, 20]], [.5]))
            image = Image.new("RGB", (100, 100))
            cropper = ParcelCropper(folder, detector)
            for _ in range(2):
                self.assertTrue(cropper.prepare(b"upload", image, False)[1]["cropped"])
            self.assertEqual(list(Path(folder).iterdir()), [])
            self.assertEqual(detector.call_count, 1)
            cropper.prepare(b"stored", image, True)
            with patch.dict("os.environ", {"PARCEL_BOX_THRESHOLD": ".6"}):
                self.assertFalse(ParcelCropper(folder, detector).prepare(b"stored", image, True)[1]["cropped"])
            self.assertEqual(detector.call_count, 3)
