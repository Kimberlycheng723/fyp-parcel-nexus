import { CalendarDays, FileImage, GripVertical } from 'lucide-react';
import { disputeIssueLabel, formatMalaysiaDate, issueHandlers } from '../utils/disputes.js';

import { StaffAvatar } from './StaffAvatar.jsx';

export function StaffDisputeCard({ dispute, onOpen, draggable = false, onDragStart, onDragEnd, statusLabel }) {
  const handlers = issueHandlers(dispute);
  return <article className="staff-dispute-card" role="button" aria-label={'Open issue ' + dispute.dispute_reference}
    draggable={draggable} tabIndex={0} onClick={() => onOpen(dispute.dispute_id)}
    onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(dispute.dispute_id); } }}
    onDragStart={onDragStart ? (event) => onDragStart(event, dispute) : undefined} onDragEnd={onDragEnd}>
    <div className="staff-dispute-card-heading"><span>{dispute.dispute_reference}</span>
      {statusLabel && <small className="staff-dispute-card-stage">{statusLabel}</small>}
      {draggable && <GripVertical size={15} aria-label="Drag issue" />}
    </div>
    <div className="staff-dispute-card-tags">
      <span className={`staff-issue-badge issue-${dispute.issue_type.toLowerCase()}`}>{disputeIssueLabel(dispute.issue_type)}</span>
      {dispute.evidence_count > 0 && <span title={`${dispute.evidence_count} evidence image(s)`}><FileImage size={13} /> {dispute.evidence_count}</span>}
    </div>
    <strong className="staff-dispute-tracking" title={dispute.parcel.tracking_number}>{dispute.parcel.tracking_number || 'Tracking not provided'}</strong>
    <dl className="staff-dispute-card-details">
      <div><dt>Courier</dt><dd>{dispute.parcel.courier_name || 'Not provided'}</dd></div>
      <div><dt>Unit</dt><dd>{dispute.resident?.unit_full_code || dispute.parcel.unit_full_code}</dd></div>
    </dl>
    <footer><span><CalendarDays size={13} /> {formatMalaysiaDate(dispute.created_at)}</span>
      <span className="issue-handler-group">{handlers.length ? handlers.map(handler => <span key={handler.user_id} className="staff-card-handler" title={handler.name}><i><StaffAvatar person={handler} /></i>{handler.name || handler.role}</span>) : <span className="staff-card-handler">Unassigned</span>}</span>
    </footer>
    <small>Latest activity {formatMalaysiaDate(dispute.latest_activity_at, { hour: '2-digit', minute: '2-digit' })}</small>
  </article>;
}
