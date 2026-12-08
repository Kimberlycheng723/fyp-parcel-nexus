"""Compare both ranking modes using one reference and four labelled candidates."""
import argparse
import json
import tempfile
from pathlib import Path

from parcel_crop import ParcelCropper
from worker import decode, embed, load_models, match


def evaluate(images):
    vectors = embed(images)
    rows = []
    for index, (image, vector) in enumerate(zip(images[1:], vectors[1:]), start=1):
        similarity = sum(a * b for a, b in zip(vectors[0], vector))
        details = match([images[0], image])
        rows.append(dict(candidate=index, cosine=similarity, inliers=details["inliers"]))
    return sorted(rows, key=lambda row: -row["cosine"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("photos", type=Path, nargs=5,
                        help="Reference on shelf, same parcel at desk, different parcel on shelf, small parcel, no parcel")
    args = parser.parse_args()
    payloads = [photo.read_bytes() for photo in args.photos]
    originals = [decode(data) for data in payloads]
    if any(image is None for image in originals):
        parser.error("All five photos must be readable")
    load_models()
    with tempfile.TemporaryDirectory() as folder:
        cropper = ParcelCropper(folder)
        prepared, boxes = zip(*(cropper.prepare(data, image, False) for data, image in zip(payloads, originals)))
        print(json.dumps(dict(crops=boxes, original=evaluate(originals), cropped=evaluate(prepared)), indent=2))
