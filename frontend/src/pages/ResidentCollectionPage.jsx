import { ArrowLeft, Check, Package, QrCode as QrCodeIcon, RefreshCw, Timer, TimerOff } from "lucide-react";
import QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState } from "react";
import { useWorkspaceTheme } from '../hooks/useWorkspaceTheme.js';
import { Spinner } from "../components/Spinner.jsx";
import { CollectionVerificationFlow } from "../components/CollectionVerificationFlow.jsx";
import { CollectionProgressBar } from "../components/CollectionProgressBar.jsx";
import { CollectionConfirmationDialog } from "../components/CollectionConfirmationDialog.jsx";
import { CollectionSuccess } from "../components/CollectionSuccess.jsx";
import { CollectionExpired } from "../components/CollectionExpired.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useCollectionVerification } from "../hooks/useCollectionVerification.js";
import { cancelCollectionVerification, confirmCollectionVerification, createResidentCollection,
  getActiveCollectionVerifications, getCollectionVerification, getParcelRegistrationPhoto, getResidentParcelDetails } from "../services/api.js";
import { clearResidentCollectionSession, clearVerificationReference, getResidentCollectionSession, saveResidentCollectionSession } from "../utils/collectionSession.js";
import { ACTIVE_VERIFICATION, formatCountdown, remainingSeconds, verificationError, verificationProgress } from "../utils/collectionVerification.js";
import { parcelRoomLabel } from "../utils/parcelRooms.js";
import { formatParcelTableDateTime } from "../utils/parcelTableDateTime.js";
import { navigate } from "../utils/navigation.js";

function CollectionParcelThumbnail({ photoPath }) {
  const [src, setSrc] = useState("");

  useEffect(() => {
    if (!photoPath) return;
    const controller = new AbortController();
    let objectUrl;
    getParcelRegistrationPhoto(photoPath, { signal: controller.signal }).then(({ blob }) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setSrc(objectUrl);
    }).catch(() => {});
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photoPath]);

  return <span className="collection-parcel-icon collection-parcel-thumbnail">
    {src ? <img src={src} alt="Parcel registration photo" onError={() => setSrc("")} /> : <Package size={17} aria-hidden="true" />}
  </span>;
}

function CollectionShell({ children }) {
  const { user } = useAuth();
  useWorkspaceTheme(user?.user_id);
  return <main className="resident-collection-shell workspace-theme-surface">{children}</main>;
}

export function ResidentCollectionPage() {
  const { user } = useAuth();
  const [session, setSession] = useState(() => {
    const saved = getResidentCollectionSession();
    if (saved && saved.resident_id !== user.user_id) { clearResidentCollectionSession(); return null; }
    return saved;
  });
  const collection = session?.collection;
  const { verification, checking, waitingExpired, syncError, unavailable, busy, mutate, refresh } = useCollectionVerification(user.user_id, collection);
  const [qrImage, setQrImage] = useState("");
  const [now, setNow] = useState(Date.now());
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [error, setError] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [parcelDetails, setParcelDetails] = useState({});
  const [isLoadingRooms, setIsLoadingRooms] = useState(false);
  const [roomError, setRoomError] = useState("");
  const [pendingPhotos, setPendingPhotos] = useState(() => new Set());
  const onPhotoPending = useCallback((parcelId, pending) => {
    setPendingPhotos((current) => {
      if (current.has(parcelId) === pending) return current;
      const next = new Set(current);
      if (pending) next.add(parcelId); else next.delete(parcelId);
      return next;
    });
  }, []);
  const regenerationRef = useRef(false), confirmingRef = useRef(false);
  const secondsLeft = remainingSeconds(verification?.expires_at || collection?.expires_at, now);
  const completed = verification?.status === "COMPLETED";
  const closed = verification && verification.status !== ACTIVE_VERIFICATION;
  const disabled = busy || unavailable || closed || secondsLeft === 0;
  const progress = verificationProgress(verification, now);
  const verifiedCount = (verification?.parcels || []).filter((parcel) => parcel.barcode_status === "MATCHED" && parcel.photo_present && !pendingPhotos.has(parcel.parcel_id)).length;
  const canConfirm = progress.canConfirm && pendingPhotos.size === 0;

  useEffect(() => {
    if (completed || closed) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [completed, closed]);

  useEffect(() => {
    if (verification) {
      if (completed) clearResidentCollectionSession();
    }
  }, [Boolean(verification), completed]);

  useEffect(() => {
    let disposed = false;
    if (!collection?.token) { setQrImage(""); return; }
    QRCode.toDataURL(collection.token, { errorCorrectionLevel: "M", margin: 2, width: 720, color: { dark: "#081d33", light: "#ffffff" } })
      .then((image) => { if (!disposed) setQrImage(image); })
      .catch(() => { if (!disposed) setError("Unable to display the collection QR code."); });
    return () => { disposed = true; };
  }, [collection?.token, Boolean(verification)]);

  useEffect(() => {
    let disposed = false, pending = false;
    const controller = new AbortController();
    async function refreshRooms() {
      if (pending || !collection?.parcels?.length || verification) return;
      pending = true; setIsLoadingRooms(true); setRoomError("");
      const entries = await Promise.all(collection.parcels.map(async (parcel) => {
        try {
          const data = await getResidentParcelDetails(parcel.parcel_id, { signal: controller.signal });
          if (data.parcel?.parcel_id !== parcel.parcel_id) throw new Error("Parcel unavailable");
          return [parcel.parcel_id, { label: parcelRoomLabel(data.parcel), photoPath: data.parcel.parcel_photo_url, registeredAt: data.parcel.created_at }];
        } catch { return [parcel.parcel_id, { label: "Room information unavailable", unavailable: true }]; }
      }));
      if (!disposed) {
        setParcelDetails(Object.fromEntries(entries)); setIsLoadingRooms(false);
        setRoomError(entries.some(([, room]) => room.unavailable) ? "Some parcel room details are unavailable." : "");
      }
      pending = false;
    }
    function onVisible() { if (document.visibilityState === "visible") void refreshRooms(); }
    void refreshRooms(); document.addEventListener("visibilitychange", onVisible);
    return () => { disposed = true; controller.abort(); document.removeEventListener("visibilitychange", onVisible); };
  }, [collection?.collection_id, Boolean(verification)]);

  function handleBack() { navigate("/dashboard"); }
  function handleRestart() { clearResidentCollectionSession(); clearVerificationReference(); navigate("/dashboard"); }

  async function handleRegenerate() {
    if (!session?.parcel_ids?.length || regenerationRef.current) return;
    regenerationRef.current = true; setIsRegenerating(true); setError("");
    try {
      const { verification_sessions = [] } = await getActiveCollectionVerifications();
      if (verification_sessions.some((item) => item.collection_id === collection.collection_id)) { await refresh(); return; }
      const response = await createResidentCollection(session.parcel_ids);
      const nextSession = { ...session, resident_id: user.user_id, collection: response.collection, parcel_ids: response.collection.parcels.map(parcel => parcel.parcel_id) };
      saveResidentCollectionSession(nextSession); setSession(nextSession); setNow(Date.now());
    } catch (requestError) { setError(verificationError(requestError)); }
    finally { regenerationRef.current = false; setIsRegenerating(false); }
  }

  async function handleConfirm() {
    if (!canConfirm || busy || confirmingRef.current || unavailable) return;
    confirmingRef.current = true; setError("");
    try {
      const response = await mutate(async (id) => {
        const current = await getCollectionVerification(id);
        if (!verificationProgress(current.verification_session).canConfirm) return current;
        return confirmCollectionVerification(id);
      });
      if (response?.verification_session?.status === ACTIVE_VERIFICATION) setError("Finish the photo step for each parcel you have scanned before confirming.");
    } catch (requestError) { setError(verificationError(requestError)); }
    finally { confirmingRef.current = false; }
  }

  async function handleCancel() {
    if (disabled) return;
    setError("");
    try { await mutate((id) => cancelCollectionVerification(id)); setCancelOpen(false); }
    catch (requestError) { setError(verificationError(requestError)); }
  }

  if (completed) return <CollectionShell><CollectionSuccess onBack={handleRestart} /></CollectionShell>;
  if (["EXPIRED", "CANCELLED"].includes(verification?.status)) return <CollectionShell><CollectionExpired onBack={handleRestart} cancelled={verification.status === "CANCELLED"} /></CollectionShell>;

  if (checking && !verification) return <CollectionShell><section className="collection-empty-page"><Spinner /><p>Checking collection status...</p></section></CollectionShell>;

  if ((!collection && !verification) || unavailable) return <CollectionShell><section className="collection-empty-page">
    <QrCodeIcon size={34} /><h1>{unavailable ? "Verification unavailable" : "No active parcel collection"}</h1>
    <p role={syncError ? "alert" : undefined}>{syncError || "Open Collect parcels from My Parcels to get your QR code."}</p>
    {syncError && !unavailable && <button type="button" onClick={refresh}>Retry</button>}
    <button type="button" onClick={handleBack}>Back to My Parcels</button>
  </section></CollectionShell>;

  const selectedParcels = collection?.parcels || [];
  const roomGroups = new Map();
  for (const parcel of selectedParcels) {
    const room = parcelDetails[parcel.parcel_id]?.label || parcelRoomLabel(parcel);
    if (!roomGroups.has(room)) roomGroups.set(room, []);
    roomGroups.get(room).push(parcel);
  }

  return <CollectionShell><section className={`resident-collection-page${verification ? ' is-verifying' : ''}`}>
    <header className="collection-page-header"><button type="button" onClick={handleBack} aria-label="Back to My Parcels"><ArrowLeft size={19} /></button><div>
      <h1>Parcel Collection</h1>
    </div>
    </header>
    <div className="resident-collection-content">
    {error && <div className="collection-message error" role="alert">{error}</div>}
    {syncError && <div className="collection-message neutral" role="status">{syncError}<button type="button" onClick={refresh}>Retry</button></div>}
    {verification ? <>
      {!closed && <div className={`collection-ready-summary${canConfirm ? ' all-ready' : ''}`}>
        <div className="collection-ready-heading"><strong>{canConfirm ? `All ${progress.total} ${progress.total === 1 ? 'parcel' : 'parcels'} ready` : `${verifiedCount} of ${progress.total} ${progress.total === 1 ? 'parcel' : 'parcels'} ready`}</strong>
          <span className={`collection-ready-expiry${secondsLeft <= 180 ? ' is-urgent' : ''}`}><Timer size={16} aria-hidden="true" />Expires in {formatCountdown(secondsLeft)}</span>
        </div>
        <CollectionProgressBar total={progress.total} value={verifiedCount} label="Parcel readiness progress" />
      </div>}
      {!closed && <>
          <CollectionVerificationFlow key={verification.session_id} verification={verification} disabled={Boolean(disabled)} mutate={mutate}
            pendingPhotos={pendingPhotos} onPhotoPending={onPhotoPending} />
          <footer className="collection-resident-confirm-actions">
            <button type="button" className="collection-cancel-link" disabled={Boolean(disabled)} onClick={() => setCancelOpen(true)}>Cancel collection</button>
            <button type="button" className="collection-confirm-action" disabled={!canConfirm || Boolean(disabled)} onClick={handleConfirm}><Check size={17} />{busy && confirmingRef.current ? 'Confirming...' : 'Confirm collection'}</button>
          </footer>
        </>}
    </> : <>
      <div className={`resident-collection-layout collection-layout-unframed ${waitingExpired ? "expired" : ""}`}>
      <div className="collection-parcel-column">
      <div className={`collection-mobile-qr-instruction${waitingExpired ? ' is-expired' : ''}`} role={waitingExpired ? 'status' : undefined}><p>{waitingExpired ? 'This QR code has expired. Please generate a new one to continue.' : 'Show this QR code to the guard at the parcel room.'}</p></div>
      <section className="collection-details-panel">
        <div className="collection-parcel-list resident-selected-parcel-list" aria-label={`${selectedParcels.length} ${selectedParcels.length === 1 ? 'parcel' : 'parcels'} selected`}>
          {[...roomGroups].map(([room, parcels]) => <div className="collection-room-group" key={room}>
            <div className="collection-parcel-list-heading"><strong>{room} · {parcels.length} {parcels.length === 1 ? 'parcel' : 'parcels'}</strong></div>
          {parcels.map((parcel) => {
            const details = parcelDetails[parcel.parcel_id];
            return <article key={parcel.parcel_id}>
              <CollectionParcelThumbnail key={details?.photoPath || "no-photo"} photoPath={details?.photoPath} />
              <strong className="collection-selected-tracking">{parcel.tracking_number}</strong>
              <div className="collection-selected-info"><span>{parcel.courier_name || "Courier"}</span>
                <span>Arrived: {formatParcelTableDateTime(details?.registeredAt || parcel.created_at)}</span>
              </div>
              <em className={parcel.is_overdue ? "overdue" : "pending"}>{parcel.is_overdue ? "Overdue" : "Awaiting Collection"}</em>
            </article>;
          })}</div>)}
        </div>
        {roomError && <p className="collection-room-error" role="alert">{roomError}</p>}
      </section>
      </div>
      <section className="collection-qr-panel">
        {waitingExpired ? <div className="collection-expired-visual collection-expired-overlay">
          {qrImage && <img src={qrImage} alt="" aria-hidden="true" />}
          <div><span className="collection-expired-icon" aria-hidden="true"><TimerOff size={44} strokeWidth={1.8} /></span><h2>QR Code Expired</h2></div>
        </div>
          : secondsLeft === 0 ? <div className="collection-qr-loading" aria-label="Checking collection status" />
            : qrImage ? <img className="collection-qr-image" src={qrImage} alt="Secure parcel collection QR code" />
              : <div className="collection-qr-loading"><Spinner /><span>Preparing secure QR code...</span></div>}
        <div className={`collection-countdown ${waitingExpired ? "expired" : ""}`}><span>{waitingExpired ? "QR EXPIRED" : "QR EXPIRES IN"}</span><strong>{formatCountdown(secondsLeft)}</strong></div>
        {import.meta.env.DEV && !waitingExpired && secondsLeft > 0 && collection?.token && <div className="collection-test-code">
          <label htmlFor="resident-test-qr-code">QR code (local testing)</label>
          <input id="resident-test-qr-code" value={collection.token} readOnly onFocus={event => event.target.select()} />
        </div>}
        {waitingExpired && <button className="parcel-resident-report collection-regenerate-button collection-regenerate-desktop" type="button" onClick={handleRegenerate} disabled={isRegenerating}><RefreshCw size={16} /> {isRegenerating ? "Generating..." : "Generate new QR"}</button>}
      </section></div>
      {waitingExpired && <footer className="collection-page-actions collection-regenerate-mobile"><button className="parcel-resident-report collection-regenerate-button" type="button" onClick={handleRegenerate} disabled={isRegenerating}><RefreshCw size={16} /> {isRegenerating ? "Generating..." : "Generate new QR"}</button></footer>}
    </>}
    </div>
    {cancelOpen && <CollectionConfirmationDialog busy={busy} onClose={() => setCancelOpen(false)} onConfirm={handleCancel} />}
  </section></CollectionShell>;
}
