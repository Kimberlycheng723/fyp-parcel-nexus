import { createLucideIcon } from 'lucide-react';
import { formatMalaysiaDate } from '../../utils/disputes.js';

const DraftFileClock = createLucideIcon('DraftFileClock', [
  ['path', { d: 'M11 22H5a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3h9l6 6v2', key: 'document' }],
  ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5', key: 'fold' }],
  ['circle', { cx: 17, cy: 17, r: 5.5, key: 'clock' }],
  ['path', { d: 'M17 14.5V17h2', key: 'hands' }]
]);

export function IssueDraftBanner({ savedAt, busy, onContinue, onStartNew }) {
  return <section className="issue-draft-banner" aria-label="Saved issue draft">
    <DraftFileClock size={22} strokeWidth={1.75} aria-hidden="true" />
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
