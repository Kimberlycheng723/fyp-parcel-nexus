import { RequestError } from '../common/RequestError.jsx';
import { MissingPhoto } from '../common/MissingPhoto.jsx';
import { AlertCircle, ArrowDown, ArrowUpDown, ArrowUp, ChevronDown, ChevronRight, History, Inbox, Search } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { getParcelRegistrationPhoto } from '../../services/api.js';
import { parcelRoomLabel } from '../../utils/parcelRooms.js';
import { formatParcelTableDateTime } from '../../utils/parcelTableDateTime.js';
import { Spinner, LoadingSkeleton } from '../common/Spinner.jsx';
import { ParcelCourier } from '../parcels/ParcelCourier.jsx';
import parcelStackCloudSoft from '../../assets/dashboard/resident-parcel-stack-cloud-soft.png';
import { ParcelEmptyArt } from '../parcels/ParcelEmptyArt.jsx';

const count = value => (Number(value) || 0).toLocaleString('en-MY');
const parcelCount = (value, prefix = '') => `${count(value)} ${prefix}${Number(value) === 1 ? 'parcel' : 'parcels'}`;
function status(parcel) {
  const value = String(parcel.display_status || parcel.status || '').toUpperCase().replaceAll(' ', '_');
  if (value === 'COLLECTED') return { tone: 'collected', label: 'Collected' };
  if (value === 'OVERDUE' || parcel.is_overdue) return { tone: 'overdue', label: 'Overdue' };
  return { tone: 'pending', label: 'Awaiting collection' };
}

export function ResidentAttention({ summary, onReview }) {
  const titleId = useId();
  const roomsId = useId();
  const cloudFilterId = useId();
  const [expanded, setExpanded] = useState(false);
  const [roomsOverflow, setRoomsOverflow] = useState(false);
  const roomTrack = useRef(null);
  const totals = summary.summary || {};
  const overdue = Number(totals.overdue_parcels) || 0;
  const waiting = (Number(totals.pending_collection) || 0) + overdue;
  const rooms = (summary.parcel_rooms || []).filter(room => room.id != null || Number(room.waiting_count) > 0);
  const roomNames = JSON.stringify(rooms.map(room => room.name));
  useLayoutEffect(() => {
    const track = roomTrack.current;
    if (!track) return;
    const context = document.createElement('canvas').getContext('2d');
    let active = true;
    const measure = () => {
      if (!active || !context) return;
      const { width } = track.getBoundingClientRect();
      if (!width) { setRoomsOverflow(false); return; }
      const summary = track.parentElement;
      const link = summary.querySelector('.resident-attention-room-link');
      const entry = link || summary.querySelector('.resident-attention-room-static');
      const style = getComputedStyle(entry);
      const art = getComputedStyle(entry.querySelector('.resident-attention-room-art'));
      const reserved = getComputedStyle(track);
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const longest = Math.max(...JSON.parse(roomNames).map(name => context.measureText(name).width));
      const available = width - parseFloat(reserved.getPropertyValue('--room-inset')) - 1;
      const roomWidth = Math.max(parseFloat(reserved.getPropertyValue('--room-min')), longest + parseFloat(art.width)
        + (parseFloat(style.columnGap) || 0) + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + 2);
      setRoomsOverflow(roomWidth * rooms.length > available);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    document.fonts?.ready.then(measure);
    measure();
    return () => { active = false; observer.disconnect(); };
  }, [roomNames, rooms.length]);
  return <section className={`resident-attention${waiting ? '' : ' is-empty'}`} aria-labelledby={titleId} data-room-overflow={roomsOverflow || undefined}>
    <div className="resident-attention-summary">
    <header className="resident-attention-header">
      <div>
        <h2 id={titleId} className="resident-attention-summary-title">{waiting ? parcelCount(waiting) : "You're all caught up!"}</h2>
        <p>{waiting ? 'Waiting for You' : 'No parcels awaiting collection.'}</p>
      </div>
      <span className="resident-attention-art" aria-hidden="true" style={{ '--room-art-cloud-filter': `url("#${cloudFilterId}")` }}>
        <svg className="resident-attention-art-filter" width="0" height="0" focusable="false">
          <defs>
            <filter id={cloudFilterId} colorInterpolationFilters="sRGB">
              {/* Reduce the opacity of pale blue pixels without dimming the orange boxes. */}
              <feColorMatrix in="SourceGraphic" result="blueMask" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -8 0 8 0 -0.28" />
              <feColorMatrix in="SourceGraphic" result="paleMask" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 8 0 0 -5.2" />
              <feComposite in="blueMask" in2="paleMask" operator="in" />
              <feComponentTransfer result="cloudMask"><feFuncA type="linear" slope=".78" /></feComponentTransfer>
              <feComposite in="SourceGraphic" in2="cloudMask" operator="out" />
            </filter>
          </defs>
        </svg>
        <img src={parcelStackCloudSoft} alt="" />
      </span>
    </header>
    {overdue > 0 && <button type="button" className="resident-attention-overdue" onClick={() => onReview()} aria-label="Review waiting parcels">
      <AlertCircle size={18} aria-hidden="true" />
      {parcelCount(overdue, 'overdue ')}
    </button>}
    </div>
    {waiting > 0 && rooms.length > 0 && <>
      <div className="resident-attention-room-track" ref={roomTrack} aria-hidden="true" />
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
                <span><span className="resident-attention-room-name" title={room.name}>{room.name}</span><strong>{parcelCount(room.waiting_count)}</strong></span>
              </button>}
              <div className={room.id != null ? 'resident-attention-room-static' : 'resident-attention-room-static is-unassigned'}>
                <span className="resident-attention-room-art" aria-hidden="true" />
                <span><span className="resident-attention-room-name" title={room.name}>{room.name}</span><strong>{parcelCount(room.waiting_count)}</strong></span>
              </div>
            </li>)}
          </ul>
        </div>
      </div>
    </>}
  </section>;
}

export function ResidentNotice({ title, message, onRetry, busy = false }) {
  return <RequestError message={message || title} onRetry={onRetry} busy={busy} />;
}

export function ResidentParcelTabs({ activeTab, pendingCount, historyCount, onChange, onKeyDown, tabRefs, idPrefix = 'resident' }) {
  return <div className="resident-tabs" role="tablist" aria-label="Resident parcel tabs">
    {[['pending', 'To Collect', pendingCount, Inbox], ['history', 'History', historyCount, History]].map(([tab, label, total, Icon], index) => (
      <button key={tab} className={activeTab === tab ? 'active' : ''} type="button"
        ref={tabRefs ? node => { tabRefs.current[index] = node; } : undefined}
        role="tab" id={`${idPrefix}-tab-${tab}`} aria-selected={activeTab === tab}
        aria-controls={`${idPrefix}-parcel-results`} tabIndex={activeTab === tab ? 0 : -1}
        onKeyDown={event => onKeyDown?.(event, index)} onClick={() => onChange?.(tab)}>
        <Icon size={16} aria-hidden="true" />{label}<span>{total}</span>
      </button>
    ))}
  </div>;
}

export function ResidentParcelSearch({ search = '', onChange, children }) {
  return <div className="parcel-management-search">
    <Search size={16} aria-hidden="true" />
    <input type="search" aria-label="Search my parcels" value={search} readOnly={!onChange}
      onChange={event => onChange?.(event.target.value)} placeholder="Search by tracking number or courier" />
    {children}
  </div>;
}

function ParcelPhoto({ parcel, samplePhoto }) {
  const [photo, setPhoto] = useState({ url: '', failed: false });
  useEffect(() => {
    let active = true, objectUrl = '';
    const controller = new AbortController();
    setPhoto({ url: '', failed: false });
    if (!samplePhoto && parcel.parcel_photo_url) getParcelRegistrationPhoto(parcel.parcel_photo_url, { signal: controller.signal })
      .then(({ blob }) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) setPhoto({ url: objectUrl, failed: false });
        else URL.revokeObjectURL(objectUrl);
      }).catch(() => { if (active) setPhoto({ url: '', failed: true }); });
    return () => { active = false; controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [parcel.parcel_photo_url, samplePhoto]);
  if (samplePhoto) return <span className="resident-photo-thumbnail"><img src={samplePhoto} alt="" /></span>;
  const missing = !parcel.parcel_photo_url || photo.failed;
  const label = missing ? (photo.failed ? 'Photo unavailable' : 'No photo') : 'Registration photo';
  return <span className="resident-photo-thumbnail" title={label}>
    {photo.url && !photo.failed ? <img src={photo.url} alt={`Parcel ${parcel.tracking_number || ''}`} onError={() => setPhoto(current => ({ ...current, failed: true }))} />
      : <span>{missing ? <MissingPhoto /> : <Spinner label="Loading photo" />}</span>}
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
  isLoading, search, roomId, onView, detailsLoading, sort = '', onSort, selectionLocked = false, samplePhoto }) {
  const pending = tab === 'pending';
  const checkbox = useRef(null), mobileCheckbox = useRef(null);
  const eligible = parcels;
  const count = eligible.filter(parcel => selectedParcelIds.includes(parcel.parcel_id)).length;
  const all = eligible.length > 0 && count === eligible.length;
  useEffect(() => { for (const ref of [checkbox, mobileCheckbox]) if (ref.current) ref.current.indeterminate = count > 0 && !all; }, [count, all]);
  if (isLoading) return <div className="compact-table-frame compact-table-has-footer resident-list-state"><LoadingSkeleton label="Loading parcels" variant="rows" /></div>;
  if (!parcels.length) return <div className="compact-table-frame compact-table-has-footer resident-list-state illustrated-empty-state">
    <ParcelEmptyArt />
    <strong className="illustrated-empty-title">{search || roomId ? 'No parcels found' : pending ? 'No parcels waiting' : 'No collection history yet'}</strong>
    <p className="illustrated-empty-description">{search || roomId ? 'No parcels match the current filters.' : pending ? 'New arrivals will appear here.' : 'Collected parcels will appear here.'}</p>
  </div>;
  return <div className="resident-list-wrap compact-table-frame compact-table-has-footer">
    {pending && <label className="resident-mobile-select-all"><input ref={mobileCheckbox} type="checkbox" checked={all} disabled={selectionLocked || !eligible.length} aria-label="Select all visible parcels" onChange={onToggleAllVisible} />Select all<span>{count} selected</span></label>}
    <table className={`resident-list-table system-compact-table ${pending ? 'is-pending' : 'is-history'}`} role="table" aria-label={pending ? 'Parcels to collect' : 'Collected parcels'}>
      <colgroup>{pending && <col className="resident-col-select" />}<col className="resident-col-photo" /><col />
        <col className="resident-col-courier" /><col className="resident-col-room" /><col className="resident-col-date" />{!pending && <col className="resident-col-date" />}<col className="resident-col-status" /><col className="resident-col-open" /></colgroup>
      <thead role="rowgroup"><tr role="row">
        {pending && <th scope="col"><input ref={checkbox} type="checkbox" checked={all} disabled={selectionLocked || !eligible.length} aria-label="Select all visible parcels" onChange={onToggleAllVisible} /></th>}
        <th scope="col" role="columnheader">Photo</th><th scope="col" role="columnheader">Tracking number</th>
        <th scope="col" role="columnheader">Courier</th><th scope="col" role="columnheader">Parcel room</th>
        <th scope="col" role="columnheader" aria-sort={sort === 'registered_desc' ? 'descending' : sort === 'registered_asc' ? 'ascending' : 'none'}>
          <RegisteredSortButton sort={sort} onSort={onSort} />
        </th>{!pending && <th scope="col" role="columnheader">Collected</th>}<th scope="col" role="columnheader">Status</th>
        <th scope="col" aria-label="Parcel details" />
      </tr></thead>
      <tbody role="rowgroup">{parcels.map(parcel => {
        const state = status(parcel);
        const roomName = parcelRoomLabel(parcel);
        const registered = formatParcelTableDateTime(parcel.created_at);
        const collected = !pending ? formatParcelTableDateTime(parcel.collected_at) : '';
        const checked = pending && selectedParcelIds.includes(parcel.parcel_id);
        return <tr key={parcel.parcel_id} role="row" className={`resident-list-row${checked ? ' is-selected' : ''}`}
          onClick={event => {
            if (!detailsLoading && !event.target.closest('button, input, a, label')) onView?.(parcel);
          }}>
          {pending && <td className="resident-list-select" role="cell"><input type="checkbox" checked={checked} disabled={selectionLocked}
            aria-label={`Select parcel ${parcel.tracking_number}`} onChange={() => onToggleParcel?.(parcel.parcel_id)} /></td>}
          <td className="resident-list-photo" role="cell"><ParcelPhoto parcel={parcel} samplePhoto={samplePhoto} /></td>
          <td className="resident-list-number" role="cell"><span
            className="resident-list-tracking" title={parcel.tracking_number || 'No tracking number'}>{parcel.tracking_number || 'No tracking number'}</span></td>
          <td className="resident-list-courier" role="cell"><ParcelCourier courier={{ ...parcel, badge_color: parcel.courier_badge_color }} badge={parcel.courier_name ? 'brand' : 'generic'} /></td>
          <td className="resident-list-room" role="cell"><span className="resident-list-room-name" title={roomName}>{roomName}</span></td>
          <td className="resident-list-date table-ellipsis-cell" role="cell" title={registered}><span className="resident-list-arrived-label">Arrived: </span><time dateTime={parcel.created_at}>{registered}</time></td>
          {!pending && <td className="resident-list-date resident-list-collected table-ellipsis-cell" role="cell" title={collected}><time dateTime={parcel.collected_at || undefined}>{collected}</time></td>}
          <td className="resident-list-status" role="cell"><span className={`parcel-status-badge ${state.tone}`} title={state.label}>{state.label}</span></td>
          <td className="resident-list-open" role="cell"><button type="button" onClick={() => onView?.(parcel)}
            disabled={detailsLoading} aria-haspopup="dialog" aria-label={`View parcel ${parcel.tracking_number || 'details'}`}>
            <ChevronRight size={15} aria-hidden="true" />
          </button></td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}
