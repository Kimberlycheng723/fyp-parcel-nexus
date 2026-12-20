import { residentIssueStatusLabel } from '../../utils/disputes.js';

export function ResidentIssueStatusBadge({ status }) {
  const tone = status === 'OPEN' ? 'pending' : status === 'RESOLVED' ? 'collected' : 'in-review';
  return <span className={`parcel-status-badge ${tone}`}>{residentIssueStatusLabel(status)}</span>;
}
