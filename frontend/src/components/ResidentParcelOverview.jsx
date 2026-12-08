import { AlertCircle, ArrowDown, ArrowUpDown, ArrowUp, ChevronDown, ChevronRight, ImageOff, MapPin, Package, RefreshCw } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { getParcelRegistrationPhoto } from '../services/api.js';
import { parcelRoomLabel } from '../utils/parcelRooms.js';
import { formatParcelTableDateTime } from '../utils/parcelTableDateTime.js';
import { Spinner } from './Spinner.jsx';
import { ParcelCourier } from './ParcelCourier.jsx';
import parcelStack from '../assets/dashboard/resident-parcel-stack.png';
import parcelStackCloudSoft from '../assets/dashboard/resident-parcel-stack-cloud-soft.png';

const count = value => (Number(value) || 0).toLocaleString('en-MY');
function status(parcel) {
  const value = String(parcel.display_status || parcel.status || '').toUpperCase().replaceAll(' ', '_');
  if (value === 'COLLECTED') return { tone: 'collected', label: 'Collected' };
  if (value === 'OVERDUE' || parcel.is_overdue) return { tone: 'overdue', label: 'Overdue' };
  return { tone: 'pending', label: 'Awaiting Collection' };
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
  const roomsId = useId();
  const [expanded, setExpanded] = useState(false);
  const totals = summary.summary || {};
  const overdue = Number(totals.overdue_parcels) || 0;
  const waiting = (Number(totals.pending_collection) || 0) + overdue;
  const rooms = (summary.parcel_rooms || []).filter(room => room.id != null || Number(room.waiting_count) > 0);
  return <section className="resident-attention" aria-labelledby={titleId}>
    <div className="resident-attention-summary">
    <header className="resident-attention-header">
      <div>
        <h2 id={titleId} className="resident-attention-summary-title">{waiting ? `${count(waiting)} ${waiting === 1 ? 'Parcel' : 'Parcels'}` : "You're all caught up!"}</h2>
        <p>{waiting ? 'Waiting for You' : 'No parcels awaiting collection.'}</p>
      </div>
      <span className="resident-attention-art" aria-hidden="true">
        <img src={parcelStackCloudSoft} alt="" />
      </span>
    </header>
    {overdue > 0 && <button type="button" className="resident-attention-overdue" onClick={() => onReview()} aria-label="Review waiting parcels">
      <AlertCircle size={18} aria-hidden="true" />
      {count(overdue)} Overdue {overdue === 1 ? 'Parcel' : 'Parcels'}
    </button>}
    </div>
    {rooms.length > 0 && <>
      <div className="resident-attention-divider">
        <button type="button" aria-expanded={expanded} aria-controls={roomsId}
          aria-label={expanded ? 'Hide parcel room breakdown' : 'Show parcel room breakdown'} onClick={() => setExpanded(value => !value)}>
          <ChevronDown size={17} aria-hidden="true" />
        </button>
      </div>
      <div id={roomsId} className={`resident-attention-disclosure${expanded ? ' is-expanded' : ''}`}>
        <div>
          <ul className="resident-attention-rooms" aria-label="Parcels by room">
            {rooms.map(room => <li key={room.id ?? 'unassigned'}>
              {room.id != null && <button className="resident-attention-room-link" type="button" onClick={() => onReview(String(room.id))}>
                <span className="resident-attention-room-art" aria-hidden="true" />
                <span>{room.name}<strong>{count(room.waiting_count)} {Number(room.waiting_count) === 1 ? 'Parcel' : 'Parcels'}</strong></span>
              </button>}
              <div className={room.id != null ? 'resident-attention-room-static' : 'resident-attention-room-static is-unassigned'}>
                <span className="resident-attention-room-art" aria-hidden="true" />
                <span>{room.name}<strong>{count(room.waiting_count)} {Number(room.waiting_count) === 1 ? 'Parcel' : 'Parcels'}</strong></span>
              </div>
            </li>)}
          </ul>
        </div>
      </div>
    </>}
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

function ParcelPhoto({ parcel }) {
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
  const label = missing ? (photo.failed ? 'Photo unavailable' : 'No photo') : 'Registration photo';
  return <span className="resident-photo-thumbnail" title={label}>
    {photo.url && !photo.failed ? <img src={photo.url} alt={`Parcel ${parcel.tracking_number || ''}`} onError={() => setPhoto(current => ({ ...current, failed: true }))} />
      : <span>{missing ? <ImageOff size={20} aria-hidden="true" /> : <Spinner label="Loading photo" />}</span>}
  </span>;
}

function RegisteredSortButton({ sort, onSort }) {
  const label = sort === 'registered_desc' ? 'Sort oldest registered first' : 'Sort newest registered first';
  const Icon = sort === 'registered_desc' ? ArrowDown : sort === 'registered_asc' ? ArrowUp : ArrowUpDown;
  return <button type="button" className={`parcel-sort-header${sort ? ' is-active' : ''}`} title={label} onClick={onSort}>
    Registered <Icon size={13} aria-hidden="true" />
  </button>;
}

export function ResidentParcelList({ tab, parcels, selectedParcelIds = [], onToggleParcel, onToggleAllVisible,
  isLoading, search, roomId, onView, detailsLoading, sort = '', onSort, selectionLocked = false }) {
  const pending = tab === 'pending';
  const checkbox = useRef(null), mobileCheckbox = useRef(null);
  const eligible = parcels;
  const count = eligible.filter(parcel => selectedParcelIds.includes(parcel.parcel_id)).length;
  const all = eligible.length > 0 && count === eligible.length;
  useEffect(() => { for (const ref of [checkbox, mobileCheckbox]) if (ref.current) ref.current.indeterminate = count > 0 && !all; }, [count, all]);
  if (isLoading) return <div className="compact-table-frame compact-table-has-footer resident-list-state" role="status"><Spinner /><span>Loading parcels...</span></div>;
  if (!parcels.length) return <div className="compact-table-frame compact-table-has-footer resident-list-state">
    <strong>{search || roomId ? 'No parcels found' : pending ? 'No parcels waiting' : 'No collection history yet'}</strong>
    <p>{search || roomId ? 'No parcels match the current filters.' : pending ? 'New arrivals will appear here.' : 'Collected parcels will appear here.'}</p>
  </div>;
  return <div className="resident-list-wrap compact-table-frame compact-table-has-footer">
    {pending && <label className="resident-mobile-select-all"><input ref={mobileCheckbox} type="checkbox" checked={all} disabled={selectionLocked || !eligible.length} aria-label="Select all visible parcels" onChange={onToggleAllVisible} />Select all<span>{count} selected</span></label>}
    <table className={`resident-list-table system-compact-table ${pending ? 'is-pending' : 'is-history'}`} role="table" aria-label={pending ? 'Pending parcels' : 'Collected parcels'}>
      <colgroup>{pending && <col className="resident-col-select" />}<col className="resident-col-photo" /><col />
        <col className="resident-col-courier" /><col className="resident-col-room" /><col className="resident-col-date" />{!pending && <col className="resident-col-date" />}<col className="resident-col-status" /><col className="resident-col-open" /></colgroup>
      <thead role="rowgroup"><tr role="row">
        {pending && <th scope="col"><input ref={checkbox} type="checkbox" checked={all} disabled={selectionLocked || !eligible.length} aria-label="Select all visible parcels" onChange={onToggleAllVisible} /></th>}
        <th scope="col" role="columnheader">Photo</th><th scope="col" role="columnheader">Tracking Number</th>
        <th scope="col" role="columnheader">Courier</th><th scope="col" role="columnheader">Parcel Room</th>
        <th scope="col" role="columnheader" aria-sort={sort === 'registered_desc' ? 'descending' : sort === 'registered_asc' ? 'ascending' : 'none'}>
          <RegisteredSortButton sort={sort} onSort={onSort} />
        </th>{!pending && <th scope="col" role="columnheader">Collected</th>}<th scope="col" role="columnheader">Status</th>
        <th scope="col" aria-label="Parcel details" />
      </tr></thead>
      <tbody role="rowgroup">{parcels.map(parcel => {
        const state = status(parcel);
        const checked = pending && selectedParcelIds.includes(parcel.parcel_id);
        return <tr key={parcel.parcel_id} role="row" className={`resident-list-row${checked ? ' is-selected' : ''}`}
          onClick={event => {
            if (!detailsLoading && !event.target.closest('button, input, a, label')) onView(parcel);
          }}>
          {pending && <td className="resident-list-select" role="cell"><input type="checkbox" checked={checked} disabled={selectionLocked}
            aria-label={`Select parcel ${parcel.tracking_number}`} onChange={() => onToggleParcel(parcel.parcel_id)} /></td>}
          <td className="resident-list-photo" role="cell"><ParcelPhoto parcel={parcel} /></td>
          <td className="resident-list-number" role="cell"><span
            className="resident-list-tracking" title={parcel.tracking_number || 'No tracking number'}>{parcel.tracking_number || 'No tracking number'}</span></td>
          <td className="resident-list-courier" role="cell"><ParcelCourier courier={{ ...parcel, badge_color: parcel.courier_badge_color }} badge={parcel.courier_name ? 'brand' : 'generic'} /></td>
          <td className="resident-list-room" role="cell">{parcelRoomLabel(parcel)}</td>
          <td className="resident-list-date" role="cell"><span className="resident-list-arrived-label">Arrived: </span><time dateTime={parcel.created_at}>{formatParcelTableDateTime(parcel.created_at)}</time></td>
          {!pending && <td className="resident-list-date resident-list-collected" role="cell"><time dateTime={parcel.collected_at || undefined}>{formatParcelTableDateTime(parcel.collected_at)}</time></td>}
          <td className="resident-list-status" role="cell"><span className={`parcel-status-badge ${state.tone}`}>{state.label}</span></td>
          <td className="resident-list-open" role="cell"><button type="button" onClick={() => onView(parcel)}
            disabled={detailsLoading} aria-haspopup="dialog" aria-label={`View parcel ${parcel.tracking_number || 'details'}`}>
            <ChevronRight size={15} aria-hidden="true" />
          </button></td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}
