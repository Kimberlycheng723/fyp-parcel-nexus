export function validateCollectionPolicy(input) {
  if (!input || !Number.isInteger(input.collection_days) || input.collection_days < 1 || input.collection_days > 365) {
    return { error: 'Collection period must be a whole number from 1 to 365 days.' };
  }
  const days = input.reminder_days;
  if (!Array.isArray(days) || days.length !== 3 || days.some(day => day !== null && (!Number.isInteger(day) || day < 0 || day > 365))) {
    return { error: 'Each enabled reminder must be a whole number from 0 to 365 days overdue.' };
  }
  const enabled = days.filter(day => day !== null);
  if (enabled.some((day, index) => index > 0 && day <= enabled[index - 1])) {
    return { error: 'Enabled reminders must be scheduled in increasing order.' };
  }
  if (!Number.isInteger(input.version) || input.version < 1) return { error: 'Reload the policy before saving.' };
  return { value: { collection_days: input.collection_days, reminder_days: days, version: input.version } };
}
