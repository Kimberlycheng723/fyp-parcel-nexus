import { AlertCircle, ArrowDown, ArrowDownUp, ArrowUp, ChevronRight, Clock3, ImageOff, MapPin, Package, RefreshCw } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { getParcelRegistrationPhoto } from '../services/api.js';
import { parcelRoomLabel } from '../utils/parcelRooms.js';
import { Spinner } from './Spinner.jsx';
import parcelStack from '../assets/dashboard/resident-parcel-stack.png';

const count = value => (Number(value) || 0).toLocaleString('en-MY');
function date(value, time = false) {
  if (!value || Number.isNaN(new Date(value).getTime())) return 'Not recorded';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur',
    ...(time ? { hour: '2-digit', minute: '2-digit', hour12: true } : { day: '2-digit', month: 'short', year: 'numeric' })
  }).format(new Date(value));
}
function status(parcel) {
  const value = String(parcel.display_status || parcel.status || '').toUpperCase().replaceAll(' ', '_');
  if (value === 'COLLECTED') return { tone: 'collected', label: 'Collected' };
  if (value === 'OVERDUE' || parcel.is_overdue) return { tone: 'overdue', label: 'Overdue' };
  return { tone: 'awaiting', label: 'Awaiting collection' };
}

export function ResidentWaitingBanner({ summary }) {
  const totals = summary.summary || {};
  const waiting = (Number(totals.pending_collection) || 0) + (Number(totals.overdue_parcels) || 0);
  const rooms = (summary.parcel_rooms || []).filter(room => Number(room.waiting_count) > 0);
  return <section className="resident-waiting-banner" aria-label="Waiting parcels">
    <img className="resident-waiting-art" src={parcelStack} alt="" />
    <div className="resident-waiting-content">
      <h2>{waiting ? <>You have <strong>{count(waiting)}</strong> {waiting === 1 ? 'parcel' : 'parcels'} waiting for you!</> : "You're all caught up!"}</h2>
      <div className="resident-waiting-meta">
        {rooms.map(room => <div className="resident-waiting-room" key={room.id || 'unassigned'}><MapPin size={19} aria-hidden="true" />
          <span><strong>{room.name}</strong><span>{count(room.waiting_count)} {Number(room.waiting_count) === 1 ? 'parcel' : 'parcels'}</span></span>
        </div>)}
        {!waiting && <p>No parcels awaiting collection.</p>}
      </div>
    </div>
  </section>;
}

export function ResidentAttention({ summary, onReview }) {
  const titleId = useId();
  const totals = summary.summary || {};
  const overdue = Number(totals.overdue_parcels) || 0;
  const waiting = (Number(totals.pending_collection) || 0) + overdue;
  const rooms = (summary.parcel_rooms || []).filter(room => Number(room.waiting_count) > 0);
  return <section className="resident-attention ops-attention-strip" aria-labelledby={titleId}>
    <header className="ops-attention-strip-heading"><h2 id={titleId}>{overdue ? 'Attention needed' : 'Parcel overview'}</h2></header>
    <ul className={`ops-alert-list resident-combined-alerts${overdue ? ' has-overdue' : ''}`} style={{ '--attention-count': overdue ? 2 : 1 }}>
      <li><div className="ops-attention-item resident-parcel-summary" role="group" aria-label="Waiting parcels">
        <span className="ops-attention-icon"><Package size={18} aria-hidden="true" /></span>
        <div className="resident-waiting-content">
          <h3 className="resident-attention-summary-title">{waiting ? <>You have <strong>{count(waiting)}</strong> {waiting === 1 ? 'parcel' : 'parcels'} waiting for you!</> : "You're all caught up!"}</h3>
          <div className="resident-waiting-meta">
            {rooms.map(room => <div className="resident-waiting-room" key={room.id || 'unassigned'}><MapPin size={16} aria-hidden="true" />
              <span><strong>{room.name}</strong><span>{count(room.waiting_count)} {Number(room.waiting_count) === 1 ? 'parcel' : 'parcels'}</span></span>
            </div>)}
            {!waiting && <p>No parcels awaiting collection.</p>}
          </div>
        </div>
      </div></li>
      {overdue > 0 && <li><button type="button" className="ops-attention-item resident-attention-overdue" onClick={onReview} aria-label="Review waiting parcels">
        <span className="ops-attention-icon"><Clock3 size={18} aria-hidden="true" /></span>
        <span className="ops-attention-copy"><strong>Overdue for collection</strong>
          <span className="ops-attention-detail"><strong>{count(overdue)} {Number(overdue) === 1 ? 'parcel' : 'parcels'}</strong> past the collection deadline</span>
        </span>
        <ChevronRight className="ops-attention-arrow" size={16} aria-hidden="true" />
      </button></li>}
    </ul>
  </section>;
}

export function ResidentNotice({ title, message, onRetry, busy = false }) {
  return <div className="resident-notice ops-attention-strip" role="alert">
    <header className="ops-attention-strip-heading"><h2>Attention needed</h2></header>
    <div className="ops-attention-item">
      <span className="ops-attention-icon"><AlertCircle size={18} aria-hidden="true" /></span>
      <span className="ops-attention-copy"><strong>{title}</strong><span className="ops-attention-detail">{message}</span></span>
      {onRetry && <button className="resident-notice-retry" type="button" onClick={onRetry} disabled={busy} title="Try again" aria-label="Try again"><RefreshCw size={17} /></button>}
    </div>
  </div>;
}

function ParcelPhoto({ parcel, onView, disabled }) {
  const [photo, setPhoto] = useState({ url: '', failed: false });
  useEffect(() => {
    let active = true, objectUrl = '';
    const controller = new AbortController();
    setPhoto({ url: '', failed: false });
    if (parcel.parcel_photo_url) getParcelRegistrationPhoto(parcel.parcel_photo_url, { signal: controller.signal })
      .then(({ blob }) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) setPhoto({ url: objectUrl, failed: false });
        else URL.revokeObjectURL(objectUrl);
      }).catch(() => { if (active) setPhoto({ url: '', failed: true }); });
    return () => { active = false; controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [parcel.parcel_photo_url]);
  const missing = !parcel.parcel_photo_url || photo.failed;
  const label = missing ? (photo.failed ? 'Photo unavailable' : 'No photo') : 'View parcel photo';
  return <button type="button" className="resident-photo-button" onClick={() => onView(parcel)} disabled={disabled}
    title={label} aria-label={`${label}: ${parcel.tracking_number || 'parcel'}`}>
    {photo.url && !photo.failed ? <img src={photo.url} alt={`Parcel ${parcel.tracking_number || ''}`} onError={() => setPhoto(current => ({ ...current, failed: true }))} />
      : <span>{missing ? <ImageOff size={20} /> : <Spinner label="Loading photo" />}<small>{missing ? label : ''}</small></span>}
  </button>;
}

export function ResidentParcelList({ tab, parcels, selectedParcelIds = [], onToggleParcel, onToggleAllVisible,
  isLoading, search, roomId, onView, detailsLoading, sort = '', onSort }) {
  const pending = tab === 'pending';
  const checkbox = useRef(null), mobileCheckbox = useRef(null);
  const eligible = parcels;
  const count = eligible.filter(parcel => selectedParcelIds.includes(parcel.parcel_id)).length;
  const all = eligible.length > 0 && count === eligible.length;
  useEffect(() => { for (const ref of [checkbox, mobileCheckbox]) if (ref.current) ref.current.indeterminate = count > 0 && !all; }, [count, all]);
  if (isLoading) return <div className="resident-list-state" role="status"><Spinner /><span>Loading parcels...</span></div>;
  if (!parcels.length) return <div className="resident-list-state"><Package size={30} aria-hidden="true" />
    <strong>{search || roomId ? 'No parcels found' : pending ? 'No parcels waiting' : 'No collection history yet'}</strong>
    <p>{search || roomId ? 'No parcels match the current filters.' : pending ? 'New arrivals will appear here.' : 'Collected parcels will appear here.'}</p>
  </div>;
  return <div className="resident-list-wrap compact-table-frame compact-table-has-footer">
    {pending && <label className="resident-mobile-select-all"><input ref={mobileCheckbox} type="checkbox" checked={all} disabled={!eligible.length} aria-label="Select all visible parcels" onChange={onToggleAllVisible} />Select all<span>{count} selected</span></label>}
    <table className={`resident-list-table system-compact-table ${pending ? 'is-pending' : 'is-history'}`} role="table" aria-label={pending ? 'Pending parcels' : 'Collected parcels'}>
      <colgroup>{pending && <col className="resident-col-select" />}<col className="resident-col-parcel" />
        <col className="resident-col-room" /><col className="resident-col-status" /><col className="resident-col-date" />{!pending && <col className="resident-col-date" />}</colgroup>
      <thead role="rowgroup"><tr role="row">
        {pending && <th scope="col"><input ref={checkbox} type="checkbox" checked={all} disabled={!eligible.length} aria-label="Select all visible parcels" onChange={onToggleAllVisible} /></th>}
        <th scope="col" role="columnheader">Parcel</th><th scope="col" role="columnheader">Parcel Room</th><th scope="col" role="columnheader">Status</th>
        <th scope="col" role="columnheader" aria-sort={sort === 'registered_desc' ? 'descending' : sort === 'registered_asc' ? 'ascending' : 'none'}>
          <button type="button" className="resident-date-sort" onClick={onSort} title={sort === 'registered_desc' ? 'Sort oldest registered first' : 'Sort newest registered first'}>
            Registered {sort === 'registered_desc' ? <ArrowDown size={15} /> : sort === 'registered_asc' ? <ArrowUp size={15} /> : <ArrowDownUp size={14} />}
          </button>
        </th>{!pending && <th scope="col" role="columnheader">Collected</th>}
      </tr></thead>
      <tbody role="rowgroup">{parcels.map(parcel => {
        const state = status(parcel);
        const checked = pending && selectedParcelIds.includes(parcel.parcel_id);
        return <tr key={parcel.parcel_id} role="row" className={`resident-list-row${checked ? ' is-selected' : ''}`}>
          {pending && <td className="resident-list-select" role="cell"><input type="checkbox" checked={checked}
            aria-label={`Select parcel ${parcel.tracking_number}`} onChange={() => onToggleParcel(parcel.parcel_id)} /></td>}
          <td className="resident-list-parcel" role="cell"><div className="resident-parcel-identity"><ParcelPhoto parcel={parcel} onView={onView} disabled={detailsLoading} />
            <div><button type="button" onClick={() => onView(parcel)} disabled={detailsLoading}
              className="resident-list-tracking" title={parcel.tracking_number || 'No tracking number'} aria-label={`View parcel ${parcel.tracking_number || 'details'}`}>{parcel.tracking_number || 'No tracking number'}</button>
              <span className="resident-list-courier">{parcel.courier_name || 'Unknown courier'}</span></div></div></td>
          <td className="resident-list-room" role="cell"><MapPin size={14} aria-hidden="true" /><span>{parcelRoomLabel(parcel)}</span></td>
          <td className="resident-list-status" role="cell"><span className={`resident-status-pill ${state.tone}`}><i />{state.label}</span>
            {pending && parcel.collection_deadline && <small>{state.tone === 'overdue' ? 'Due' : 'Collect by'} {date(parcel.collection_deadline)}</small>}</td>
          <td className="resident-list-date" role="cell"><time dateTime={parcel.created_at}>{date(parcel.created_at)}</time><span>{date(parcel.created_at, true)}</span></td>
          {!pending && <td className="resident-list-collected" role="cell"><time dateTime={parcel.collected_at || undefined}>{date(parcel.collected_at)}</time></td>}
        </tr>;
      })}</tbody>
    </table>
  </div>;
}
