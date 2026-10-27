import { FileClock } from 'lucide-react';
import { formatMalaysiaDate } from '../utils/disputes.js';

export function IssueDraftBanner({ savedAt, busy, onContinue, onStartNew }) {
  return <section className="issue-draft-banner" aria-label="Saved issue draft">
    <FileClock size={22} aria-hidden="true" />
    <div className="issue-draft-banner-copy">
      <h3>You have a saved draft</h3>
      <p>Last saved <time dateTime={savedAt}>{formatMalaysiaDate(savedAt, { hour: '2-digit', minute: '2-digit' })}</time></p>
    </div>
    <div className="issue-draft-banner-actions">
      <button type="button" className="dispute-secondary-button" disabled={busy} onClick={onStartNew}>Start New Report</button>
      <button type="button" className="dispute-primary-button" disabled={busy} onClick={onContinue}>Continue Draft</button>
    </div>
  </section>;
}
