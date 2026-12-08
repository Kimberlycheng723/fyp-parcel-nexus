import { CalendarDays, CheckCircle2, ClipboardList, Clock3, Download, FileImage, FileSearch, Package, Paperclip } from 'lucide-react';
import { IssueAttachmentPreview } from './IssueAttachmentPreview.jsx';
import { handlerInitials } from '../utils/adminDisputes.js';
import { disputeStatusLabel, formatMalaysiaDate } from '../utils/disputes.js';
import { navigate } from '../utils/navigation.js';
import { IssueParcelLink } from './IssueParcelLink.jsx';

const dateOptions = { hour: '2-digit', minute: '2-digit' };

function DetailRow({ label, children }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}

export function AdminIssueDetailDates({ dispute }) {
  const updated = dispute.latest_activity_at || dispute.updated_at || dispute.created_at;
  return <div className="admin-issue-detail-dates">
    <span><CalendarDays size={14} aria-hidden="true" /><span>Date Reported</span><time dateTime={dispute.created_at}>{formatMalaysiaDate(dispute.created_at, dateOptions)}</time></span>
    <span><Clock3 size={14} aria-hidden="true" /><span>Last Activity</span><time dateTime={updated}>{formatMalaysiaDate(updated, dateOptions)}</time></span>
  </div>;
}

function attachmentMeta(item) {
  const type = item.mime_type?.split('/')[1]?.toUpperCase() || 'Image';
  const size = Number(item.file_size);
  return Number.isFinite(size) && size > 0
    ? `${type} · ${size >= 1048576 ? `${(size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`}`
    : type;
}

export function AdminIssueDetailSummary({ dispute, evidence }) {
  const room = dispute.parcel?.parcel_room_name?.trim();
  return <div className="admin-issue-detail-summary" role="region" aria-label="Issue information" tabIndex={0}>
    {dispute.status === 'RESOLVED' && dispute.resolution_response && <section className="admin-issue-final-resolution" aria-label="Final resolution"><h3><CheckCircle2 size={16} aria-hidden="true" />Resolution</h3><p className="staff-dispute-description">{dispute.resolution_response}</p></section>}
    <section className="admin-issue-detail-description" aria-labelledby="admin-issue-description-title">
      <h3 id="admin-issue-description-title"><ClipboardList size={14} aria-hidden="true" />Issue Description</h3>
      {dispute.summary && dispute.issue_type !== 'OTHER' && <p className="admin-issue-detail-short-summary">{dispute.summary}</p>}
      <p className="staff-dispute-description">{dispute.description || 'No description was submitted.'}</p>
    </section>

    <section className="admin-issue-detail-attachments" aria-labelledby="admin-issue-attachments-title">
      <h3 id="admin-issue-attachments-title"><Paperclip size={16} aria-hidden="true" />Attachments <span>({evidence.length})</span></h3>
      {evidence.length ? <div className="admin-issue-attachment-list">{evidence.map(item => <div className="admin-issue-attachment" key={item.evidence_id}>
        {item.url ? <IssueAttachmentPreview className="admin-issue-attachment-preview" photo={item} />
          : <span className="admin-issue-attachment-preview"><FileImage size={22} aria-hidden="true" /></span>}
        <div className="admin-issue-attachment-copy"><span title={item.original_filename}>{item.original_filename}</span><small>{item.url ? attachmentMeta(item) : 'Image unavailable'}</small></div>
        {item.url && <a className="admin-issue-attachment-download" href={item.url} download={item.original_filename} aria-label={`Download ${item.original_filename}`} title={`Download ${item.original_filename}`}><Download size={16} aria-hidden="true" /></a>}
      </div>)}</div> : <p className="staff-dispute-empty-copy">No attachments yet.</p>}
    </section>
    <section className="admin-issue-related-parcel" aria-labelledby="admin-issue-parcel-title">
      <h3 id="admin-issue-parcel-title"><Package size={14} aria-hidden="true" />Parcel Details
        {dispute.parcel?.parcel_id && <button className="admin-issue-investigate" type="button" aria-label="Investigate Parcel" title="Investigate Parcel" onClick={() => navigate(`/parcel-trace?parcel_id=${dispute.parcel.parcel_id}&dispute_id=${dispute.dispute_id}`)}><FileSearch size={16} aria-hidden="true" /></button>}
      </h3>
      <dl className="admin-issue-properties">
      <DetailRow label="Tracking number"><IssueParcelLink parcel={dispute.parcel} /></DetailRow>
      <DetailRow label="Courier">{dispute.parcel?.courier_name || 'Not provided'}</DetailRow>
      {room && <DetailRow label="Parcel room">{room}</DetailRow>}
      <DetailRow label="Unit">{dispute.resident?.unit_full_code || dispute.parcel?.unit_full_code || 'Not recorded'}</DetailRow>
      <DetailRow label="Parcel status">{!dispute.parcel?.parcel_id ? 'Not linked to a registered parcel' : dispute.parcel.status === 'COLLECTED' ? 'Collected' : 'Pending Collection'}</DetailRow>
      {dispute.reported_delivery_date && <DetailRow label="Reported delivery">{String(dispute.reported_delivery_date).slice(0, 10)}</DetailRow>}
      {dispute.parcel?.parcel_id && <DetailRow label="Registered">{formatMalaysiaDate(dispute.parcel.created_at, dateOptions)}</DetailRow>}
      {dispute.parcel?.collected_at && <DetailRow label="Collected">{formatMalaysiaDate(dispute.parcel.collected_at, dateOptions)}</DetailRow>}
      </dl>
    </section>
  </div>;
}

export function AdminIssueTimeline({ history, showHeading = true }) {
  const groups = new Map();
  for (const item of [...history].reverse()) {
    const day = formatMalaysiaDate(item.created_at);
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(item);
  }
  return <section className="staff-dispute-section admin-issue-detail-timeline" aria-label="Activity History">{showHeading && <h3>Activity History</h3>}
    {groups.size ? [...groups].map(([day, events]) => <section className="admin-issue-activity-day" key={day} aria-label={day}>
      <h4>{day}</h4><ol>{events.map(item => <li key={item.history_id}>
        <span className="admin-issue-activity-avatar" aria-hidden="true">{item.actor ? handlerInitials(item.actor.name) : <Clock3 size={15} />}</span>
        <div><strong>{item.actor?.name || (item.action && item.action !== 'STATUS_CHANGED' ? 'System' : disputeStatusLabel(item.new_status))}</strong>{item.actor && <span className="admin-issue-activity-status">{disputeStatusLabel(item.new_status)}</span>}
          {item.note && <p>{item.note}</p>}{item.reason && <p className="issue-history-reason">Reason: {item.reason}</p>}<time dateTime={item.created_at}>{formatMalaysiaDate(item.created_at, dateOptions)}</time></div>
      </li>)}</ol>
    </section>) : <p className="staff-dispute-empty-copy">No activity recorded.</p>}
  </section>;
}
