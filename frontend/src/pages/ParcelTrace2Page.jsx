import { Crop, ImageOff, Search, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ProtectedLayout } from '../components/ProtectedLayout.jsx';
import { EnlargedPhoto } from '../components/ParcelTraceEvidence.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getParcelTrace, getParcelTracePhoto, getParcelTraceVisionPhoto, searchParcelTraceVision } from '../services/api.js';
import { traceDay, traceSearchTarget, traceTime } from '../utils/parcelTrace.js';

function Photo({ reference, result, crop, original = false, detection, ocrRegion }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const label = reference ? 'Reference photo' : `Photo for ${result.tracking_number}`;
  useEffect(() => {
    const controller = new AbortController();
    let created;
    setUrl(''); setFailed(false); setOpen(false);
    const load = reference ? Promise.resolve({ blob: reference.blob })
      : getParcelTraceVisionPhoto(result.source, result.id, { signal: controller.signal });
    load.then(({ blob }) => {
      if (!controller.signal.aborted) { created = URL.createObjectURL(blob); setUrl(created); }
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { controller.abort(); if (created) URL.revokeObjectURL(created); };
  }, [reference, result]);
  const box = crop?.cropped ? crop.box : null;
  const [x, y, right, bottom] = box || [];
  const croppedView = box && !original;
  const [viewX, viewY, viewWidth, viewHeight] = croppedView
    ? [x, y, right - x, bottom - y] : [0, 0, crop?.width, crop?.height];
  const [dx, dy, dr, db] = detection?.bounds || box || [];
  const artwork = crop?.width && crop?.height ? <svg role="img" aria-label={label} viewBox={`0 0 ${viewWidth} ${viewHeight}`}>
    <svg width={viewWidth} height={viewHeight} overflow="hidden">
      <image href={url} x={-viewX} y={-viewY} width={crop.width} height={crop.height} preserveAspectRatio="none" onError={() => setFailed(true)} />
      {original && box && <rect x={dx} y={dy} width={dr - dx} height={db - dy} className="trace-vision-crop-box" />}
      {ocrRegion?.length > 0 && <polygon points={ocrRegion.map(point => point.join(',')).join(' ')} className="trace-vision-ocr-box" />}
    </svg>
  </svg> : <img src={url} alt={label} onError={() => setFailed(true)} />;
  return <div className="trace-vision-photo">
    {url && !failed ? <button type="button" aria-label={`Enlarge ${label}`} onClick={() => setOpen(true)}>
      {artwork}</button>
      : <span><ImageOff size={20} aria-hidden="true" />{failed ? 'Photo unavailable' : 'Loading photo...'}</span>}
    {open && <EnlargedPhoto photo={{ url, label }} onClose={() => setOpen(false)} imageOnly>{crop ? artwork : null}</EnlargedPhoto>}
  </div>;
}

function CropPreview({ reference, result, crop, preview }) {
  if (!preview) return null;
  const { detection, ocr, barcode } = preview;
  return <details className="trace-crop-preview">
    <summary>Crop preview</summary>
    <div className="trace-crop-preview-body">
      <div><strong>Original photo</strong><Photo reference={reference} result={result} crop={crop} original detection={detection} /></div>
      <div><strong>Used for matching</strong><Photo reference={reference} result={result} crop={crop} ocrRegion={barcode?.region || ocr?.region} /></div>
      <p>Detection: {detection ? `${detection.label || 'Parcel'} ${detection.confidence.toFixed(2)}` : crop?.cropped ? 'Not available' : 'Full photo used'}</p>
      <p>Barcode: {barcode?.text || 'Not readable'}</p>
      <p>Tracking text: {ocr?.text || (barcode ? 'Not needed' : 'Not readable')}</p>
    </div>
  </details>;
}

export function ParcelTrace2Page() {
  const { user } = useAuth();
  const [tracking, setTracking] = useState('');
  const [reference, setReference] = useState(null);
  const [referenceTracking, setReferenceTracking] = useState('');
  const [source, setSource] = useState('COLLECTION');
  const [from, setFrom] = useState(() => traceDay(Date.now() - 29 * 86400000));
  const [to, setTo] = useState(() => traceDay(Date.now()));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [index, setIndex] = useState(0);
  const [original, setOriginal] = useState(false);
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);

  async function run(label, operation) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(label); setError('');
    try { await operation(controller.signal); }
    catch (failure) { if (!controller.signal.aborted) setError(failure.message || 'Could not complete the request.'); }
    finally { if (request.current === controller) { request.current = null; setBusy(''); } }
  }
  function changeReference(next) { setReference(next); setReferenceTracking(''); setData(null); setIndex(0); }
  function lookup(event) {
    event.preventDefault();
    void run('Finding registration photo...', async signal => {
      const data = await getParcelTrace('parcels', { tracking_number: tracking.trim(), limit: 2 }, { signal });
      const parcelId = traceSearchTarget(data);
      if (!parcelId) throw new Error('No parcel matches this tracking number.');
      const { blob } = await getParcelTracePhoto(parcelId, null, {}, { signal });
      if (!signal.aborted) changeReference({ parcelId, blob, label: data.parcels[0].tracking_number });
    });
  }
  function choosePhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError('Choose a JPEG, PNG or WebP image up to 5 MB.');
      return;
    }
    setError(''); changeReference({ blob: file, label: file.name });
  }
  function search(event) {
    event.preventDefault();
    if (!reference) return;
    setData(null); setIndex(0); setOriginal(false);
    void run('Comparing photos...', async signal => {
      const body = new FormData();
      Object.entries({ source, from, to }).forEach(([key, value]) => body.set(key, value));
      if (reference.parcelId) body.set('parcel_id', reference.parcelId);
      else body.set('reference', reference.blob);
      if (referenceTracking.trim()) body.set('reference_tracking', referenceTracking.trim());
      const results = await searchParcelTraceVision(body, { signal });
      if (!signal.aborted) setData(results);
    });
  }
  const result = data?.results[index];
  return <ProtectedLayout profile={user} pageHeading><div className="parcel-trace-page trace-focused-layout trace-vision">
    <section aria-labelledby="trace-vision-reference">
      <h2 id="trace-vision-reference">Reference photo</h2>
      <form className="trace-vision-lookup" onSubmit={lookup}>
        <label>Tracking number<input required maxLength={120} value={tracking} disabled={Boolean(busy)} onChange={event => setTracking(event.target.value)} placeholder="Enter tracking number" /></label>
        <button type="submit" className="secondary-button" disabled={Boolean(busy) || !tracking.trim()}><Search size={16} /> Find photo</button>
        <label className="secondary-button trace-vision-upload"><Upload size={16} /> Upload photo<input type="file" aria-label="Upload reference photo" accept="image/jpeg,image/png,image/webp" disabled={Boolean(busy)} onChange={choosePhoto} /></label>
      </form>
      {reference && <div className="trace-vision-reference"><Photo key={reference.label} reference={reference} /><span>{reference.label}</span>
        <button type="button" className="secondary-button" aria-label="Remove reference photo" title="Remove reference photo" disabled={Boolean(busy)} onClick={() => changeReference(null)}><X size={16} /></button></div>}
    </section>
    <section aria-labelledby="trace-vision-filters">
      <h2 id="trace-vision-filters">Search photos</h2>
      <form className="trace-vision-lookup" onSubmit={search}>
        <label>Photo source<select value={source} disabled={Boolean(busy)} onChange={event => { setSource(event.target.value); setData(null); }}><option value="COLLECTION">Collection photos</option><option value="REGISTRATION">Registration photos</option></select></label>
        {reference && !reference.parcelId && <label>Reference tracking number (optional)<input maxLength={120} value={referenceTracking} disabled={Boolean(busy)} onChange={event => { setReferenceTracking(event.target.value); setData(null); }} /></label>}
        <label>Start date<input type="date" required max={to} value={from} disabled={Boolean(busy)} onChange={event => { setFrom(event.target.value); setData(null); }} /></label>
        <label>End date<input type="date" required min={from} max={traceDay(Date.now())} value={to} disabled={Boolean(busy)} onChange={event => { setTo(event.target.value); setData(null); }} /></label>
        <button className="primary-button" type="submit" disabled={!reference || Boolean(busy)}><Search size={16} /> Find similar photos</button>
      </form>
    </section>
    {busy && <div className="trace-vision-status"><span role="status">{busy}</span><button type="button" className="secondary-button" onClick={() => { request.current?.abort(); request.current = null; setBusy(''); }}>Cancel</button></div>}
    {error && <p className="trace-error" role="alert">{error}</p>}
    {data && <section className="trace-vision-results" aria-labelledby="trace-vision-results">
      <h2 id="trace-vision-results">{result ? result.strongMatch ? 'Strong match' : data.referenceTrackingReadable !== undefined ? 'Possible match' : index === 0 ? 'Closest match' : 'Selected match' : 'No close matches found. Try another photo.'}</h2>
      {data.referenceTrackingReadable === false && <p className="trace-vision-summary">Tracking number not readable. Showing visually similar parcels.</p>}
      <p className="trace-vision-summary" role="status">{data.checked} {data.checked === 1 ? 'photo' : 'photos'} compared{data.skipped ? ` · ${data.skipped} unavailable` : ''}{data.limited ? ' · Only the latest 200 photos in this range were eligible. Narrow the dates to search earlier photos.' : ''}</p>
      {user?.role === 'ADMIN' && !result && <CropPreview reference={reference} crop={data.referenceCrop} preview={data.referenceCropPreview} />}
      {result && <>
        {(data.referenceCrop?.cropped || result.crop?.cropped) && <div className="trace-vision-view-toggle">
          <button type="button" className="secondary-button" aria-pressed={original} onClick={() => setOriginal(value => !value)}><Crop size={16} />{original ? 'Show cropped photos' : 'Show originals with crop boxes'}</button>
        </div>}
        <div className="trace-vision-pair">
          <figure><figcaption>Reference photo{data.referenceCrop?.cropped === false && <small>Full photo used</small>}</figcaption><Photo reference={reference} crop={data.referenceCrop} original={original} /></figure>
          <figure><figcaption>{result.tracking_number} · {result.courier_name || 'Courier not recorded'}{result.crop?.cropped === false && <small>Full photo used</small>}</figcaption><Photo key={result.id} result={result} crop={result.crop} original={original} /></figure>
        </div>
        {user?.role === 'ADMIN' && <div className="trace-vision-pair">
          <CropPreview reference={reference} crop={data.referenceCrop} preview={data.referenceCropPreview} />
          <CropPreview key={result.id} result={result} crop={result.crop} preview={result.cropPreview} />
        </div>}
        <dl className="trace-vision-metrics">
          {!result.strongMatch && <>
          <div><dt>DINOv2 cosine similarity</dt><dd>{result.similarity.toFixed(3)}</dd></div>
          {result.details && <div><dt>LightGlue geometric matches</dt><dd>{result.details.matches ? `${result.details.inliers} of ${result.details.matches}` : 'No reliable details matched'}</dd></div>}
          </>}
          <div><dt>Photo date</dt><dd>{traceTime(result.photographed_at)}</dd></div>
        </dl>
        <p className="trace-vision-summary">Similar photos do not prove that they show the same parcel. Check the label and tracking number before drawing a conclusion.</p>
        {data.results.length > 1 && <label className="trace-vision-result-picker">Ranked matches<select value={index} onChange={event => setIndex(Number(event.target.value))}>
          {data.results.map((item, rank) => <option key={item.id} value={rank}>{rank + 1}. {item.tracking_number} · {item.strongMatch ? 'Strong match' : 'Possible match'} · {traceTime(item.photographed_at)}</option>)}
        </select></label>}
      </>}
    </section>}
  </div></ProtectedLayout>;
}
