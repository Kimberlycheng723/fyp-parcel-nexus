import { CalendarDays, CheckCircle2, Clock3, ExternalLink, ImageOff, X, ZoomIn } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { apiDownload, apiRequest } from '../services/api.js';
import { navigate } from '../utils/navigation.js';

export function parcelDetailDate(value) {
  const date = value ? new Date(value) : null;
  return !date || Number.isNaN(date.getTime()) ? 'Not recorded' : new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur', day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).format(date);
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
  return { data, loading, error, page, setPage, retry: () => setRetry(value => value + 1) };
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

function PhotoZoom({ src, title, onClose }) {
  const dialog = useRef(null);
  useEffect(() => { const previous = document.activeElement; dialog.current.showModal();
    return () => { if (previous?.isConnected) previous.focus({ preventScroll: true }); }; }, []);
  return <dialog ref={dialog} className="parcel-photo-lightbox workspace-theme-surface" aria-label={title} onCancel={event => { event.stopPropagation(); onClose(); }}>
    <button type="button" onClick={onClose} aria-label="Close photo"><X size={20} /></button>
    <img src={src} alt={title} />
  </dialog>;
}

export function ParcelPhotoCard({ title, date, src, empty, loading, error, onError, children }) {
  const [zoom, setZoom] = useState(false);
  const Icon = title === 'Collection Photo' ? CheckCircle2 : CalendarDays;
  return <section className="parcel-evidence-photo" aria-label={title}>
    <div className="parcel-photo-caption"><Icon size={18} /><div><h3>{title}</h3><p>{date ? parcelDetailDate(date) : 'Not recorded'}</p></div></div>
    {src && !error ? <button type="button" className="parcel-evidence-image" aria-label={`Enlarge ${title.toLowerCase()}`} onClick={() => setZoom(true)}>
      <img src={src} alt={title} onError={onError} /><span className="parcel-photo-zoom"><ZoomIn size={17} /></span>
    </button> : <div className="parcel-evidence-placeholder"><ImageOff size={26} strokeWidth={1.5} /><span>{error ? 'Photo unavailable' : loading ? 'Loading photo...' : empty || 'No photo uploaded'}</span></div>}
    {children}
    {zoom && src && <PhotoZoom src={src} title={title} onClose={() => setZoom(false)} />}
  </section>;
}

export function ParcelCollectionPhoto({ parcel, history }) {
  const [src, setSrc] = useState(''), [error, setError] = useState(false);
  const photo = history.data?.collection_photo;
  useEffect(() => {
    if (!photo) return;
    const controller = new AbortController(); let url = '';
    setError(false); setSrc('');
    apiDownload(`/parcels/${parcel.parcel_id}/collection-photo`, { signal: controller.signal }).then(({ blob }) => {
      url = URL.createObjectURL(blob);
      if (!controller.signal.aborted) setSrc(url); else URL.revokeObjectURL(url);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [parcel.parcel_id, photo?.uploaded_at]);
  return <ParcelPhotoCard title="Collection Photo" date={photo?.collected_at || parcel.collected_at}
    src={src} error={error || Boolean(history.error && !history.data)} onError={() => setError(true)}
    loading={history.loading || Boolean(photo && !src && !error)} empty={parcel.collected_at ? 'No collection photo' : 'Not collected yet'} />;
}

const CHANGE_LABELS = { tracking_number: 'Tracking number', courier: 'Courier', unit: 'Unit', delivery_person_contact: 'Delivery contact',
  parcel_photo: 'Registration photo', collection_deadline: 'Collection deadline', parcel_room: 'Parcel room' };
function changeValue(key, value) {
  if (value === null || value === undefined || value === '') return 'Not set';
  if (key === 'collection_deadline') return parcelDetailDate(value);
  if (typeof value === 'boolean') return value ? 'Photo uploaded' : 'No photo';
  return String(value);
}

export function ParcelHistoryLog({ history }) {
  const events = history.data?.events || [], pages = history.data?.pagination?.total_pages || 0;
  return <section className="parcel-history" aria-label="Activity Log">
    <h3><Clock3 size={18} />Activity Log</h3>
    {history.error ? <div className="parcel-history-error" role="alert">{history.error} <button type="button" onClick={history.retry}>Try again</button></div>
      : history.loading ? <p role="status" className="parcel-history-empty">Loading activity...</p>
        : !events.length ? <p className="parcel-history-empty">No activity recorded yet.</p>
          : <ol>{events.map(event => <li key={event.event_id} className={event.action === 'Parcel Collected' ? 'is-collected' : ''}>
            <div className="parcel-history-event"><strong>{event.action}</strong><time dateTime={event.created_at}>{parcelDetailDate(event.created_at)}</time></div>
            <p>{event.actor_name}{event.role && event.role !== 'SYSTEM' ? ` · ${event.role.charAt(0) + event.role.slice(1).toLowerCase()}` : ''}</p>
            {event.description && <p>{event.description}</p>}
            {event.changes && Object.keys(event.changes).length > 0 && <ul className="parcel-history-changes">{Object.entries(event.changes).map(([key, change]) => <li key={key}>
              <span>{CHANGE_LABELS[key] || key.replaceAll('_', ' ')}:</span> {changeValue(key, change.before)} <span aria-label="changed to">→</span> {changeValue(key, change.after)}
            </li>)}</ul>}
          </li>)}</ol>}
    {pages > 1 && <div className="parcel-history-pages"><button type="button" disabled={history.page === 1 || history.loading} onClick={() => history.setPage(history.page - 1)}>Newer</button>
      <span>{history.page} / {pages}</span><button type="button" disabled={history.page >= pages || history.loading} onClick={() => history.setPage(history.page + 1)}>Older</button></div>}
  </section>;
}
