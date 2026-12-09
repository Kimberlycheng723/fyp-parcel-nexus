export function FilterDateField({ label, accessibleLabel, ...inputProps }) {
  return <label className="filter-date-field">
    <span>{label}</span>
    <input {...inputProps} type="date" aria-label={accessibleLabel} />
  </label>;
}
