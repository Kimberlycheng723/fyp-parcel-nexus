import { Check, RefreshCw, SwitchCamera, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

function cameraMessage(error) {
  if (['NotAllowedError', 'SecurityError'].includes(error?.name)) return 'Camera permission was denied. Allow camera access or choose an existing photo.';
  if (['NotFoundError', 'DevicesNotFoundError'].includes(error?.name)) return 'No camera was found. Choose an existing photo instead.';
  if (['NotReadableError', 'TrackStartError'].includes(error?.name)) return 'The camera is busy. Close other camera apps and try again.';
  return 'The camera could not start. Try again or choose an existing photo.';
}

export function GuidedParcelCamera({ onClose, onUse, onUpload, maxBytes = 5 * 1024 * 1024, generalPhoto = false }) {
  const dialog = useRef(null), video = useRef(null), stream = useRef(null), mounted = useRef(false), capturing = useRef(false);
  const [phase, setPhase] = useState('STARTING'), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  const [photo, setPhoto] = useState(null), [url, setUrl] = useState('');
  const [cameras, setCameras] = useState([]), [deviceId, setDeviceId] = useState(null);
  function stop() { stream.current?.getTracks().forEach((track) => track.stop()); stream.current = null; }
  useEffect(() => {
    mounted.current = true;
    const focus = document.activeElement;
    dialog.current.showModal();
    return () => { mounted.current = false; stop(); if (focus?.isConnected) focus.focus(); };
  }, []);
  useEffect(() => {
    if (!photo) { setUrl(''); return; }
    const next = URL.createObjectURL(photo); setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [photo]);
  useEffect(() => {
    if (photo) return;
    let disposed = false, interrupted = false;
    const element = video.current;
    setPhase('STARTING'); setError('');
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
        const next = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }), width: { ideal: 1280 }, height: { ideal: 960 } } });
        if (disposed || interrupted) { next.getTracks().forEach((track) => track.stop()); return; }
        stream.current = next; element.srcObject = next;
        await element.play();
        if (disposed || interrupted) return;
        if (element.videoWidth && element.videoHeight) setPhase('READY');
        if (generalPhoto && navigator.mediaDevices.enumerateDevices) {
          try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            if (!disposed && !interrupted) setCameras(devices.filter(device => device.kind === 'videoinput' && device.deviceId));
          } catch { /* Capture still works when device discovery is unavailable. */ }
        }
      } catch (failure) {
        if (!disposed && !interrupted) { stop(); setPhase('ERROR'); setError(cameraMessage(failure)); }
      }
    }
    function hidden() {
      if (document.visibilityState !== 'hidden') return;
      interrupted = true; stop(); setPhase('ERROR'); setError('Camera paused while this page was hidden. Try again when you are ready.');
    }
    void start(); document.addEventListener('visibilitychange', hidden);
    return () => { disposed = true; stop(); element?.pause(); if (element) element.srcObject = null; document.removeEventListener('visibilitychange', hidden); };
  }, [attempt, photo, deviceId, generalPhoto]);
  function switchCamera() {
    if (phase !== 'READY' || cameras.length < 2) return;
    const current = stream.current?.getVideoTracks()[0]?.getSettings().deviceId;
    const index = cameras.findIndex(camera => camera.deviceId === current);
    setPhase('STARTING');
    setDeviceId(cameras[(index + 1) % cameras.length].deviceId);
  }
  function ready() {
    const element = video.current;
    if (stream.current && element?.videoWidth && element.videoHeight) setPhase('READY');
  }
  function capture() {
    const element = video.current;
    if (capturing.current || phase !== 'READY' || !element?.videoWidth || !element.videoHeight) return;
    capturing.current = true; setPhase('CAPTURING'); setError('');
    const canvas = document.createElement('canvas');
    // Save the whole camera frame. Guides never become pixels in the evidence.
    canvas.width = element.videoWidth; canvas.height = element.videoHeight;
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Capture unavailable');
      context.drawImage(element, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        capturing.current = false;
        if (!mounted.current) return;
        if (!blob || blob.size > maxBytes) {
          setPhase(stream.current ? 'READY' : 'ERROR'); setError(blob ? 'This photo exceeds the upload limit. Choose a smaller photo instead.' : 'Photo capture failed. Please try again.'); return;
        }
        stop(); setPhoto(new File([blob], `parcel-photo-${Date.now()}.jpg`, { type: 'image/jpeg' })); setPhase('REVIEW');
      }, 'image/jpeg', .9);
    } catch { capturing.current = false; setPhase('READY'); setError('Photo capture failed. Please try again.'); }
  }
  function chooseUpload() { dialog.current?.close(); onClose(); onUpload?.(); }
  // Every take-photo screen uses the camera itself as the surface (like Verify Collection), never a boxed preview.
  return <dialog ref={dialog} className="guided-parcel-camera issue-chat-camera workspace-theme-surface" aria-labelledby="guided-camera-title"
    onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header><h2 id="guided-camera-title">{generalPhoto ? (photo ? 'Review photo' : 'Take photo') : (photo ? 'Review parcel photo' : 'Capture parcel photo')}</h2><button type="button" aria-label="Close camera" onClick={onClose}><X size={20} /></button></header>
    {!generalPhoto && phase !== 'ERROR' && <p className="guided-camera-instruction">{photo ? 'Check that the whole parcel and shipping label are clearly visible.' : 'Keep the whole parcel inside the frame, with the shipping label facing the camera.'}</p>}
    <div className="guided-camera-stage">
      {photo ? <img src={url} alt={generalPhoto ? 'Captured photo' : 'Captured parcel photo'} /> : <><video ref={video} muted playsInline autoPlay onLoadedData={ready} aria-label={generalPhoto ? 'Camera preview' : 'Parcel camera preview'} />
        {!generalPhoto && phase === 'READY' && <div className="guided-camera-frame" aria-hidden="true"><i /><i /><i /><i /></div>}
        {phase === 'STARTING' && <span className="guided-camera-status" role="status">Starting camera...</span>}
      </>}
    </div>
    {error && <p className="guided-camera-error" role="alert">{error}</p>}
    <footer className="issue-camera-controls">
      {photo ? <button type="button" aria-label="Retake" title="Retake" onClick={() => { setPhoto(null); setError(''); }}><RefreshCw size={24} /></button>
        : !generalPhoto && onUpload ? <button type="button" aria-label="Choose photo" title="Choose photo" onClick={chooseUpload}><Upload size={24} /></button> : <span aria-hidden="true" />}
      {photo ? <button className="issue-camera-shutter" type="button" aria-label="Use photo" title="Use photo" onClick={() => onUse(photo)}><Check size={32} /></button>
        : phase === 'ERROR' ? <button className="issue-camera-shutter" type="button" aria-label="Try again" title="Try again" onClick={() => setAttempt(value => value + 1)}><RefreshCw size={28} /></button>
          : <button className="issue-camera-shutter" type="button" aria-label="Capture photo" title="Capture photo" disabled={phase !== 'READY'} onClick={capture}><span aria-hidden="true" /></button>}
      {!photo && cameras.length > 1 ? <button type="button" aria-label="Switch camera" title="Switch camera" disabled={phase !== 'READY'} onClick={switchCamera}><SwitchCamera size={26} /></button> : <span aria-hidden="true" />}
    </footer>
  </dialog>;
}
