// Parcel Lens similarity scoring. The thresholds below were tuned on a benchmark of real parcel photos.
// Only the closest few get the slower detail check; results under the cutoff are not shown.
export const VERIFY_TOP = 5;
export const MAX_RESULTS = 12;
export const CUTOFF = 50;
// Unrelated parcels reached at most ~130 matching points and usually under 50; the same parcel reached 135-765.
const MIN_INLIERS = 60;
const STRONG_INLIERS = 300;
// Unrelated parcel photos already score about 0.6-0.8 on the descriptor, so the useful range starts there.
const COSINE_FLOOR = 0.6;
const COSINE_SPAN = 0.35;

// Best cosine over the reference's four quarter-turns, and which turn gave it.
export function appearance(referenceVectors, vector) {
  let best = -1, turn = 0;
  referenceVectors.forEach((reference, index) => {
    let sum = 0;
    for (let position = 0; position < vector.length; position++) sum += reference[position] * vector[position];
    if (sum > best) { best = sum; turn = index; }
  });
  return { cosine: Math.max(0, Math.min(1, best)), turn };
}

// Matching surface details are the stronger evidence, so they can lift a score
// but a missing match only leaves the appearance score in place.
export function similarityScore(cosine, details) {
  const look = Math.max(0, Math.min(1, (cosine - COSINE_FLOOR) / COSINE_SPAN));
  const inliers = details?.inliers >= MIN_INLIERS ? details.inliers : 0;
  const geometry = Math.min(1, inliers / STRONG_INLIERS);
  const score = Math.round(100 * (inliers ? 0.5 * look + 0.5 * (0.4 + 0.6 * geometry) : 0.6 * look));
  return score;
}
