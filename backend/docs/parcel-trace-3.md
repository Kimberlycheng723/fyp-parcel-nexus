# Parcel Trace 3

Admin and Guard open `/parcel-trace-3`, pick a reference photo (the registration
photo of an exact tracking number, or a JPEG, PNG or WebP upload up to 5 MB) and
search registration or completed-collection photos in a Malaysia-time date
range. Parcel Trace and Parcel Trace 2 are unchanged.

## Filters

Applied in the database before any comparison runs:

- **Parcel status**: All (default), Uncollected, Collected. For collection
  photos this is the current status of the parcel the photo belongs to.
- **Parcel room**: All (default) or one room.
- **Dates**: Today, Last 7 days, Last 30 days (default) or Custom, in Malaysia
  time. The page turns a quick option into `from`/`to` when the search starts.

The page keeps the lookup number and filter choices in `sessionStorage`
(`parcel_trace_3_search`) so they survive leaving and returning in the same
browser session. Reference photos and results are not stored.

## Search order

1. **Tracking number.** The reference number is, in order: the number staff
   type in, the saved number of the looked-up parcel, the barcode in the
   reference photo, then the label text (OCR). When the reference comes from a
   parcel record, the number read from its photo is also accepted, because a
   saved number can differ from the printed label. Stored photos showing the same
   number are listed first as **Tracking number match**. Stored photos showing
   a different number are left out, but only when the reference number was
   typed by staff or read from the reference label: a record number that the
   label does not confirm finds matches and never rules photos out.

   Barcodes are scanned on a 2400 px copy of the photo. When label text shows
   several number-like strings, the one printed most often is used. Photos up
   to 50 MP are accepted (24 MP and 48 MP phone photos).
2. **Image matching (backup).** Photos whose number cannot be read, or every
   photo when the reference has no readable number, are ranked by appearance:
   - DINOv2 ViT-B/14 with registers describes the whole photo (letterboxed to
     224 px, class token plus mean patch token). The reference is described at
     four quarter-turn rotations and the best cosine is used.
   - The 5 closest photos are always checked with ALIKED + LightGlue on the
     auto-cropped parcel, whether or not a tracking match was found. A
     homography (MAGSAC) must explain the matches. The reference is matched
     at the one quarter-turn that looked most like each candidate.
   - `backend/src/utils/parcelTraceSimilar.js` turns both into a 0-100 score.
     At least 60 consistent points count as detail evidence. Results scoring
     under 50 are not shown (`PARCEL_TRACE_POSSIBLE_CUTOFF` in the backend
     environment overrides the cutoff). The rest are labelled **Possible match**.

The page asks for the two stages separately (`stage=TRACKING`, then
`stage=IMAGE`), so tracking matches appear first while "Looking for similar
parcels…" is shown. Guards receive labels only. The score, appearance and
matching-point count are included in the response for Admin alone.

Scores are not identity probabilities. Staff must check the label.

## Benchmark

60 distinct stored and test photos, 23 of them labelled into 8 same-parcel
groups (4 real parcels photographed several times, 4 from the controlled
A-E test set). Each labelled photo was the query against all other photos.
Top-1 means the closest photo shows the same parcel.

| Variant | Top-1 | mAP | CPU time per photo |
| --- | --- | --- | --- |
| DINOv2 ViT-S/14, cropped, 224, class token (Parcel Trace 2 ranking) | 0.348 | 0.548 | 0.08 s |
| ViT-B/14-reg, whole photo, 224, class + mean patch | 0.522 | 0.616 | 0.19 s |
| Same, reference at four rotations (**chosen**) | 0.565 | 0.631 | 0.19 s |
| ViT-B/14-reg, cropped, 224, four rotations | 0.478 | 0.554 | 0.26 s |
| ViT-B/14-reg, cropped, 448 | 0.435 | 0.532 | 1.48 s |
| ViT-B/14-reg, whole photo, 448 | 0.522 | 0.628 | 1.04 s |
| Chosen + LightGlue check of the closest 12 | 0.609 | 0.701 | about 1.9 s per pair at four rotations |

What the numbers mean:

- For the four real parcels, the detail check separated the same parcel
  (135-765 consistent points) from other parcels (usually under 50, at most
  about 130), and fixed the one query the descriptor got wrong.
- The remaining errors are test parcels A/B and C/D. They are the same box or
  mailer with the same label layout and differ only in the printed text, so
  they reach 360-420 consistent points against each other. Image matching
  cannot tell them apart; the tracking number can, which is why it runs first.
- 23 queries is a small sample and the A-E set is composited, so treat these
  as a guide for choosing a variant, not as measured field accuracy.

## Worker and caching

The vision worker (`backend/vision/worker.py`) adds `/describe`,
`/describe-reference` and `/verify` beside the Parcel Trace 2 routes. Rebuild
it after changing the worker:

```sh
docker compose -f docker-compose.yml -f docker-compose.vision.yml up -d --build parcel-vision
```

The first start downloads the ViT-B/14-reg weights (about 330 MB) into the
models volume. Label readings and descriptors of stored photos are cached by content in the
`parcel_vision_crops` volume and kept in backend memory. The backend indexes
the latest 200 photos of each source when it starts and sweeps for new ones
every 30 seconds (`startTracePhotoIndexer`), so a photo is ready for search
shortly after it is uploaded and searches do not wait for model work on
stored photos.
Reference uploads are not persisted. At most the latest 200 photos in the
range are compared.
