const DEFAULT_MIN_SIMILARITY = 0.65;
const MAX_RESULTS = 10;

export function trackingEvidence(reference, candidate) {
  const normalize = value => value?.toUpperCase().replace(/[\s-]/g, '');
  const expected = normalize(reference);
  if (!expected || !candidate) return null;
  return expected === normalize(candidate) ? 'EXACT' : 'DIFFERENT';
}

export function rankTraceCandidates(candidates, configuredMinimum = process.env.PARCEL_TRACE_MIN_SIMILARITY) {
  const minimum = configuredMinimum?.trim() ? Number(configuredMinimum) : DEFAULT_MIN_SIMILARITY;
  if (!Number.isFinite(minimum) || minimum < 0 || minimum > 1) {
    throw new Error('PARCEL_TRACE_MIN_SIMILARITY must be between 0 and 1.');
  }
  return candidates
    .filter(({ similarity, trackingMatch }) => trackingMatch !== 'DIFFERENT'
      && (trackingMatch === 'EXACT' || (Number.isFinite(similarity) && similarity >= minimum)))
    .sort((a, b) => Number(b.trackingMatch === 'EXACT') - Number(a.trackingMatch === 'EXACT')
      || b.similarity - a.similarity)
    .slice(0, MAX_RESULTS);
}
