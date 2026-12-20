import { AlertCircle, Barcode, Camera, Check, CheckCircle2, ImagePlus, MapPin, Package, Upload, X } from "lucide-react";
import { MissingPhoto } from '../common/MissingPhoto.jsx';
import { useEffect, useRef, useState } from "react";
import { GuidedParcelCamera } from "../common/GuidedParcelCamera.jsx";
import { getCollectionPhoto, uploadCollectionPhoto } from "../../services/api.js";
import { parcelRoomLabel } from "../../utils/parcelRooms.js";
import { validateCollectionPhoto, verificationError } from "../../utils/collectionVerification.js";
import { ISSUE_PHOTO_ACCEPT } from '../../utils/issuePhotoFormats.js';
import { CollectionEvidenceDetails } from './CollectionEvidenceDetails.jsx';

export function CollectionVerificationParcel({ compact = false, parcel, sessionId, index, total, disabled, mutate, onPhotoPending, onPhotoUploaded, samplePhoto }) {
  const [cameraOpen, setCameraOpen] = useState(false);
  const [error, setError] = useState("");
  const [action, setAction] = useState("");
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState("");
  const [storedPhoto, setStoredPhoto] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [photoRetry, setPhotoRetry] = useState(0);
  const [feedback, setFeedback] = useState("");
  const fileInput = useRef(null), actionRef = useRef(false);
  const photoTrigger = useRef(null);
  const matched = parcel.barcode_status === "MATCHED";
  const ready = matched && parcel.photo_present && !photo;
  const mismatch = parcel.barcode_status === "MISMATCHED";

  useEffect(() => {
    if (!photo) { setPreview(""); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => {
    let disposed = false, url;
    const controller = new AbortController();
    setStoredPhoto(""); setPhotoError("");
    if (!compact && parcel.photo_present) getCollectionPhoto(sessionId, parcel.parcel_id, { signal: controller.signal }).then(({ blob }) => {
      if (disposed) return;
      url = URL.createObjectURL(blob); setStoredPhoto(url);
    }).catch((requestError) => { if (!disposed && requestError.name !== "AbortError") setPhotoError("Saved photo could not be loaded. Please try again."); });
    return () => { disposed = true; controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [compact, sessionId, parcel.parcel_id, parcel.photo_present, parcel.photo_uploaded_at, photoRetry]);

  useEffect(() => { if (disabled) setCameraOpen(false); }, [disabled]);
  useEffect(() => () => onPhotoPending(parcel.parcel_id, false), [parcel.parcel_id, onPhotoPending]);
  useEffect(() => { if (!compact) photoTrigger.current?.focus(); }, []);

  function selectPhoto(value) { setPhoto(value); onPhotoPending(parcel.parcel_id, Boolean(value)); }

  function choosePhoto(event) {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;
    const validation = validateCollectionPhoto(selected);
    setError(validation);
    if (!validation) {
      if (compact) void acceptPhoto(selected);
      else selectPhoto(selected);
    }
  }
  function useCameraPhoto(file) {
    setCameraOpen(false);
    if (disabled || actionRef.current) return;
    const validation = validateCollectionPhoto(file);
    setError(validation);
    if (!validation) selectPhoto(file);
  }

  async function acceptPhoto(file = photo) {
    if (disabled || actionRef.current || !file) return;
    onPhotoPending(parcel.parcel_id, true);
    actionRef.current = true; setAction("photo"); setError(""); setFeedback("");
    let uploaded = false;
    try {
      const result = await mutate((id) => uploadCollectionPhoto(id, parcel.parcel_id, file));
      if (result?.verification_session?.parcels.find((item) => item.parcel_id === parcel.parcel_id)?.photo_present) {
        uploaded = true;
        selectPhoto(null); setFeedback("Collection photo uploaded."); onPhotoUploaded?.();
      }
    } catch (requestError) { setError(verificationError(requestError)); }
    finally { actionRef.current = false; setAction(""); onPhotoPending(parcel.parcel_id, !uploaded && Boolean(photo)); }
  }

  return <article className={`collection-verification-parcel ${ready ? "ready" : ""}${compact ? ' is-compact' : ''}`} aria-label={`Parcel ${index + 1} of ${total}`}>
    {!compact && <><header><span className="collection-parcel-icon"><Package size={19} /></span><div>
      <span>Parcel {index + 1} of {total} · {parcel.courier_name || "Courier not recorded"}</span>
      <h2>{parcel.registered_tracking_number}</h2>
    </div><span className={`collection-verification-badge ${ready ? "ready" : "pending"}`}>
      {ready ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}{ready ? "Ready" : "Needs verification"}</span></header>
    <p className="collection-verification-room"><MapPin size={14} /> Parcel Room: {parcelRoomLabel(parcel)}</p>
    <div className="collection-verification-checks">
      <span className={matched ? "complete" : ""}>{matched ? <CheckCircle2 size={16} /> : <Barcode size={16} />}
        Barcode: {matched ? "Verified" : mismatch ? "Mismatch" : parcel.barcode_status === "UNREADABLE" ? "Unreadable" : "Not verified"}</span>
      <span className={parcel.photo_present ? "complete" : ""}>{parcel.photo_present ? <CheckCircle2 size={16} /> : <Camera size={16} />}
        Photo: {photo ? "Preview awaiting upload" : parcel.photo_present ? "Uploaded" : "Not uploaded"}</span>
    </div></>}
    {compact && <CollectionEvidenceDetails parcel={parcel} samplePhoto={samplePhoto}>
        <p className="collection-evidence-needed">
          <span className={matched ? 'complete' : ''}>{matched ? <Check size={16} aria-hidden="true" /> : <Barcode size={16} aria-hidden="true" />}{matched ? 'Barcode verified' : 'Barcode needed'}</span>
          <span className={parcel.photo_present && !photo ? 'complete' : ''}>{parcel.photo_present && !photo ? <Check size={16} aria-hidden="true" /> : <Camera size={16} aria-hidden="true" />}{photo ? 'Photo ready to upload' : parcel.photo_present ? 'Photo uploaded' : 'Photo needed'}</span>
        </p>
    </CollectionEvidenceDetails>}
    {mismatch && <p className="collection-inline-error" role="alert">Barcode does not match this parcel. Please check the parcel and try again.</p>}
    {error && <p className="collection-inline-error" role="alert">{error}</p>}
    <div className="collection-parcel-verification-actions">
      <button ref={photoTrigger} type="button" disabled={disabled || (!compact && !matched)} onClick={() => setCameraOpen(true)}><Camera size={16} /> {parcel.photo_present ? "Retake Photo" : "Take Photo"}</button>
      <button type="button" disabled={disabled} onClick={() => fileInput.current.click()}><ImagePlus size={16} /> {parcel.photo_present ? 'Reupload Photo' : 'Choose Photo'}</button>
    </div>
    <input hidden ref={fileInput} type="file" accept={ISSUE_PHOTO_ACCEPT} aria-label="Choose parcel photo" onChange={choosePhoto} />
    {action && <p role="status" className="sr-only">Uploading photo...</p>}
    {!compact && feedback && <p className="collection-verification-feedback" role="status">{feedback}</p>}
    {cameraOpen && !disabled && <GuidedParcelCamera generalPhoto={compact} onClose={() => { setCameraOpen(false); photoTrigger.current?.focus(); }} onUse={useCameraPhoto} onUpload={() => fileInput.current?.click()} />}
    {(photo || (!compact && parcel.photo_present)) && <div className="collection-photo-review">
      {preview || storedPhoto ? <img src={preview || storedPhoto} alt={photo ? "Parcel photo preview, not yet uploaded" : "Uploaded parcel collection photo"} />
        : <>{photoError && <MissingPhoto />}<p className={photoError ? undefined : "sr-only"} role="status">{photoError || "Loading saved photo..."}</p></>}
      <div><strong>{photo ? "Review your photo" : "Collection photo uploaded"}</strong>
        {(!compact || photo) && <p>{photo ? "Keep the parcel and shipping label clearly visible. JPG, JPEG, PNG or WebP, up to 5 MB." : "Saved securely for this collection."}</p>}
        {photo && <><button type="button" className="primary" aria-busy={action === "photo"} disabled={disabled} onClick={() => acceptPhoto()}><Upload size={16} /> Use &amp; Upload Photo</button>
          <button type="button" disabled={disabled} onClick={() => setCameraOpen(true)}><Camera size={16} /> Retake</button>
          <button type="button" disabled={disabled} onClick={() => selectPhoto(null)} aria-label="Discard photo preview"><X size={17} /></button></>}
        {!photo && photoError && <button type="button" onClick={() => setPhotoRetry((value) => value + 1)}>Retry Photo</button>}
      </div>
    </div>}
    {!compact && !photo && !parcel.photo_present && <p className="collection-photo-guide">Take a clear photo of the parcel with the shipping label visible.</p>}
  </article>;
}
