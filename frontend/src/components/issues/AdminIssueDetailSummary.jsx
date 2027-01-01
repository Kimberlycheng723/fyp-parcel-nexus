import { MissingPhoto } from '../common/MissingPhoto.jsx';
import { CalendarDays, ClipboardList, Clock3, Download, Package, Paperclip } from 'lucide-react';
import { IssueAttachmentPreview } from './IssueAttachmentPreview.jsx';
import { IssueResidentAvatar } from './IssueChatMessages.jsx';
import { StaffAvatar } from '../common/StaffAvatar.jsx';
import { formatMalaysiaDate } from '../../utils/disputes.js';
import { formatParcelTableDateTime } from '../../utils/parcelTableDateTime.js';
import { IssueParcelLink } from './IssueParcelLink.jsx';
import { issueParcelStatusLabel } from '../../utils/parcelStatusCopy.js';
import { combineIssueStartHistory, isResidentReportActivity, issueActivityNote } from '../../utils/adminDisputes.js';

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

export function AdminIssueDetailSummary({ dispute, evidence, onParcelUpdated }) {
  const room = dispute.parcel?.parcel_room_name?.trim();
  const parcelStatus = dispute.parcel?.parcel_id ? issueParcelStatusLabel(dispute.parcel) || 'Not recorded' : 'Not registered';
  const deliveryDate = dispute.reported_delivery_date?.slice(0, 10);
  return <div className="admin-issue-detail-summary" role="region" aria-label="Issue information" tabIndex={0}>
    <section className="admin-issue-detail-description" aria-labelledby="admin-issue-description-title">
      <h3 id="admin-issue-description-title"><ClipboardList size={14} aria-hidden="true" />Issue Description</h3>
      {dispute.summary && dispute.issue_type !== 'OTHER' && <p className="admin-issue-detail-short-summary">{dispute.summary}</p>}
      <p className="staff-dispute-description">{dispute.description || 'No description was submitted.'}</p>
    </section>

    <section className="admin-issue-detail-attachments" aria-labelledby="admin-issue-attachments-title">
      <h3 id="admin-issue-attachments-title"><Paperclip size={16} aria-hidden="true" />{`Attachments (${evidence.length})`}</h3>
      {evidence.length ? <div className="admin-issue-attachment-list">{evidence.map(item => <div className="admin-issue-attachment" key={item.evidence_id}>
        {item.url ? <IssueAttachmentPreview className="admin-issue-attachment-preview" photo={item} />
          : <span className="admin-issue-attachment-preview">{item.unavailable && <MissingPhoto />}</span>}
        <div className="admin-issue-attachment-copy"><span title={item.original_filename}>{item.original_filename}</span><small>{item.unavailable ? 'Image unavailable' : attachmentMeta(item)}</small></div>
        {item.url && <a className="admin-issue-attachment-download" href={item.url} download={item.original_filename} aria-label={`Download ${item.original_filename}`} title={`Download ${item.original_filename}`}><Download size={16} aria-hidden="true" /></a>}
      </div>)}</div> : <p className="staff-dispute-empty-copy">No attachments.</p>}
    </section>
    <section className="admin-issue-related-parcel" aria-labelledby="admin-issue-parcel-title">
      <h3 id="admin-issue-parcel-title"><Package size={14} aria-hidden="true" />Parcel Details
      </h3>
      <dl className="admin-issue-properties">
      <DetailRow label="Tracking number"><IssueParcelLink parcel={dispute.parcel} onParcelUpdated={onParcelUpdated} /></DetailRow>
      <DetailRow label="Courier">{dispute.parcel?.courier_name || 'Not provided'}</DetailRow>
      {room && <DetailRow label="Parcel room">{room}</DetailRow>}
      <DetailRow label="Unit">{dispute.resident?.unit_full_code || dispute.parcel?.unit_full_code || 'Not recorded'}</DetailRow>
      <DetailRow label="Parcel status">{parcelStatus}</DetailRow>
      {deliveryDate && <DetailRow label="Reported delivery"><time dateTime={deliveryDate}>{formatMalaysiaDate(`${deliveryDate}T00:00:00+08:00`)}</time></DetailRow>}
      {dispute.parcel?.parcel_id && <DetailRow label="Registered">{formatMalaysiaDate(dispute.parcel.created_at, dateOptions)}</DetailRow>}
      {dispute.parcel?.collected_at && <DetailRow label="Collected">{formatMalaysiaDate(dispute.parcel.collected_at, dateOptions)}</DetailRow>}
      </dl>
    </section>
  </div>;
}

export function AdminIssueTimeline({ disputeId, resident, history, showHeading = true }) {
  const groups = new Map();
  for (const item of combineIssueStartHistory(history).reverse()) {
    const day = formatParcelTableDateTime(item.created_at, { time: false, fallback: 'Date not recorded' });
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(item);
  }
  return <section className="staff-dispute-section admin-issue-detail-timeline" aria-label="Activity History">{showHeading && <h3>Activity History</h3>}
    {groups.size ? [...groups].map(([day, events]) => <section className="admin-issue-activity-day" key={day} aria-label={day}>
      <h4>{day}</h4><ol>{events.map(item => {
        const residentReport = isResidentReportActivity(item);
        const actor = residentReport
          ? { ...resident, ...(item.actor?.role === 'RESIDENT' ? item.actor : {}), role: 'RESIDENT' }
          : item.actor;
        const actorName = residentReport ? resident?.unit_full_code?.trim() || 'Resident' : actor?.name?.trim() || 'System';
        const isSystem = !residentReport && (actor?.role === 'SYSTEM' || actorName.toLowerCase() === 'system');
        const note = residentReport ? 'Reported the issue.' : issueActivityNote(item);
        return <li key={item.history_id}>
          <span className="admin-issue-activity-avatar parcel-history-avatar" aria-hidden="true">{isSystem ? <Clock3 size={15} />
            : actor.role === 'RESIDENT' ? <IssueResidentAvatar disputeId={disputeId}
              person={actor} showPhoto={Boolean(actor.profile_photo_updated_at)} />
              : <StaffAvatar person={actor} />}</span>
          <div><strong>{isSystem ? 'System' : actorName}</strong>
            {note && <p>{note}</p>}{item.reason && <p className="issue-history-reason">Reason: {item.reason}</p>}
            <time dateTime={item.created_at} title={formatParcelTableDateTime(item.created_at)}>{formatParcelTableDateTime(item.created_at, { date: false })}</time></div>
        </li>;
      })}</ol>
    </section>) : <p className="staff-dispute-empty-copy">No activity recorded.</p>}
  </section>;
}
