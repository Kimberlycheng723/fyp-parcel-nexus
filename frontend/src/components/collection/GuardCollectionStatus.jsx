import { formatParcelTableDateTime } from '../../utils/parcelTableDateTime.js';
import { Barcode, Camera, Check, Clock3 } from "lucide-react";
import { useEffect, useState } from "react";
import { ACTIVE_VERIFICATION, formatCountdown, remainingSeconds } from "../../utils/collectionVerification.js";
import { guardVerificationPresentation } from "../../utils/guardCollectionVerification.js";
import { CollectionEvidenceDetails } from "./CollectionEvidenceDetails.jsx";
import { CollectionProgressBar } from "./CollectionProgressBar.jsx";

function malaysiaDate(value) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) return "Not recorded";
  return formatParcelTableDateTime(date);
}

export function GuardCollectionStatus({ session, children }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (session.status !== ACTIVE_VERIFICATION) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [session.status, session.expires_at]);
  const view = guardVerificationPresentation(session, now);
  const completed = session.status === "COMPLETED", active = session.status === ACTIVE_VERIFICATION;
  const closed = view.tone === "closed";
  const endedAt = completed ? session.completed_at || session.confirmed_at
    : session.status === "CANCELLED" ? session.cancelled_at : session.expires_at;

  return <section className={`guard-collection-status ${view.tone}`} aria-label="Collection verification status">
    <header className="guard-session-status-heading"><h2>{view.title}</h2><p>{view.description}</p></header>
    <div className="guard-session-overview">
      <p className={active && remainingSeconds(session.expires_at, now) === 0 ? 'sr-only' : 'guard-session-label'} role="status" aria-live="polite" aria-atomic="true"><span>{view.label}</span>
        <span className="sr-only">. {view.title}.{!closed && ` ${view.verified} of ${view.total} parcels verified.`}</span></p>
      {active ? <span className="guard-session-clock"><Clock3 size={17} aria-hidden="true" /> Verification expires in: <strong>{formatCountdown(remainingSeconds(session.expires_at, now))}</strong></span>
        : <span className="guard-session-ended-at">{completed ? 'Completed ' : ''}<time dateTime={endedAt || undefined}>{malaysiaDate(endedAt)}</time></span>}
    </div>
    {children}
    {!closed && <div className="guard-session-progress"><strong>{view.verified} of {view.total} parcels verified</strong>
      <CollectionProgressBar label="Resident parcel verification progress" total={view.total} value={view.verified} /></div>}
    <div className="collection-resident-verification-list guard-session-parcels">{session.parcels.map((parcel) => {
      const matched = parcel.barcode_status === "MATCHED";
      const barcodeLabel = matched ? "Barcode verified" : parcel.barcode_status === "MISMATCHED" ? "Barcode mismatch" : parcel.barcode_status === "UNREADABLE" ? "Barcode unreadable" : "Barcode needed";
      return <article className="collection-resident-verification-row" key={parcel.parcel_id}>
        <header><strong>{parcel.registered_tracking_number}</strong></header>
        <CollectionEvidenceDetails parcel={parcel}>
          <p className="collection-evidence-needed guard-session-parcel-checks">
            {completed ? <span className="complete"><Check size={16} aria-hidden="true" />Collected</span> : <>
              <span className={matched ? "complete" : ""}>{matched ? <Check size={16} aria-hidden="true" /> : <Barcode size={16} aria-hidden="true" />}{barcodeLabel}</span>
              <span className={parcel.photo_present ? "complete" : ""}>{parcel.photo_present ? <Check size={16} aria-hidden="true" /> : <Camera size={16} aria-hidden="true" />}{parcel.photo_present ? "Photo uploaded" : "Photo needed"}</span>
            </>}
          </p>
        </CollectionEvidenceDetails>
      </article>;
    })}</div>
  </section>;
}
