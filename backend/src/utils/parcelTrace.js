const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function traceError(status, message) { const error = new Error(message); error.status = status; throw error; }
export function traceId(value) {
  if (typeof value !== 'string' || !UUID.test(value)) traceError(400, 'A valid record ID is required.');
  return value;
}
export function traceTracking(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 120 || /[\x00-\x1f\x7f]/.test(value))
    traceError(400, 'Enter a tracking number of 1 to 120 printable characters.');
  return value.trim();
}
export function malaysiaDay(value) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
}
export function traceDates(query, registeredAt) {
  const from = query.from ?? malaysiaDay(registeredAt), to = query.to ?? malaysiaDay(Date.now());
  for (const value of [from, to]) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)
      || Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)
      traceError(400, 'Use valid YYYY-MM-DD dates.');
  }
  if (from > to) traceError(400, 'Start date must not be after end date.');
  return { from, to };
}
