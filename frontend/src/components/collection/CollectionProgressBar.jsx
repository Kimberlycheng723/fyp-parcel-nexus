export function CollectionProgressBar({ value, total, label }) {
  const max = Math.max(total, 1);
  const current = Math.min(Math.max(value, 0), max);

  return <div className="collection-progress-bar" role="progressbar" aria-label={label}
    aria-valuemin={0} aria-valuemax={max} aria-valuenow={current}>
    <div className="collection-progress-fill" style={{ width: `${100 * current / max}%` }} />
  </div>;
}
