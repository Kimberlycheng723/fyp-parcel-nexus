# Parcel Trace 2

Admin and Guard can select one registration photo by exact tracking number or
upload a JPEG, PNG or WebP reference (up to 5 MB). The search uses either
completed collection photos or registration photos in the selected Malaysia-time
date range. An existing registration photo is excluded from its own registration
search. The original Parcel Trace is unchanged.

[DINOv2 ViT-S/14](https://github.com/facebookresearch/dinov2) ranks up to 200
candidates by cosine similarity. [ALIKED + LightGlue](https://github.com/cvg/LightGlue)
checks geometric consistency on possible matches. The worker first tries
zxing-cpp on the crop (or full-photo fallback), then PaddleOCR when no
usable barcode is decoded. An entered number or the saved lookup number
takes precedence over the number read from the reference photo.
Exact numbers rank first as **Strong match**, without image scoring.
Clear conflicts are hidden. Unreadable candidates are **Possible match**:
cosine similarity selects the shortlist, and LightGlue can refine its
order when the reference number is known. Without a reference number, all
photos are ranked by cosine similarity alone. Up to 10 results are shown.
Set `PARCEL_TRACE_MIN_SIMILARITY` in the backend environment (or
Compose `.env`) to change the inclusive cutoff, which defaults to `0.65`.
Restart the backend after changing it. Missing or unreadable photos are
skipped. The results are not
calibrated identity probabilities; staff should verify the label. RoMa is not
part of this pipeline.

## Automatic cropping

Grounding DINO Tiny detects parcels using `parcel. box. package. envelope.`
before both matching stages. The highest-scoring detection wins unless a
larger one scores within 0.03 of it. The crop includes 5% padding on each
side where the image permits. No qualifying detection means the full photo
is used. Set `PARCEL_BOX_THRESHOLD` (default `0.35`) and
`PARCEL_TEXT_THRESHOLD` (default `0.25`) in the Compose environment to tune
detection, then recreate the worker.

Cached PNG crops and JSON coordinates for stored photos live in the private
`parcel_vision_crops` volume. Coordinates are pixel bounds in the oriented
inference preview, whose dimensions are included in the metadata. Original
photos are unchanged. The cache keys include image content and crop settings.
Search uploads are cached in memory only. Matching results open in crop view;
the original view shows the crop box, and uncropped images say “Full photo used.”
See [third-party licences](../vision/THIRD-PARTY-LICENSES.md).

### Validation

The real models were run against controlled composites made from supplied
parcel photos, placed on simulated shelf and desk backgrounds. The shelf
photo of the first parcel was the reference. These results do not establish
accuracy on independently captured photos.

| Candidate | Detection | Final rank without → with crop | DINOv2 cosine without → with crop |
| --- | --- | --- | --- |
| Same parcel, desk | Correct crop | 1 → 1 | 0.924 → 0.987 |
| Different parcel, same shelf | Correct crop | 3 → 3 | 0.481 → 0.312 |
| Small parcel in frame | Correct crop | 2 → 2 | 0.449 → 0.968 |
| No parcel | Correct full-photo fallback | 4 → 4 | 0.430 → 0.170 |

The historical benchmark used a LightGlue boost; the current search ranks
by cosine similarity only. To compare both modes
with real paired photos, run `backend/vision/evaluate_crops.py` in the vision
worker environment, passing the shelf reference followed by the four
candidates in the order above.

## Enable model comparisons

```sh
docker compose -f docker-compose.yml -f docker-compose.vision.yml up -d --build parcel-vision backend
```

The worker has no published port. The first startup downloads pretrained weights
from the projects' official sources and caches them in a Docker volume. Wait
for the worker to finish loading before searching. Images are sent only over
the internal app connection for inference, never to model publishers. Reference
uploads are not persisted. For a native backend, point `PARCEL_VISION_URL` at a
worker on a private address.
