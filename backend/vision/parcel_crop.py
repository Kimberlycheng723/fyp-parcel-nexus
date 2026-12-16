import hashlib
import json
import math
import os
import tempfile
from collections import OrderedDict
from pathlib import Path

from PIL import Image

MODEL = "IDEA-Research/grounding-dino-tiny"
REVISION = "a2bb814dd30d776dcf7e30523b00659f4f141c71"
PROMPT = "parcel. box. package. envelope."
NEAR_TIE = 0.03
PADDING = 0.05


def threshold(name, default):
    value = float(os.environ.get(name, default))
    if not 0 <= value <= 1:
        raise ValueError(f"{name} must be between 0 and 1")
    return value


def choose_detection(boxes, scores, size, minimum, labels=()):
    width, height = size
    eligible = []
    for index, (box, score) in enumerate(zip(boxes, scores)):
        if not math.isfinite(score) or score < minimum or not all(map(math.isfinite, box)):
            continue
        left, top, right, bottom = box
        left, top = max(0, left), max(0, top)
        right, bottom = min(width, right), min(height, bottom)
        if right > left and bottom > top:
            eligible.append((score, (left, top, right, bottom), (right-left)*(bottom-top), index))
    if not eligible:
        return None
    best = max(item[0] for item in eligible)
    score, (left, top, right, bottom), _, index = max(
        (item for item in eligible if best - item[0] <= NEAR_TIE),
        key=lambda item: (item[2], item[0]),
    )
    dx, dy = (right-left)*PADDING, (bottom-top)*PADDING
    return dict(box=[max(0, math.floor(left-dx)), max(0, math.floor(top-dy)),
                     min(width, math.ceil(right+dx)), min(height, math.ceil(bottom+dy))],
                bounds=[left, top, right, bottom], confidence=score,
                label=labels[index] if index < len(labels) else None)


def choose_box(boxes, scores, size, minimum):
    detection = choose_detection(boxes, scores, size, minimum)
    return detection["box"] if detection else None


class ParcelCropper:
    def __init__(self, cache_root, detect=None):
        self.cache_root = Path(cache_root)
        self.cache_root.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.box_threshold = threshold("PARCEL_BOX_THRESHOLD", 0.35)
        self.text_threshold = threshold("PARCEL_TEXT_THRESHOLD", 0.25)
        # Version includes detector identity, preprocessing and selection rules.
        self.namespace = f"v2:{MODEL}:{REVISION}:{PROMPT}:{self.box_threshold}:{self.text_threshold}:{NEAR_TIE}:{PADDING}"
        self.detect = detect or self.detect_boxes
        self.recent = OrderedDict()

    def load(self):
        from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor
        self.processor = AutoProcessor.from_pretrained(MODEL, revision=REVISION)
        self.model = AutoModelForZeroShotObjectDetection.from_pretrained(
            MODEL, revision=REVISION, use_safetensors=True,
        ).eval()

    def detect_boxes(self, image):
        import torch
        if not hasattr(self, "model"):
            self.load()
        inputs = self.processor(images=image, text=PROMPT, return_tensors="pt")
        with torch.inference_mode():
            predictions = self.model(**inputs)
        result = self.processor.post_process_grounded_object_detection(
            predictions, inputs.input_ids, threshold=self.box_threshold, text_threshold=self.text_threshold,
            target_sizes=[(image.height, image.width)],
        )[0]
        return result["boxes"].tolist(), result["scores"].tolist(), result["text_labels"]

    def prepare(self, data, image, persist):
        if image is None:
            return None, None
        digest = hashlib.sha256(self.namespace.encode() + b"\0" + data).hexdigest()
        folder = self.cache_root / digest[:2]
        meta, crop = (folder / f"{digest}.{ext}" for ext in ("json", "png"))
        if persist:
            try:
                info = json.loads(meta.read_text())
                if info["cropped"]:
                    with Image.open(crop) as stored:
                        return stored.convert("RGB"), info
                return image, info
            except (OSError, ValueError, KeyError):
                pass
        elif digest in self.recent:
            self.recent.move_to_end(digest)
            return self.recent[digest]
        boxes, scores, *labels = self.detect(image)
        detection = choose_detection(boxes, scores, image.size, self.box_threshold, labels[0] if labels else ())
        box = detection["box"] if detection else None
        info = {"cropped": box is not None, "box": box, "width": image.width, "height": image.height,
                "detection": detection}
        prepared = image.crop(box) if box else image
        if persist:
            folder.mkdir(exist_ok=True, mode=0o700)
            if box:
                self.write_atomic(crop, lambda file: prepared.save(file, format="PNG"))
            self.write_atomic(meta, lambda file: file.write(json.dumps(info).encode()))
        else:
            self.recent[digest] = (prepared, info)
            if len(self.recent) > 4:
                self.recent.popitem(last=False)
        return prepared, info

    @staticmethod
    def write_atomic(destination, write):
        with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False) as file:
            temporary = Path(file.name)
            try:
                write(file)
                file.close()
                temporary.replace(destination)
            finally:
                temporary.unlink(missing_ok=True)
