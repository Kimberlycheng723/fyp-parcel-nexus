import { Building2, Calendar, Camera, CloudUpload, Image, ImageOff } from 'lucide-react';
import { ParcelFilterDropdown } from '../components/ParcelFilterDropdown.jsx';
import { FilterDateField } from '../components/FilterDateField.jsx';
import { MobileFilterPanel, MobileFilterToggle, useMobileFilters } from '../components/MobileFilters.jsx';
import { ParcelDetailsDialog } from '../components/ParcelDetailsDialog.jsx';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GuidedParcelCamera } from '../components/GuidedParcelCamera.jsx';
import { ProtectedLayout } from '../components/ProtectedLayout.jsx';
import { ParcelDetailStatusBadge, PhotoZoom } from '../components/ParcelDetailSections.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest, getParcelRooms, getParcelTraceReference, getParcelTraceVisionPhoto, manageParcelTraceReference, searchSimilarParcelPhotos, uploadParcelTraceReference } from '../services/api.js';
import { traceDay, traceTime } from '../utils/parcelTrace.js';
import { takeParcelSearchPhoto } from '../utils/parcelPhotoSearchNavigation.js';
import { readTraceSession, writeTraceSession, TRACE_SESSION_EXPIRED } from '../utils/parcelTraceSession.js';

const RANGES = { TODAY: 0, WEEK: 6, MONTH: 29, QUARTER: 89 };
const PHOTO_OPTIONS = [
  { value: 'ALL', label: 'All' },
  { value: 'REGISTRATION', label: 'Registration' },
  { value: 'COLLECTION', label: 'Collection' },
];
const TIME_WINDOWS = { TODAY: 'Today', WEEK: '7 days', MONTH: '30 days', QUARTER: '90 days', CUSTOM: 'Custom range' };
const DATE_OPTIONS = Object.entries(TIME_WINDOWS).map(([value, label]) => ({ value, label }));

function Photo({ id, source, label, hasPhoto = true }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!hasPhoto) return;
    const controller = new AbortController();
    let created;
    setUrl(''); setFailed(false); setOpen(false);
    const options = { signal: controller.signal };
    const load = source === 'UPLOAD' ? getParcelTraceReference(id, options) : getParcelTraceVisionPhoto(source, id, options);
    load.then(({ blob }) => {
      if (!controller.signal.aborted) { created = URL.createObjectURL(blob); setUrl(created); }
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { controller.abort(); if (created) URL.revokeObjectURL(created); };
  }, [id, source, hasPhoto]);
  return <span className="trace-similar-photo">
    {url && !failed
      ? <button className="trace-photo-frame" type="button" aria-label={`Enlarge ${label}`} onClick={() => setOpen(true)}>
          <img className="trace-photo-fill" src={url} alt="" />
          <img className="trace-photo-original" src={url} alt={label} onError={() => setFailed(true)} />
        </button>
      : <span className="trace-photo-placeholder"><ImageOff size={20} aria-hidden="true" />{failed || !hasPhoto ? 'Photo unavailable' : 'Loading photo...'}</span>}
    {open && <PhotoZoom src={url} title={label} onClose={() => setOpen(false)} />}
  </span>;
}

export function ParcelTrace3Page() {
  const { user } = useAuth();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const reset = () => setVersion(value => value + 1);
    window.addEventListener(TRACE_SESSION_EXPIRED, reset);
    return () => window.removeEventListener(TRACE_SESSION_EXPIRED, reset);
  }, []);
  const owner = user?.user_id ? `${user.user_id}:${user.role}` : null;
  return <ParcelTraceSearch key={`${owner}:${version}`} user={user} owner={owner} />;
}

function ParcelTraceSearch({ user, owner }) {
  const [saved] = useState(() => readTraceSession(owner));
  const [reference, setReference] = useState(saved.reference?.uploadId ? saved.reference : null);
  const [source, setSource] = useState(() => PHOTO_OPTIONS.some(option => option.value === saved.source)
    ? saved.source : saved.status === 'COLLECTED' ? 'COLLECTION' : saved.status ? 'REGISTRATION' : 'ALL');
  const [openFilter, setOpenFilter] = useState(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [room, setRoom] = useState(typeof saved.room === 'string' ? saved.room : '');
  const [rooms, setRooms] = useState([]);
  const [range, setRange] = useState(Object.hasOwn(TIME_WINDOWS, saved.range) ? saved.range : 'MONTH');
  const mobileFilters = useMobileFilters(source !== 'ALL' || room || range !== 'MONTH');
  const [from, setFrom] = useState(() => saved.from || traceDay(Date.now() - 29 * 86400000));
  const [to, setTo] = useState(() => saved.to || traceDay(Date.now()));
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [data, setData] = useState(reference ? saved.data || null : null);
  const [backup, setBackup] = useState(reference ? saved.backup || null : null);
  const [details, setDetails] = useState(null);
  const [detailsError, setDetailsError] = useState('');
  const snapshot = { reference, source, room, range, from, to, data, backup };
  const serialized = JSON.stringify(snapshot);
  const persisted = useRef(serialized);
  const request = useRef(null);
  const detailsRequest = useRef(null);
  const currentFilters = useRef({ source, room, range, from, to });
  const uploadInput = useRef(null);
  useEffect(() => () => {
    request.current?.controller.abort();
    detailsRequest.current?.abort();
  }, []);
  useEffect(() => {
    // Defer consuming the handoff until after React's development effect replay.
    const start = window.setTimeout(() => addPhoto(takeParcelSearchPhoto()), 0);
    return () => window.clearTimeout(start);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    getParcelRooms({ signal: controller.signal }).then(data => setRooms(data.parcel_rooms || [])).catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (persisted.current === serialized) return;
    persisted.current = serialized;
    writeTraceSession(owner, JSON.parse(serialized));
  }, [owner, serialized]);

  async function run(label, operation, phase = 'search') {
    if (request.current) return;
    const controller = new AbortController();
    const job = { controller, phase };
    request.current = job;
    setBusy(label); setError('');
    try { await operation(controller.signal, job); }
    catch (failure) { if (!controller.signal.aborted) setError(failure.message || 'Could not complete the request.'); }
    finally { if (request.current === job) { request.current = null; setBusy(''); } }
  }
  function clearResults() { setData(null); setBackup(null); setProgress(null); setDetailsError(''); }
  function cancelSearch() {
    request.current?.controller.abort();
    request.current = null;
    setBusy('');
  }
  function changeReference(next) {
    if (reference?.uploadId && reference.uploadId !== next?.uploadId) void manageParcelTraceReference(reference.uploadId, 'DELETE').catch(() => {});
    setReference(next); clearResults();
  }
  function choosePhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    addPhoto(file);
  }
  function addPhoto(file) {
    if (!file || request.current) return;
    const filters = currentFilters.current;
    if (filters.range === 'CUSTOM' && !validDates(filters.from, filters.to)) {
      setError('Choose a valid start and end date before adding a photo.');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError('Choose a JPEG, PNG or WebP image up to 5 MB.');
      return;
    }
    clearResults();
    void run('Uploading reference photo...', async (signal, job) => {
      const { id } = await uploadParcelTraceReference(file, { signal });
      if (signal.aborted) return;
      changeReference({ uploadId: id });
      const latest = currentFilters.current;
      if (latest.range === 'CUSTOM' && !validDates(latest.from, latest.to)) {
        setError('Choose a valid start and end date to search.');
        return;
      }
      job.phase = 'search';
      await searchPhotos(id, signal, latest);
    }, 'upload');
  }
  function validDates(start, end) {
    return Boolean(start && end && start <= end && end <= traceDay(Date.now()));
  }
  async function searchPhotos(uploadId, signal, filters) {
    const { source, room, range, from, to } = filters;
    const today = traceDay(Date.now());
    const dates = range === 'CUSTOM' ? { from, to } : { from: traceDay(Date.now() - RANGES[range] * 86400000), to: today };
    const body = stage => {
      const form = new FormData();
      Object.entries({ source, ...dates, stage, reference_id: uploadId }).forEach(([key, value]) => form.set(key, value));
      if (room) form.set('parcel_room_id', room);
      return form;
    };
    const onProgress = ({ checked, total }) => {
      if (!signal.aborted) setProgress(previous => ({
        checked: Math.min(total, Math.max(previous?.checked ?? 0, checked)), total
      }));
    };
    setBusy('Checking tracking numbers...');
    const first = await searchSimilarParcelPhotos(body('TRACKING'), { signal, onProgress });
    if (signal.aborted) return;
    setData(first);
    setBusy('Looking for similar parcels…');
    const second = await searchSimilarParcelPhotos(body('IMAGE'), { signal, onProgress });
    if (!signal.aborted) setBackup(second);
  }
  function changeFilter(key, value, setValue) {
    const filters = currentFilters.current;
    if (filters[key] === value) return;
    setValue(value);
    applyPhotoFilters({ ...filters, [key]: value });
  }
  function resetPhotoFilters() {
    const next = { source: 'ALL', room: '', range: 'MONTH', from: traceDay(Date.now() - 29 * 86400000), to: traceDay(Date.now()) };
    if (Object.entries(next).every(([key, value]) => currentFilters.current[key] === value)) return;
    setSource(next.source); setRoom(next.room); setRange(next.range); setFrom(next.from); setTo(next.to);
    setOpenFilter(null);
    applyPhotoFilters(next);
  }
  function applyPhotoFilters(next) {
    setError('');
    clearResults();
    currentFilters.current = next;
    if (request.current?.phase === 'upload') return;
    if (request.current) cancelSearch();
    if (reference) {
      if (next.range === 'CUSTOM' && !validDates(next.from, next.to)) {
        setError('Choose a valid start and end date to search.');
        return;
      }
      void run('Checking tracking numbers...', signal => searchPhotos(reference.uploadId, signal, next));
    }
  }
  const results = data ? [...data.matches, ...(backup?.similar || [])].slice(0, 10) : [];
  async function openDetails(event, parcelId) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    detailsRequest.current?.abort();
    const controller = new AbortController();
    detailsRequest.current = controller;
    setDetailsError('');
    try {
      const { parcel } = await apiRequest(`/parcels/${encodeURIComponent(parcelId)}`, { signal: controller.signal });
      if (!controller.signal.aborted) setDetails(parcel);
    } catch (failure) {
      if (!controller.signal.aborted) setDetailsError(failure.message || 'Unable to load parcel details.');
    }
  }
  return <ProtectedLayout profile={user} pageHeading={false}><main className="parcel-trace-page trace-focused-layout trace-similar">
    <header className="workspace-page-heading trace-photo-search-header">
      <h1>Parcel Lens</h1>
    </header>
    <div className="trace-finder-filters" role="group" aria-label="Photo search filters">
      <MobileFilterToggle {...mobileFilters.toggle} standalone />
      <MobileFilterPanel {...mobileFilters.panel} onReset={resetPhotoFilters}><div className={`trace-finder-filter-row${range === 'CUSTOM' ? ' has-custom-dates' : ''}`}>
        <ParcelFilterDropdown id="source" icon={Image} label="Photo:" ariaLabel="Photo source" options={PHOTO_OPTIONS} value={source}
          openFilter={openFilter} setOpenFilter={setOpenFilter}
          onChange={value => changeFilter('source', value, setSource)} />
        <ParcelFilterDropdown id="room" icon={Building2} label="Room:" ariaLabel="Parcel Room"
          options={[{ value: '', label: 'All' }, ...rooms.map(({ id, name }) => ({ value: id, label: name }))]} value={room}
          openFilter={openFilter} setOpenFilter={setOpenFilter}
          onChange={value => changeFilter('room', value, setRoom)} />
        <ParcelFilterDropdown id="date" icon={Calendar} label="Date:" options={DATE_OPTIONS} value={range}
          openFilter={openFilter} setOpenFilter={setOpenFilter}
          onChange={value => changeFilter('range', value, setRange)} />
        {range === 'CUSTOM' && <div className="trace-custom-dates">
          <FilterDateField label="From" accessibleLabel="Start date" required max={to} value={from} onChange={event => changeFilter('from', event.target.value, setFrom)} />
          <FilterDateField label="To" accessibleLabel="End date" required min={from} max={traceDay(Date.now())} value={to} onChange={event => changeFilter('to', event.target.value, setTo)} />
        </div>}
      </div></MobileFilterPanel>
    </div>
    <div className={`trace-photo-dropzone${dragging ? ' is-dragging' : ''}${reference ? ' has-photo' : ''}`}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
        if (!busy) setDragging(true);
      }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
      onDrop={event => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        setDragging(false);
        addPhoto(event.dataTransfer.files[0]);
      }}>
      {reference ? <div className="trace-upload-preview">
        <Photo key={reference.uploadId} id={reference.uploadId} source="UPLOAD" label="Uploaded photo" />
      </div> : <>
      <button type="button" className="trace-photo-camera" disabled={Boolean(busy)} onClick={() => setCameraOpen(true)}>
        <span className="trace-photo-camera-icon"><Camera size={24} aria-hidden="true" /></span>
        Take photo
      </button>
      <label className="trace-similar-upload">
        <CloudUpload size={18} aria-hidden="true" />
        Upload photo
        <input ref={uploadInput} type="file" aria-label="Upload parcel photo" accept="image/jpeg,image/png,image/webp" disabled={Boolean(busy)} onChange={choosePhoto} />
      </label>
      </>}
    </div>
    {cameraOpen && createPortal(<GuidedParcelCamera onClose={() => setCameraOpen(false)}
      onUse={file => { setCameraOpen(false); addPhoto(file); }} onUpload={() => uploadInput.current?.click()} />, document.body)}
    {error && <p className="trace-error" role="alert">{error}</p>}
    {detailsError && <p className="trace-error" role="alert">{detailsError}</p>}
    {(data || busy) && <section className="trace-similar-results" aria-label="Search results">
      {busy && <div className="trace-similar-progress">
        <div className={`trace-similar-progress-track${progress ? '' : ' is-pending'}`} role="progressbar"
          aria-label="Parcel photo search progress" aria-valuemin={0} aria-valuemax={progress?.total || 1}
          aria-valuenow={progress ? progress.checked : undefined}
          aria-valuetext={progress ? `${progress.checked} of ${progress.total} photos checked` : undefined}>
          <span style={progress ? { width: `${progress.total ? progress.checked / progress.total * 100 : 0}%` } : undefined} />
        </div>
        {progress && <span>{progress.checked}/{progress.total}</span>}
        <button type="button" className="secondary-button" onClick={cancelSearch}>Cancel</button>
      </div>}
      {!busy && backup && !results.length && <p role="status">No matching parcels found. Try wider filters or another photo.</p>}
      {[[true, 'Same tracking number detected'], [false, 'Looks Similar']].map(([trackingMatch, title]) => {
        const cards = results.filter(item => Boolean(item.trackingMatch) === trackingMatch);
        if (!cards.length) return null;
        return <section className="trace-similar-group" key={title}>
          <h3>{title}</h3>
          <ol className="trace-similar-grid" aria-label={title}>
            {cards.map(item => {
              const parcelId = item.parcel_id || (item.source === 'REGISTRATION' ? item.id : null);
              const tracking = item.tracking_number || 'Not recorded';
              return <li key={`${item.source}:${item.id}`}>
              <Photo id={item.id} source={item.source} label={`Photo for ${tracking}`} hasPhoto={item.hasPhoto} />
              {parcelId ? <a className="trace-similar-card-tracking" title={tracking} href={`/parcels?parcel_id=${encodeURIComponent(parcelId)}`} onClick={event => openDetails(event, parcelId)}>{tracking}</a>
                : <strong className="trace-similar-card-tracking" title={tracking}>{tracking}</strong>}
              <span className="trace-similar-card-meta">{item.unit_reference || 'Unit not recorded'} · {item.courier_name || 'Courier not recorded'} · {item.parcel_room_name || 'Room not recorded'}</span>
              <span className="trace-similar-card-meta">Registered: {traceTime(item.created_at)}</span>
              {item.collected_at && <span className="trace-similar-card-meta">Collected: {traceTime(item.collected_at)}</span>}
              {item.status && <span className="trace-similar-card-location"><ParcelDetailStatusBadge parcel={item} /></span>}
              </li>;
            })}
          </ol>
        </section>;
      })}
    </section>}
    {details && <ParcelDetailsDialog parcel={details} onClose={() => setDetails(null)} />}
  </main></ProtectedLayout>;
}
