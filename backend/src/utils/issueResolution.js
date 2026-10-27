export function validateResolutionResponse(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 2000 || value.includes('\0')) {
    return { error: 'INVALID_RESOLUTION_RESPONSE' };
  }
  return { value: value.trim() };
}
