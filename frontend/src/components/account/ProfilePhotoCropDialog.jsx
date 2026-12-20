import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clampPhotoPosition, moveProfilePhoto, profilePhotoCrop } from '../../utils/profilePhotoCrop.js';
import { blockUnsavedDismissal } from '../../utils/unsavedChanges.js';

export function ProfilePhotoCropDialog({ file, busy, uploadError, onCancel, onSave }) {
  const dialog = useRef(null), image = useRef(null), stage = useRef(null), gesture = useRef(null);
  const pointers = useRef(new Map()), transform = useRef({ zoom: 1, position: { x: 0, y: 0 } });
  const [url, setUrl] = useState(''), [dimensions, setDimensions] = useState(null);
  const [position, setPosition] = useState({ x: 0, y: 0 }), [zoom, setZoom] = useState(1);
  const [encoding, setEncoding] = useState(false), [error, setError] = useState('');
  const locked = busy || encoding;
  function updateTransform(next) {
    transform.current = next;
    setZoom(next.zoom); setPosition(next.position);
  }
  function beginGesture() {
    const entries = [...pointers.current.entries()].slice(0, 2);
    gesture.current = entries.length ? {
      ...transform.current, ids: entries.map(([id]) => id),
      startPoints: entries.map(([, point]) => point), size: stage.current.clientWidth
    } : null;
  }
  function endPointer(event) {
    if (!pointers.current.delete(event.pointerId)) return;
    beginGesture();
  }
  function changeZoom(value) {
    if (locked || !dimensions) return;
    const size = stage.current.clientWidth, center = { x: size / 2, y: size / 2 };
    updateTransform(moveProfilePhoto({ ...dimensions, size, ...transform.current,
      startPoints: [center], points: [center], zoomTo: value }));
  }
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  useEffect(() => {
    const previous = document.activeElement, root = dialog.current, overflow = document.body.style.overflow;
    root.showModal(); document.body.style.overflow = 'hidden';
    return () => { root.close(); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); };
  }, []);
  useEffect(() => {
    if (locked) { pointers.current.clear(); gesture.current = null; }
  }, [locked]);
  async function save() {
    if (locked || !dimensions) return;
    setEncoding(true); setError('');
    try {
      const crop = profilePhotoCrop(dimensions.width, dimensions.height, zoom, position);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = Math.max(1, Math.min(512, Math.round(crop.size)));
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image.current, crop.x, crop.y, crop.size, crop.size, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .92));
      if (!blob) throw new Error('Photo could not be prepared. Please try another image.');
      await onSave(new File([blob], 'profile-photo.jpg', { type: 'image/jpeg' }));
    } catch (requestError) { setError(requestError.message || 'Photo could not be prepared. Please try again.'); }
    finally { setEncoding(false); }
  }
  const ratio = dimensions ? Math.min(dimensions.width, dimensions.height) : 1;
  const width = dimensions ? dimensions.width / ratio * zoom : 1;
  const height = dimensions ? dimensions.height / ratio * zoom : 1;
  return createPortal(<dialog ref={dialog} data-unsaved-changes="true" data-unsaved-busy={locked} className="profile-crop-dialog workspace-theme-surface" aria-labelledby="profile-crop-title"
    onCancel={event => { event.preventDefault(); if (!locked) onCancel(); }}>
    <header><h2 id="profile-crop-title">Upload Profile Picture</h2><div className="profile-crop-header-actions">
      <button type="button" className="profile-crop-icon" aria-label="Close photo editor" title="Close" disabled={locked} onClick={() => { if (!blockUnsavedDismissal(dialog.current)) onCancel(); }}><X size={20} aria-hidden="true" /></button></div></header>
    <div className="profile-crop-viewport"><div ref={stage} className="profile-crop-stage" tabIndex={0} role="group" aria-label="Photo position" aria-describedby="profile-crop-help" aria-disabled={locked}
      onKeyDown={event => {
        if (['+', '=', '-'].includes(event.key) && !locked) {
          event.preventDefault(); changeZoom(transform.current.zoom + (event.key === '-' ? -.1 : .1)); return;
        }
        const delta = { ArrowLeft: [-.05, 0], ArrowRight: [.05, 0], ArrowUp: [0, -.05], ArrowDown: [0, .05] }[event.key];
        if (!delta || locked) return;
        event.preventDefault(); const current = transform.current;
        updateTransform({ ...current, position: { x: clampPhotoPosition(current.position.x + delta[0]), y: clampPhotoPosition(current.position.y + delta[1]) } });
      }}
      onPointerDown={event => {
        if (locked || !dimensions || event.button !== 0) return;
        event.currentTarget.focus({ preventScroll: true }); event.currentTarget.setPointerCapture(event.pointerId);
        const box = stage.current.getBoundingClientRect();
        pointers.current.set(event.pointerId, { x: event.clientX - box.left, y: event.clientY - box.top });
        beginGesture();
      }}
      onPointerMove={event => {
        const start = gesture.current; if (!start || !pointers.current.has(event.pointerId) || locked) return;
        const box = stage.current.getBoundingClientRect();
        pointers.current.set(event.pointerId, { x: event.clientX - box.left, y: event.clientY - box.top });
        updateTransform(moveProfilePhoto({ ...dimensions, ...start, points: start.ids.map(id => pointers.current.get(id)) }));
      }} onPointerUp={endPointer} onPointerCancel={endPointer} onLostPointerCapture={endPointer}>
      {url && <img ref={image} src={url} alt="Selected profile photo" draggable={false}
        onLoad={event => setDimensions({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
        onError={() => { setDimensions(null); setError('This image could not be opened. Please choose another photo.'); }}
        style={{ width: `${width * 100}%`, height: `${height * 100}%`, left: `${50 + position.x * (width - 1) * 50}%`, top: `${50 + position.y * (height - 1) * 50}%` }} />}
      <span className="profile-crop-mask" aria-hidden="true" />
    </div></div>
    <span id="profile-crop-help" className="profile-crop-help">Drag to position the photo and pinch to zoom. With a keyboard, use arrow keys to move and plus or minus to zoom.</span>
    <div className="profile-crop-tools"><button type="button" className="profile-crop-icon" aria-label="Zoom out" title="Zoom out" disabled={locked || !dimensions || zoom <= 1} onClick={() => changeZoom(zoom - .1)}><ZoomOut size={19} aria-hidden="true" /></button><input type="range" min="1" max="3" step=".01" value={zoom} aria-label="Photo zoom" disabled={locked || !dimensions} onChange={event => changeZoom(Number(event.target.value))} /><button type="button" className="profile-crop-icon" aria-label="Zoom in" title="Zoom in" disabled={locked || !dimensions || zoom >= 3} onClick={() => changeZoom(zoom + .1)}><ZoomIn size={19} aria-hidden="true" /></button></div>
    {(error || uploadError) && <p className="profile-crop-error" role="alert">{error || uploadError}</p>}
    <footer><button type="button" className="dispute-secondary-button" aria-busy={locked} disabled={locked} onClick={onCancel}>Cancel</button><button data-unsaved-save type="button" className="dispute-primary-button" disabled={locked || !dimensions} onClick={save}>{'Save Photo'}</button></footer>
  </dialog>, document.body);
}
