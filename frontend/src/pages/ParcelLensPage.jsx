import { RequestError } from '../components/common/RequestError.jsx';
import { MissingPhoto } from '../components/common/MissingPhoto.jsx';
import parcelLensEmptyArt from '../assets/parcel-lens-empty.png';
import { Building2, Camera, Image, X } from 'lucide-react';
import { ParcelFilterDropdown } from '../components/common/ParcelFilterDropdown.jsx';
import { DateRangeFilter } from '../components/common/DateRangeFilter.jsx';
import { MobileFilterPanel, MobileFilterToggle, useMobileFilters } from '../components/common/MobileFilters.jsx';
import { ParcelDetailsDialog } from '../components/parcels/ParcelDetailsDialog.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PhotoUploadArtwork } from '../components/common/PhotoUploadArtwork.jsx';
import { PHOTO_FORMATS } from '../utils/issuePhotoFormats.js';
import { createPortal } from 'react-dom';
import { GuidedParcelCamera } from '../components/common/GuidedParcelCamera.jsx';
import { ProtectedLayout } from '../components/layout/ProtectedLayout.jsx';
import { ParcelDetailStatusBadge, PhotoZoom } from '../components/parcels/ParcelDetailSections.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest, getParcelRooms, getParcelTraceReference, getParcelTraceVisionPhoto, manageParcelTraceReference, searchSimilarParcelPhotos, uploadParcelTraceReference } from '../services/api.js';
import { traceDay, traceTime } from '../utils/parcelTrace.js';
import { clearTraceSession, readTraceSession, writeTraceSession, TRACE_SESSION_EXPIRED } from '../utils/parcelTraceSession.js';

const RANGES = { TODAY: 0, WEEK: 6, MONTH: 29, QUARTER: 89 };
const PHOTO_OPTIONS = [
  { value: 'ALL', label: 'All' },
  { value: 'REGISTRATION', label: 'Registration' },
  { value: 'COLLECTION', label: 'Collection' },
];
const TIME_WINDOWS = { TODAY: 'Today', WEEK: '7 days', MONTH: '30 days', QUARTER: '90 days', CUSTOM: 'Custom range' };
const DATE_OPTIONS = Object.entries(TIME_WINDOWS).map(([value, label]) => ({ value, label }));
const PHOTO_REQUIREMENTS = `${PHOTO_FORMATS} up to 5 MB`;
const CHECKING_TRACKING = 'Checking tracking numbers\u2026';
const INSTANT_REFERENCE_PREVIEW = import.meta.env.VITE_RENDER_LENS_INSTANT_PREVIEW === 'true';

function validDates(start, end) {
  return Boolean(start && end && start <= end && end <= traceDay(Date.now()));
}

function Photo({ id, source, label, hasPhoto = true, onOpen, onExpired, localUrl }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const immediateUrl = attempt === 0 ? localUrl : '';
  useEffect(() => {
    if (!hasPhoto || immediateUrl) return;
    const controller = new AbortController();
    let created;
    setUrl(''); setFailed(false); setOpen(false);
    const options = { signal: controller.signal };
    const load = source === 'UPLOAD' ? getParcelTraceReference(id, options) : getParcelTraceVisionPhoto(source, id, options);
    load.then(({ blob }) => {
      if (!controller.signal.aborted) { created = URL.createObjectURL(blob); setUrl(created); }
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error.status === 404 && onExpired) onExpired();
      else setFailed(true);
    });
    return () => { controller.abort(); if (created) URL.revokeObjectURL(created); };
  }, [id, source, hasPhoto, onExpired, attempt, immediateUrl]);
  const displayedUrl = immediateUrl || url;
  return <span className="trace-similar-photo">
    {displayedUrl && !failed
      ? <button className="trace-photo-frame" type="button" aria-label={`Enlarge ${label}`} onClick={event => {
          if (onOpen) onOpen(event.currentTarget);
          else setOpen(true);
        }}>
          <img className="trace-photo-fill" src={displayedUrl} alt="" />
          <img className="trace-photo-original" src={displayedUrl} alt={label} onError={() => setFailed(true)} />
        </button>
      : failed || !hasPhoto ? <span className="trace-photo-placeholder">
        <MissingPhoto />Photo unavailable
        {failed && source === 'UPLOAD' && id && <button type="button" className="trace-photo-browse" onClick={() => setAttempt(value => value + 1)}>Try Again</button>}
      </span>
      : <span className="sr-only" role="status">Loading photo</span>}
    {open && <PhotoZoom src={displayedUrl} title={label} onClose={() => setOpen(false)} />}
  </span>;
}

export function ParcelLensPage() {
  const { user } = useAuth();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const reset = () => setVersion(value => value + 1);
    window.addEventListener(TRACE_SESSION_EXPIRED, reset);
    return () => window.removeEventListener(TRACE_SESSION_EXPIRED, reset);
  }, []);
  const owner = user?.user_id ? `${user.user_id}:${user.role}` : null;
  const resetSearch = useCallback(() => {
    clearTraceSession();
    setVersion(value => value + 1);
  }, []);
  return <ParcelTraceSearch key={`${owner}:${version}`} user={user} owner={owner} onExpired={resetSearch} />;
}

function ParcelTraceSearch({ user, owner, onExpired }) {
  const [saved] = useState(() => readTraceSession(owner));
  const [reference, setReference] = useState(saved.reference?.uploadId ? saved.reference : null);
  const [preview, setPreview] = useState(null);
  const previewUrl = preview?.url;
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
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
  const [error, setError] = useState(() => reference && saved.searchOutcome === 'failed' ? saved.searchError : '');
  const [searchOutcome, setSearchOutcome] = useState(() => reference ? saved.searchOutcome ?? null : null);
  const [data, setData] = useState(reference ? saved.data || null : null);
  const [backup, setBackup] = useState(reference ? saved.backup || null : null);
  const [gallery, setGallery] = useState(null);
  const resultsRef = useRef(null);
  const [details, setDetails] = useState(null);
  const [detailsError, setDetailsError] = useState('');
  const snapshot = { reference, source, room, range, from, to, data, backup, searchOutcome,
    searchError: searchOutcome === 'failed' ? error : '' };
  const serialized = JSON.stringify(snapshot);
  const persisted = useRef(serialized);
  const request = useRef(null);
  const detailsRequest = useRef(null);
  const currentFilters = useRef({ source, room, range, from, to });
  const uploadInput = useRef(null);
  useEffect(() => () => {
    request.current?.controller.abort();
    request.current = null;
    detailsRequest.current?.abort();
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

  function clearResults() { setData(null); setBackup(null); setProgress(null); setDetailsError(''); setGallery(null); }

  const run = useCallback(async (label, operation, phase = 'search') => {
    if (request.current) return;
    const controller = new AbortController();
    const job = { controller, phase };
    request.current = job;
    setBusy(label); setError(''); setSearchOutcome(null);
    try { await operation(controller.signal, job); }
    catch (failure) {
      if (!controller.signal.aborted) {
        if (job.phase === 'search' && failure.status === 404) onExpired();
        else {
          if (job.phase === 'search') setSearchOutcome('failed');
          setError(failure.message || 'Could not complete the request.');
        }
      }
    }
    finally { if (request.current === job) { request.current = null; setBusy(''); } }
  }, [onExpired]);
  function openGallery(trigger) {
    const photos = [...resultsRef.current.querySelectorAll('.trace-photo-original')]
      .filter(img => !img.complete || img.naturalWidth > 0)
      .map(img => ({ src: img.currentSrc || img.src, title: img.alt, trigger: img.parentElement }));
    const index = photos.findIndex(photo => photo.trigger === trigger);
    if (index >= 0) setGallery({ photos, index });
  }
  function cancelSearch() {
    request.current?.controller.abort();
    request.current = null;
    setBusy('');
  }
  function cancelFromProgress() {
    const wasSearching = request.current?.phase === 'search';
    cancelSearch();
    setSearchOutcome(wasSearching ? 'canceled' : null);
  }
  function retrySearch() {
    if (!reference || request.current) return;
    applyPhotoFilters(currentFilters.current);
  }
  function changeReference(next) {
    if (reference?.uploadId && reference.uploadId !== next?.uploadId) void manageParcelTraceReference(reference.uploadId, 'DELETE').catch(() => {});
    setReference(next); setSearchOutcome(null); clearResults();
    if (!next) setPreview(null);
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
      setError(`Choose a supported image: ${PHOTO_REQUIREMENTS}.`);
      return;
    }
    clearResults();
    const localUrl = INSTANT_REFERENCE_PREVIEW ? URL.createObjectURL(file) : '';
    if (localUrl) setPreview({ url: localUrl });
    void run('Uploading reference photo\u2026', async (signal, job) => {
      let id;
      try {
        ({ id } = await uploadParcelTraceReference(file, { signal }));
      } finally {
        if (localUrl && (!id || signal.aborted)) {
          setPreview(current => current?.url === localUrl ? null : current);
        }
      }
      if (signal.aborted) return;
      changeReference({ uploadId: id });
      if (localUrl) setPreview({ url: localUrl, uploadId: id });
      const latest = currentFilters.current;
      if (latest.range === 'CUSTOM' && !validDates(latest.from, latest.to)) {
        setError('Choose a valid start and end date to search.');
        return;
      }
      job.phase = 'search';
      await searchPhotos(id, signal, latest);
    }, 'upload');
  }
  const searchPhotos = useCallback(async (uploadId, signal, filters) => {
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
    setProgress(null);
    setBusy(CHECKING_TRACKING);
    const first = await searchSimilarParcelPhotos(body('TRACKING'), { signal, onProgress });
    if (signal.aborted) return;
    setData(first);
    setProgress(null);
    setBusy('Looking for similar parcels\u2026');
    const second = await searchSimilarParcelPhotos(body('IMAGE'), { signal, onProgress });
    if (!signal.aborted) setBackup(second);
  }, []);
  useEffect(() => {
    const uploadId = saved.reference?.uploadId;
    if (!uploadId || saved.backup || saved.searchOutcome) return;
    const filters = currentFilters.current;
    if (filters.range === 'CUSTOM' && !validDates(filters.from, filters.to)) return;
    void run(CHECKING_TRACKING, signal => searchPhotos(uploadId, signal, filters));
  }, [saved, run, searchPhotos]);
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
    setSearchOutcome(null);
    clearResults();
    currentFilters.current = next;
    if (request.current?.phase === 'upload') return;
    if (request.current) cancelSearch();
    if (reference) {
      if (next.range === 'CUSTOM' && !validDates(next.from, next.to)) {
        setError('Choose a valid start and end date to search.');
        return;
      }
      void run(CHECKING_TRACKING, signal => searchPhotos(reference.uploadId, signal, next));
    }
  }
  const resultGroups = [
    { title: 'Same Tracking Number', cards: data?.matches || [] },
    { title: 'Visually Similar', cards: backup?.similar || [] },
  ];
  const hasResults = resultGroups.some(({ cards }) => cards.length);
  const uploading = Boolean(busy && request.current?.phase === 'upload');
  const searchProgress = !uploading && progress?.total > 0 ? progress : null;
  const progressText = searchProgress ? `${searchProgress.checked} of ${searchProgress.total} photos checked` : '';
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
  return <ProtectedLayout profile={user} pageHeading={false}><section className="parcel-trace-page trace-focused-layout trace-similar" aria-labelledby="parcel-lens-title">
    <header className="workspace-page-heading trace-photo-search-header">
      <h1 id="parcel-lens-title">Parcel Lens</h1>
    </header>
    <div className="trace-finder-filters" role="group" aria-label="Photo search filters">
      <MobileFilterToggle {...mobileFilters.toggle} standalone />
      <MobileFilterPanel {...mobileFilters.panel} onReset={resetPhotoFilters}><div className="trace-finder-filter-row">
        <ParcelFilterDropdown id="source" icon={Image} label="Photo Type:" ariaLabel="Photo Type" options={PHOTO_OPTIONS} value={source}
          openFilter={openFilter} setOpenFilter={setOpenFilter}
          onChange={value => changeFilter('source', value, setSource)} />
        <ParcelFilterDropdown id="room" icon={Building2} label="Room:" ariaLabel="Parcel Room"
          options={[{ value: '', label: 'All' }, ...rooms.map(({ id, name }) => ({ value: id, label: name }))]} value={room}
          openFilter={openFilter} setOpenFilter={setOpenFilter}
          onChange={value => changeFilter('room', value, setRoom)} />
        <DateRangeFilter options={DATE_OPTIONS} value={range} customValue="CUSTOM" from={from} to={to} max={traceDay(Date.now())}
          openFilter={openFilter} setOpenFilter={setOpenFilter} onPreset={value => changeFilter('range', value, setRange)}
          onRange={(from, to) => {
            setRange('CUSTOM'); setFrom(from); setTo(to);
            applyPhotoFilters({ ...currentFilters.current, range: 'CUSTOM', from, to });
          }} />
        {(source !== 'ALL' || room || range !== 'MONTH') && <button className="parcel-reset-button desktop-filter-reset" type="button" onClick={resetPhotoFilters} title="Clear filters" aria-label="Clear filters">
          <X size={16} aria-hidden="true" />
        </button>}
      </div></MobileFilterPanel>
    </div>
    <div className={`trace-photo-dropzone${dragging ? ' is-dragging' : ''}`}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
        if (!busy) setDragging(true);
      }}
      onDragLeave={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
      onDrop={event => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        setDragging(false);
        addPhoto(event.dataTransfer.files[0]);
      }}>
      <input ref={uploadInput} type="file" aria-label="Upload parcel photo" accept="image/jpeg,image/png,image/webp" hidden disabled={Boolean(busy)} onChange={choosePhoto} />
      {reference || preview ? <div className="trace-upload-preview">
        <Photo key={previewUrl || reference.uploadId} id={preview ? preview.uploadId : reference?.uploadId} source="UPLOAD"
          label="Uploaded photo" onExpired={onExpired} localUrl={previewUrl} />
        {!busy && <button className="trace-upload-remove" type="button"
          aria-label="Remove uploaded photo" title="Remove uploaded photo" onClick={() => {
            changeReference(null);
            setError('');
            requestAnimationFrame(() => uploadInput.current?.parentElement?.querySelector('.trace-photo-browse')?.focus());
          }}><X size={18} aria-hidden="true" /></button>}
      </div> : <>
        <PhotoUploadArtwork />
        <div className="trace-upload-copy">
          <p><span className="trace-upload-drop-prompt">Drop your parcel photo here, or </span><button className="trace-photo-browse" type="button" disabled={Boolean(busy)} onClick={() => uploadInput.current?.click()}><span className="trace-upload-drop-prompt">browse</span><span className="trace-upload-touch-prompt">Upload a parcel photo</span></button></p>
          <p>{PHOTO_REQUIREMENTS}</p>
        </div>
        <div className="trace-upload-divider" aria-hidden="true">or</div>
        <button type="button" className="secondary-button trace-photo-camera" disabled={Boolean(busy)} onClick={() => setCameraOpen(true)}>
          <Camera size={20} aria-hidden="true" />Take Photo
        </button>
      </>}
    </div>
    {cameraOpen && createPortal(<GuidedParcelCamera onClose={() => setCameraOpen(false)}
      onUse={file => { setCameraOpen(false); addPhoto(file); }} onUpload={() => uploadInput.current?.click()} />, document.body)}
    {error && <RequestError message={error} onRetry={searchOutcome === 'failed' ? retrySearch : undefined} />}
    {!error && searchOutcome === 'canceled' && reference && <div className="trace-search-cancelled">
      <span role="status">Photo search canceled.</span>
      <button type="button" className="secondary-button" onClick={retrySearch}>Try Again</button>
    </div>}
    {detailsError && <RequestError message={detailsError} />}
    {busy && <div className="trace-upload-progress">
      <div className="trace-upload-progress-copy">
        <p role="status">{busy}</p>
        <span>{progressText}</span>
      </div>
      <button type="button" className="trace-upload-cancel" aria-label={uploading ? 'Cancel upload' : 'Cancel search'}
        title={uploading ? 'Cancel upload' : 'Cancel search'} onClick={cancelFromProgress}><X size={18} aria-hidden="true" /></button>
      <div className={`trace-upload-progress-track${searchProgress ? ' is-determinate' : ''}`} role="progressbar"
        aria-label={uploading ? 'Photo upload progress' : 'Parcel photo search progress'}
        aria-valuemin={searchProgress ? 0 : undefined} aria-valuemax={searchProgress?.total}
        aria-valuenow={searchProgress?.checked} aria-valuetext={progressText || undefined}>
        <span style={searchProgress ? { width: `${100 * searchProgress.checked / searchProgress.total}%` } : undefined} />
      </div>
    </div>}
    {!busy && backup && !hasResults && <section className="trace-empty-results" aria-label="Search results">
      <div className="trace-similar-empty illustrated-empty-state" role="status">
        <img src={parcelLensEmptyArt} alt="" />
        <strong className="illustrated-empty-title">No matching parcels found</strong>
        <p className="illustrated-empty-description">Try wider filters or another photo.</p>
      </div>
    </section>}
    {hasResults && <section ref={resultsRef} className="trace-similar-results" aria-label="Search results">
      {resultGroups.map(({ title, cards }) => cards.length > 0 && (
        <section className="trace-similar-group" key={title}>
          <h3>{title} <span className="trace-result-count">{cards.length}</span></h3>
          <ol className="trace-similar-grid" aria-label={title}>
            {cards.map(item => {
              const parcelId = item.parcel_id || (item.source === 'REGISTRATION' ? item.id : null);
              const tracking = item.tracking_number || 'Not recorded';
              return <li key={`${item.source}:${item.id}`}>
              <Photo id={item.id} source={item.source} label={`Photo for ${tracking}`} hasPhoto={item.hasPhoto} onOpen={openGallery} />
              {parcelId ? <a className="trace-similar-card-tracking" title={tracking} href={`/parcels?parcel_id=${encodeURIComponent(parcelId)}`} onClick={event => openDetails(event, parcelId)}>{tracking}</a>
                : <strong className="trace-similar-card-tracking" title={tracking}>{tracking}</strong>}
              <span className="trace-similar-card-meta">{item.unit_reference || 'Unit not recorded'} · {item.courier_name || 'Courier not recorded'}&nbsp;· <span className="trace-similar-card-room">{item.parcel_room_name || 'Room not recorded'}</span></span>
              <span className="trace-similar-card-date">Registered: {traceTime(item.created_at)}</span>
              {item.collected_at && <span className="trace-similar-card-date">Collected: {traceTime(item.collected_at)}</span>}
              {item.status && <span className="trace-similar-card-location"><ParcelDetailStatusBadge parcel={item} /></span>}
              </li>;
            })}
          </ol>
        </section>
      ))}
    </section>}
    {gallery && <PhotoZoom src={gallery.photos[gallery.index].src} title={gallery.photos[gallery.index].title}
      onClose={() => {
        gallery.photos[gallery.index].trigger.focus({ preventScroll: true });
        setGallery(null);
      }}
      onNavigate={step => setGallery(current => current && ({
        ...current, index: Math.max(0, Math.min(current.photos.length - 1, current.index + step)),
      }))} />}
    {details && <ParcelDetailsDialog parcel={details} onClose={() => setDetails(null)} />}
  </section></ProtectedLayout>;
}
