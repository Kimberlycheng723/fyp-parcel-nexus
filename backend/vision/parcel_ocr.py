import re

import cv2
import numpy as np


def tracking_token(text):
    token = re.sub(r"[\s-]", "", text.upper())
    return token if re.fullmatch(r"[A-Z0-9]{8,34}", token) and re.search(r"[0-9]{6,}", token) else None


def choose_token(seen):
    """The only number on the label, or the one printed more often than any other (labels repeat the tracking number)."""
    ranked = sorted(seen.items(), key=lambda item: -item[1])
    if len(ranked) == 1 or (len(ranked) > 1 and ranked[0][1] > ranked[1][1]):
        return ranked[0][0]
    return None


def scan_barcode(image):
    import zxingcpp

    codes = {}
    for code in zxingcpp.read_barcodes(np.asarray(image)):
        token = tracking_token(code.text)
        if token and code.valid:
            position = code.position
            codes[token] = {"text": token, "region": [[point.x, point.y] for point in
                            (position.top_left, position.top_right, position.bottom_right, position.bottom_left)]}
    return next(iter(codes.values())) if len(codes) == 1 else None


class TrackingReader:
    def load(self):
        from paddleocr import PaddleOCR

        self.ocr = PaddleOCR(text_detection_model_name="PP-OCRv5_mobile_det",
                             text_recognition_model_name="en_PP-OCRv5_mobile_rec",
                             use_doc_orientation_classify=False, use_doc_unwarping=False,
                             use_textline_orientation=False, device="cpu", enable_mkldnn=False, cpu_threads=2)

    def read(self, image):
        if image is None:
            return {}
        barcode = scan_barcode(image)
        if barcode:
            return {"barcode": barcode}
        if not hasattr(self, "ocr"):
            self.load()
        scale = min(3, 1200 / max(image.size))
        frame = cv2.resize(np.asarray(image), None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
        candidates, seen = {}, {}
        for result in self.ocr.predict(cv2.cvtColor(frame, cv2.COLOR_RGB2BGR)):
            for text, score, points in zip(result["rec_texts"], result["rec_scores"], result["rec_polys"]):
                token = tracking_token(text)
                if token and score >= .85:
                    candidates[token] = {"text": token, "region": (np.asarray(points) / scale).round(2).tolist()}
                    seen[token] = seen.get(token, 0) + 1
        return {"ocr": candidates[choose_token(seen)]} if choose_token(seen) else {}
