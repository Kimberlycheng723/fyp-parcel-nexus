
export function trackingEvidence(reference, candidate) {
  const normalize = value => value?.toUpperCase().replace(/[\s-]/g, '');
  const expected = normalize(reference);
  if (!expected || !candidate) return null;
  return expected === normalize(candidate) ? 'EXACT' : 'DIFFERENT';
}

