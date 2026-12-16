"""Private CPU model worker. Accepts only bounded, length-prefixed image bytes."""
import hashlib
import io
import json
import os
import re
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock
from urllib.parse import urlsplit

import cv2
import numpy as np
import torch
from lightglue import ALIKED, LightGlue
from lightglue.utils import rbd
from PIL import Image, ImageOps, UnidentifiedImageError
from torchvision import transforms
from parcel_crop import ParcelCropper
from parcel_ocr import TrackingReader, scan_barcode

MAX_FILE = 5 * 1024 * 1024
MAX_BATCH = 6
# Phone cameras now save 24 MP and 48 MP photos.
Image.MAX_IMAGE_PIXELS = 50_000_000
normalize = transforms.Compose([
    transforms.Resize((224, 224), interpolation=transforms.InterpolationMode.BICUBIC),
    transforms.ToTensor(),
    transforms.Normalize((0.485, 0.456, 0.406), (0.229, 0.224, 0.225)),
])
# Parcel Trace 3: appearance-only retrieval. See backend/docs/parcel-trace-3.md.
SIMILAR_MODEL = "dinov2_vitb14_reg"
SIMILAR_SIZE = 224
SIMILAR_NAMESPACE = f"similar-v2:{SIMILAR_MODEL}:{SIMILAR_SIZE}:full:pad:cls+mean".encode()
SIMILAR_ROUTES = ("/describe", "/describe-reference")
VERIFY_ROUTE = re.compile(r"/verify/([0-3]{1,5})")
similar_normalize = transforms.Compose([
    transforms.ToTensor(),
    transforms.Normalize((0.485, 0.456, 0.406), (0.229, 0.224, 0.225)),
])
reference_features = {}
inference = Lock()
torch.set_num_threads(4)
cv2.setNumThreads(1)


def load_models():
    global dino, extractor, matcher
    dino = torch.hub.load(
        "facebookresearch/dinov2:7764ea0f912e53c92e82eb78a2a1631e92725fc8",
        "dinov2_vits14", trust_repo=True, skip_validation=True,
    ).eval()
    extractor = ALIKED(max_num_keypoints=768).eval()
    matcher = LightGlue(features="aliked").eval()


def load_similar_models():
    global similar_dino, similar_extractor
    similar_dino = torch.hub.load(
        "facebookresearch/dinov2:7764ea0f912e53c92e82eb78a2a1631e92725fc8",
        SIMILAR_MODEL, trust_repo=True, skip_validation=True,
    ).eval()
    similar_extractor = ALIKED(max_num_keypoints=1024).eval()


def quarter_turns(image):
    return [image.rotate(90 * turn, expand=True) if turn else image for turn in range(4)]


@torch.inference_mode()
def describe(images):
    """Unit vectors (class token + mean patch token) of letterboxed whole photos."""
    tensors = []
    for image in images:
        side = max(image.size)
        canvas = Image.new("RGB", (side, side), (124, 116, 104))
        canvas.paste(image, ((side - image.width) // 2, (side - image.height) // 2))
        tensors.append(similar_normalize(canvas.resize((SIMILAR_SIZE, SIMILAR_SIZE), Image.BICUBIC)))
    features = similar_dino.forward_features(torch.stack(tensors))
    unit = torch.nn.functional.normalize
    vectors = torch.cat([unit(features["x_norm_clstoken"]), unit(features["x_norm_patchtokens"].mean(1))], 1)
    return [[round(value, 5) for value in vector] for vector in unit(vectors).tolist()]


def describe_stored(payloads):
    """Vectors for stored photos, cached on disk by image content."""
    output = []
    for data in payloads:
        digest = hashlib.sha256(SIMILAR_NAMESPACE + b"\0" + data).hexdigest()
        cached = Path(cropper.cache_root) / "similar" / digest[:2] / f"{digest}.json"
        try:
            output.append(json.loads(cached.read_text()))
            continue
        except (OSError, ValueError):
            pass
        image = decode(data)
        vector = describe([image])[0] if image is not None else None
        if vector:
            cached.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            cropper.write_atomic(cached, lambda file: file.write(json.dumps(vector).encode()))
        output.append(vector)
    return output


def read_number(data, image):
    """Barcodes need more pixels than the matching preview keeps, so they are scanned on a larger copy first."""
    large = decode(data, 2400)
    barcode = scan_barcode(large) if large is not None else None
    if barcode:
        return {"barcode": {"text": barcode["text"], "region": []}}
    return tracking_reader.read(image)


def read_stored(data, image, persist):
    """Barcode or label text of a photo; stored photos are cached on disk by content."""
    if image is None:
        return {}
    if not persist:
        return read_number(data, image)
    digest = hashlib.sha256(b"reading-v2:" + cropper.namespace.encode() + b"\0" + data).hexdigest()
    cached = Path(cropper.cache_root) / "readings" / digest[:2] / f"{digest}.json"
    try:
        return json.loads(cached.read_text())
    except (OSError, ValueError):
        pass
    reading = read_number(data, image)
    cached.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    cropper.write_atomic(cached, lambda file: file.write(json.dumps(reading).encode()))
    return reading


@torch.inference_mode()
def keypoints(image):
    return similar_extractor.extract(transforms.functional.to_tensor(image), resize=768)


@torch.inference_mode()
def verify(payloads, turns):
    """Geometric agreement between the reference and each candidate.

    turns[i] is the quarter-turn of the reference that looked most like candidate i,
    so only that rotation is matched.
    """
    digest = hashlib.sha256(payloads[0]).hexdigest()
    if digest not in reference_features:
        reference_features.clear()
        reference_features[digest] = {"image": cropper.prepare(payloads[0], decode(payloads[0]), False)[0]}
    cache = reference_features[digest]
    results = []
    for data, turn in zip(payloads[1:], turns):
        image = cropper.prepare(data, decode(data), True)[0]
        if image is None or cache["image"] is None:
            results.append({"matches": 0, "inliers": 0})
            continue
        if turn not in cache:
            cache[turn] = keypoints(quarter_turns(cache["image"])[turn])
        results.append(agreement(cache[turn], keypoints(image)))
    return results


def agreement(reference, candidate):
    if min(reference["keypoints"].shape[1], candidate["keypoints"].shape[1]) < 8:
        return {"matches": 0, "inliers": 0}
    pairs = rbd(matcher({"image0": reference, "image1": candidate}))["matches"]
    count = len(pairs)
    if count < 8:
        return {"matches": count, "inliers": 0}
    points = [rbd(feature)["keypoints"][pairs[:, index]].numpy() for index, feature in enumerate((reference, candidate))]
    _, mask = cv2.findHomography(*points, cv2.USAC_MAGSAC, 4.0)
    accepted = mask.ravel().astype(bool) if mask is not None else np.zeros(count, dtype=bool)
    if accepted.sum() < 8 or any(cv2.contourArea(cv2.convexHull(p[accepted])) < 400 for p in points):
        return {"matches": count, "inliers": 0}
    return {"matches": count, "inliers": int(accepted.sum())}


def decode(data, side=960):
    try:
        with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as image:
            if image.width * image.height > Image.MAX_IMAGE_PIXELS:
                return None
            image.draft("RGB", (side * 2, side * 2))
            oriented = ImageOps.exif_transpose(image)
            oriented.thumbnail((side, side))
            return oriented.convert("RGB")
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError):
        return None


def unpack(data):
    images, offset = [], 0
    while offset < len(data):
        length = int.from_bytes(data[offset:offset + 4], "big")
        offset += 4
        if not 0 < length <= MAX_FILE or offset + length > len(data) or len(images) >= MAX_BATCH:
            raise ValueError("Invalid image batch")
        images.append(data[offset:offset + length])
        offset += length
    return images


@torch.inference_mode()
def embed(images):
    indexes = [index for index, image in enumerate(images) if image is not None]
    output = [None] * len(images)
    if indexes:
        vectors = dino(torch.stack([normalize(images[index]) for index in indexes]))
        for index, vector in zip(indexes, torch.nn.functional.normalize(vectors)):
            output[index] = vector.tolist()
    return output


@torch.inference_mode()
def match(images):
    if not all(image is not None for image in images):
        return {"matches": 0, "inliers": 0}
    features = [extractor.extract(transforms.functional.to_tensor(image), resize=640) for image in images]
    if min(feature["keypoints"].shape[1] for feature in features) < 4:
        return {"matches": 0, "inliers": 0}
    pairs = rbd(matcher({"image0": features[0], "image1": features[1]}))["matches"]
    count = len(pairs)
    if count < 4:
        return {"matches": count, "inliers": 0}
    points = [rbd(feature)["keypoints"][pairs[:, index]].numpy() for index, feature in enumerate(features)]
    # A parcel face is approximately planar; reject isolated or collinear coincidences.
    _, mask = cv2.findHomography(*points, cv2.RANSAC, 4.0)
    accepted = mask.ravel().astype(bool) if mask is not None else np.zeros(count, dtype=bool)
    if accepted.sum() < 4 or any(cv2.contourArea(cv2.convexHull(p[accepted])) < 100 for p in points):
        return {"matches": count, "inliers": 0}
    return {"matches": count, "inliers": int(accepted.sum())}


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        route = urlsplit(self.path)
        turns = VERIFY_ROUTE.fullmatch(route.path)
        if not (turns or route.path in ("/identify", "/embed", "/match") + SIMILAR_ROUTES) or route.query not in ("", "temporary-reference=1"):
            self.send_error(404)
            return
        acquired = False
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BATCH * (MAX_FILE + 4):
                raise ValueError("Invalid image request")
            self.connection.settimeout(20)
            payloads = unpack(self.rfile.read(length))
            if not payloads or (route.path == "/match" and len(payloads) != 2):
                raise ValueError("Invalid image count")
            acquired = inference.acquire(blocking=False)
            if not acquired:
                self.send_error(429)
                return
            if turns or route.path in SIMILAR_ROUTES:
                if route.path == "/describe":
                    result = {"vectors": describe_stored(payloads)}
                elif turns:
                    if len(turns[1]) != len(payloads) - 1:
                        raise ValueError("Invalid image count")
                    result = {"details": verify(payloads, [int(turn) for turn in turns[1]])}
                else:
                    image = decode(payloads[0])
                    result = {"vectors": describe(quarter_turns(image)) if image is not None else None}
                self.respond(result)
                return
            prepared = [cropper.prepare(data, decode(data), not (index == 0 and route.query))
                        for index, data in enumerate(payloads)]
            images, crops = zip(*prepared)
            if route.path == "/identify":
                result = {"crops": crops, "readings": [
                    read_stored(data, image, not (index == 0 and route.query))
                    for index, (data, image) in enumerate(zip(payloads, images))]}
            elif route.path == "/embed":
                result = {"vectors": embed(images)}
            else:
                result = match(images)
            self.respond(result)
        except ValueError:
            self.send_error(400)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as error:
            self.log_error("Model request failed (%s)", type(error).__name__)
            self.send_error(500)
        finally:
            if acquired:
                inference.release()

    def respond(self, result):
        body = json.dumps(result).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    cropper = ParcelCropper(os.environ.get("PARCEL_CROP_CACHE", os.path.join(torch.hub.get_dir(), "parcel-crops")))
    load_models()
    load_similar_models()
    cropper.load()
    tracking_reader = TrackingReader()
    tracking_reader.load()
    ThreadingHTTPServer((os.environ.get("VISION_HOST", "127.0.0.1"), 8088), Handler).serve_forever()
