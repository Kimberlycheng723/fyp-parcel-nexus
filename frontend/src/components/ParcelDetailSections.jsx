import { Clock3, ExternalLink, ImageOff, ImagePlus, UserRound, X, ZoomIn } from 'lucide-react';
import { Children, useEffect, useRef, useState } from 'react';
import { apiDownload, apiRequest, getParcelRegistrationPhoto, getResidentCollectionPhoto } from '../services/api.js';
import { navigate } from '../utils/navigation.js';
import { handlerInitials } from '../utils/adminDisputes.js';
import { formatMalaysiaDate } from '../utils/disputes.js';

export function parcelDetailDate(value) {
  const date = value ? new Date(value) : null;
  return !date || Number.isNaN(date.getTime()) ? 'Not recorded' : new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur', day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).format(date);
}

export function ParcelRecordHeading({ parcel, issues }) {
  const status = parcelRecordStatus(parcel);
  const tone = status === 'COLLECTED' ? 'collected' : status === 'OVERDUE' ? 'overdue' : 'pending';
  const label = tone === 'collected' ? 'Collected' : tone === 'overdue' ? 'Overdue' : 'Awaiting Collection';
  return <div className="parcel-record-heading">
    <div className="parcel-record-title-line"><h2><span>{parcel.tracking_number}</span></h2><span className={`parcel-status-badge ${tone}`}>{label}</span></div>
    <ParcelIssueLinks issues={issues} />
  </div>;
}

function parcelRecordStatus(parcel) {
  const status = (parcel.display_status || parcel.status || '').toUpperCase();
  if (parcel.status === 'COLLECTED' || status === 'COLLECTED') return 'COLLECTED';
  return parcel.is_overdue || status === 'OVERDUE' ? 'OVERDUE' : status;
}

export function parcelDetailStatusLabel(parcel) {
  const status = parcelRecordStatus(parcel);
  const collected = status === 'COLLECTED';
  const overdueStatus = status === 'OVERDUE';
  const deadline = new Date(parcel.collection_deadline).getTime();
  const overdue = overdueStatus && parcel.collection_deadline && Number.isFinite(deadline) && deadline < Date.now();
  const days = Math.floor((Date.now() - deadline) / 86400000);
  return collected ? 'Collected' : overdue ? days ? `Overdue by ${days} day${days === 1 ? '' : 's'}` : 'Overdue by less than a day'
    : overdueStatus ? 'Overdue' : 'Awaiting Collection';
}

export function ParcelDetailStatusBadge({ parcel }) {
  const label = parcelDetailStatusLabel(parcel);
  const tone = label === 'Collected' ? 'collected' : label.startsWith('Overdue') ? 'overdue' : 'pending';
  return <span className={`parcel-status-badge ${tone}`}>{label}</span>;
}

export function ParcelDetailRow({ label, value, children, htmlFor, required = false, className = '', icon: Icon }) {
  const Label = htmlFor ? 'label' : 'span';
  const contents = Children.toArray(children);
  return <div className={`parcel-detail-row ${className}`.trim()}>
    <Label htmlFor={htmlFor} className={Icon ? 'parcel-field-label' : undefined}>
      {Icon && <Icon className="parcel-field-icon" size={15} aria-hidden="true" />}
      <span>{label}:{required && <em aria-hidden="true"> *</em>}</span>
    </Label>
    {contents.length ? <div className="parcel-detail-value">{contents}</div> : <strong>{value}</strong>}
  </div>;
}

export function useParcelHistory(parcelId, enabled = true) {
  const [data, setData] = useState(null), [page, setPage] = useState(1);
  const [loading, setLoading] = useState(enabled), [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setLoading(true); setError('');
    apiRequest(`/parcels/${parcelId}/history?page=${page}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message || 'Unable to load parcel history.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [parcelId, page, retry, enabled]);
  return { data, loading, error, page, setPage, parcelId, retry: () => setRetry(value => value + 1) };
}

export function ParcelIssueLinks({ issues = [] }) {
  return issues.length ? <div className="parcel-related-issues" aria-label="Related issues">
    {issues.map(issue => <a key={issue.dispute_id} href={`/issues?dispute_id=${issue.dispute_id}`}
      onClick={event => { if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault(); navigate(event.currentTarget.getAttribute('href')); }}>
      <ExternalLink size={13} /> {issue.dispute_reference || 'Related issue'}
    </a>)}
  </div> : null;
}

export function PhotoZoom({ src, title, onClose }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  function close() {
    dialog.current.close();
    onClose();
  }
  return <dialog ref={dialog} className="parcel-photo-lightbox workspace-theme-surface" aria-label={title}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }}>
    <button type="button" onClick={close} aria-label="Close photo"><X size={20} aria-hidden="true" /></button>
    <img src={src} alt={title} />
  </dialog>;
}

export function ParcelPhotoCard({ title, captionLabel, date, src, empty, loading, error, onError, children, hideEmptyStatus = false, onReplace, uploading = false }) {
  const [zoom, setZoom] = useState(false);
  const hasPhoto = Boolean(src && !error);
  const photoStatus = error ? 'Photo unavailable' : loading ? 'Loading photo...' : empty || 'No photo uploaded';
  const dateText = date ? parcelDetailDate(date) : 'Not recorded';
  return <section className="parcel-evidence-photo" aria-label={title}>
    <div className="parcel-photo-caption">
      {captionLabel ? <p className="parcel-photo-inline-caption"><strong>{captionLabel}:</strong> {dateText}</p> : <><h3>{title}</h3><p>{dateText}</p></>}
      {!hasPhoto && (!hideEmptyStatus || loading || error) && <p className="parcel-photo-status" role={loading ? 'status' : undefined}>{photoStatus}</p>}
      {children}
    </div>
    <div className="parcel-photo-preview-frame">
    {hasPhoto ? <button type="button" className="parcel-evidence-image" aria-label={`Enlarge ${title.toLowerCase()}`} onClick={() => setZoom(true)}>
      <img src={src} alt={title} onError={onError} /><span className="parcel-photo-zoom"><ZoomIn size={17} /></span>
    </button> : <div className="parcel-evidence-placeholder" aria-hidden="true"><ImageOff size={22} strokeWidth={1.5} /></div>}
    {onReplace && <button type="button" className="parcel-photo-replace" onClick={onReplace} disabled={uploading}>
      <ImagePlus size={16} aria-hidden="true" />{uploading ? 'Uploading...' : src ? 'Replace photo' : 'Upload photo'}
    </button>}
    </div>
    {zoom && src && <PhotoZoom src={src} title={title} onClose={() => setZoom(false)} />}
  </section>;
}

export function ParcelCollectionPhoto({ parcel, history, resident = false }) {
  const [src, setSrc] = useState(''), [error, setError] = useState(false);
  const photo = history?.data?.collection_photo;
  const collected = parcelRecordStatus(parcel) === 'COLLECTED';
  const hasPhoto = collected && (resident ? Boolean(parcel.collection_photo_available) : Boolean(photo));
  const date = photo?.collected_at || parcel.collected_at;
  useEffect(() => {
    if (!hasPhoto) { setSrc(''); return; }
    const controller = new AbortController(); let url = '';
    setError(false); setSrc('');
    const options = { signal: controller.signal };
    const download = resident ? getResidentCollectionPhoto(parcel.parcel_id, options)
      : apiDownload(`/parcels/${parcel.parcel_id}/collection-photo`, options);
    download.then(({ blob }) => {
      url = URL.createObjectURL(blob);
      if (!controller.signal.aborted) setSrc(url); else URL.revokeObjectURL(url);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [parcel.parcel_id, hasPhoto, date, photo?.uploaded_at, resident]);
  if (!collected || (resident && !hasPhoto)) return null;
  return <ParcelPhotoCard title="Collection Photo" captionLabel={resident ? 'Collection' : undefined} date={date}
    src={src} error={error || Boolean(history?.error && !history?.data)} onError={() => setError(true)}
    loading={history?.loading || Boolean(hasPhoto && !src && !error)} hideEmptyStatus />;
}

const CHANGE_LABELS = { tracking_number: 'Tracking number', courier: 'Courier', unit: 'Unit', delivery_person_contact: 'Delivery contact',
  parcel_photo: 'Registration photo', collection_deadline: 'Collection deadline', parcel_room: 'Parcel room', status: 'Status' };
const HISTORY_ACTION_LABELS = {
  'Parcel Registered': 'Parcel Registered',
  'Parcel Collected': 'Parcel Collected',
  'Parcel Edited': 'Parcel information updated',
  'Parcel Overdue': 'Became overdue',
  'Parcel Reminder Sent': 'Overdue reminder sent',
  'Parcel Removed': 'Removed',
  'Parcel Collection Corrected': 'Collection Reversed'
};
function ParcelHistoryChanges({ event }) {
  return Object.entries(event.changes).map(([key, change]) => {
    if (key === 'delivery_contact_changed') return <p key={key} className="parcel-history-action">Delivery contact changed</p>;
    const reason = key === 'parcel_room' ? event.room_change_reason
      : key === 'unit' || key === 'status' ? event.reason : null;
    const photoAction = !change.after || change.after === 'Photo removed' || change.after === 'No photo' ? 'removed'
      : change.before && change.before !== 'No photo' ? 'replaced' : 'uploaded';
    const title = key === 'unit' ? 'Unit Reassigned' : key === 'parcel_photo' ? `Registration photo ${photoAction}`
      : `${CHANGE_LABELS[key] || key.replaceAll('_', ' ')} changed`;
    return <div key={key} className="parcel-history-change">
      <p className="parcel-history-action">{title}{key !== 'parcel_photo' && <>: {changeValue(key, change.before)} <span aria-label="changed to">→</span> {changeValue(key, change.after)}</>}</p>
      {reason && <p className="parcel-correction-reason"><strong>Reason:</strong> {reason}</p>}
    </div>;
  });
}
function historyActor(event) {
  const role = event.role ? event.role.charAt(0) + event.role.slice(1).toLowerCase().replaceAll('_', ' ') : '';
  const name = event.actor_name || role || 'System';
  return { name, role: role && role !== 'System' && name.toLowerCase() !== role.toLowerCase() ? role : '' };
}
function changeValue(key, value) {
  if (value === null || value === undefined || value === '') return 'Not set';
  if (key === 'collection_deadline') return parcelDetailDate(value);
  if (typeof value === 'boolean') return value ? 'Photo uploaded' : 'No photo';
  return String(value);
}

function RegistrationPhotoLink({ photo }) {
  const [open, setOpen] = useState(false), [src, setSrc] = useState(''), [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController(); let url = '';
    setSrc(''); setError('');
    getParcelRegistrationPhoto(photo.photo_url, { signal: controller.signal }).then(({ blob }) => {
      url = URL.createObjectURL(blob);
      if (!controller.signal.aborted) setSrc(url); else URL.revokeObjectURL(url);
    }).catch(() => { if (!controller.signal.aborted) { setError('Photo unavailable. Please try again.'); setOpen(false); } });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [open, photo.photo_url]);
  return <>
    <button type="button" className="parcel-history-photo-link" onClick={() => setOpen(true)} disabled={open && !src}>
      <ExternalLink size={13} aria-hidden="true" />{open && !src ? 'Opening photo...' : photo.label}
    </button>
    {error && <p className="parcel-history-error" role="alert">{error}</p>}
    {open && src && <PhotoZoom src={src} title={photo.label.replace(/^View /, '')} onClose={() => { setOpen(false); setSrc(''); }} />}
  </>;
}

function PreviousCollection({ event, parcelId }) {
  const previous = event.previous_collection;
  const [expanded, setExpanded] = useState(false), [src, setSrc] = useState(''), [error, setError] = useState(false);
  useEffect(() => {
    if (!expanded || !previous?.has_photo) return;
    const controller = new AbortController(); let url = '';
    setError(false);
    apiDownload(`/parcels/${parcelId}/collection-photo?history_event=${event.event_id}`, { signal: controller.signal })
      .then(({ blob }) => { url = URL.createObjectURL(blob); if (!controller.signal.aborted) setSrc(url); else URL.revokeObjectURL(url); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); setSrc(''); };
  }, [expanded, parcelId, event.event_id, previous?.has_photo]);
  if (!previous) return null;
  return <details className="parcel-previous-collection" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>Previous collection</summary>
    {expanded && <>
      <dl><div><dt>Collected</dt><dd>{parcelDetailDate(previous.collected_at)}</dd></div>
        <div><dt>Collected by</dt><dd>{previous.collected_by || 'Not recorded'}</dd></div>
        {previous.verified_by_name && <div><dt>Verified by</dt><dd>{previous.verified_by_name}</dd></div>}
      </dl>
      {previous.has_photo ? <ParcelPhotoCard title="Previous Collection Photo" date={previous.photo_uploaded_at || previous.collected_at}
        src={src} loading={!src && !error} error={error} onError={() => setError(true)} /> : <p>No collection photo recorded.</p>}
    </>}
  </details>;
}

export function ParcelHistoryLog({ history }) {
  const events = history.data?.events || [], pages = history.data?.pagination?.total_pages || 0;
  const groups = new Map();
  for (const event of events) {
    const timestamp = new Date(event.created_at);
    const date = Number.isNaN(timestamp.getTime()) ? 'Date not recorded' : new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kuala_Lumpur', day: '2-digit', month: 'short', year: 'numeric'
    }).format(timestamp);
    if (!groups.has(date)) groups.set(date, []);
    groups.get(date).push(event);
  }
  return <section className="parcel-history" aria-label="Activity Log">
    <h3>Activity Log</h3>
    {history.error ? <div className="parcel-history-error" role="alert">{history.error} <button type="button" onClick={history.retry}>Try again</button></div>
      : history.loading ? <p role="status" className="parcel-history-empty">Loading activity...</p>
        : !events.length ? <p className="parcel-history-empty">No activity recorded yet.</p>
          : [...groups].map(([date, entries]) => <div className="parcel-history-day" key={date}><h4>{date}</h4><ol>{entries.map(event => {
            const actor = historyActor(event);
            return <li key={event.event_id} className="parcel-history-item">
            <span className="parcel-history-avatar" aria-hidden="true">{actor.name === 'System' ? <Clock3 size={15} />
              : event.role === 'RESIDENT' ? <UserRound size={15} /> : handlerInitials(actor.name)}</span>
            <div className="parcel-history-event-body">
            <div className="parcel-history-event"><strong>{actor.name}</strong>{actor.role && <span className="parcel-history-role">· {actor.role}</span>}</div>
            {event.action === 'Parcel Edited' && event.changes && Object.keys(event.changes).length > 0
              ? <ParcelHistoryChanges event={event} />
              : <p className="parcel-history-action">{HISTORY_ACTION_LABELS[event.action] || event.action}{event.action === 'Parcel Collection Corrected' && <>: Collected <span aria-label="changed to">→</span> Pending Collection</>}</p>}
            {event.action === 'Parcel Collected' && <p className="parcel-history-verifier">{event.collection_verified_by?.name
              ? `Collection verified by ${event.collection_verified_by.name}${event.collection_verified_by.role === 'GUARD' ? ' · Guard' : ''}`
              : 'Collection verification guard not recorded.'}</p>}
            {event.action === 'Parcel Collection Corrected' && <>
              <p className="parcel-correction-reason"><strong>Reason:</strong> {event.reason}</p>
              <PreviousCollection event={event} parcelId={history.parcelId} />
            </>}
            {event.registration_photos?.length > 0 && <div className="parcel-history-photo-links">{event.registration_photos.map(photo =>
              <RegistrationPhotoLink key={photo.photo_url} photo={photo} />)}</div>}
            <time dateTime={event.created_at}>{formatMalaysiaDate(event.created_at, { hour: '2-digit', minute: '2-digit' })}</time>
            </div>
          </li>; })}</ol></div>)}
    {pages > 1 && <div className="parcel-history-pages"><button type="button" disabled={history.page === 1 || history.loading} onClick={() => history.setPage(history.page - 1)}>Newer</button>
      <span>{history.page} / {pages}</span><button type="button" disabled={history.page >= pages || history.loading} onClick={() => history.setPage(history.page + 1)}>Older</button></div>}
  </section>;
}
