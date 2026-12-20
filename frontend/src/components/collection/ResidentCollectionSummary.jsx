import { ArrowLeft, Check, Timer } from "lucide-react";
import { MissingPhoto } from '../common/MissingPhoto.jsx';
import { useEffect, useState } from "react";
import { getParcelRegistrationPhoto } from "../../services/api.js";
import { formatCountdown } from "../../utils/collectionVerification.js";
import { formatParcelTableDateTime } from "../../utils/parcelTableDateTime.js";
import { CollectionProgressBar } from "./CollectionProgressBar.jsx";

function CollectionParcelThumbnail({ photoPath, samplePhoto }) {
  const [src, setSrc] = useState("");

  useEffect(() => {
    if (samplePhoto || !photoPath) return;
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
  }, [photoPath, samplePhoto]);

  return <span className="collection-parcel-icon collection-parcel-thumbnail">
    {samplePhoto ? <img src={samplePhoto} alt="" /> : src ? <img src={src} alt="Parcel registration photo" onError={() => setSrc("")} /> : <MissingPhoto />}
  </span>;
}

export function ResidentCollectionHeader({ onBack }) {
  return <header className="collection-page-header">
    <button type="button" onClick={onBack} aria-label="Back to My Parcels"><ArrowLeft size={19} /></button>
    <div><h1>Parcel Collection</h1></div>
  </header>;
}

export function ResidentCollectionCountdown({ secondsLeft, expired = false }) {
  return <div className={`collection-countdown${expired ? " expired" : ""}`}>
    <span>{expired ? "QR EXPIRED" : "QR EXPIRES IN"}</span>
    <strong>{formatCountdown(secondsLeft)}</strong>
  </div>;
}

export function ResidentCollectionReadiness({ total, verifiedCount, canConfirm, secondsLeft }) {
  const parcels = total === 1 ? "parcel" : "parcels";
  return <div className={`collection-ready-summary${canConfirm ? " all-ready" : ""}`}>
    <div className="collection-ready-heading">
      <strong>{canConfirm ? `All ${total} ${parcels} ready` : `${verifiedCount} of ${total} ${parcels} ready`}</strong>
      <span className={`collection-ready-expiry${secondsLeft <= 180 ? " is-urgent" : ""}`}>
        <Timer size={16} aria-hidden="true" />Expires in {formatCountdown(secondsLeft)}
      </span>
    </div>
    <CollectionProgressBar total={total} value={verifiedCount} label="Parcel readiness progress" />
  </div>;
}

export function ResidentCollectionActions({ onCancel, onConfirm, cancelDisabled, confirmDisabled, confirming }) {
  return <footer className="collection-resident-confirm-actions">
    <button type="button" className="collection-cancel-link" disabled={cancelDisabled} onClick={onCancel}>Cancel Collection</button>
    <button type="button" className="collection-confirm-action" disabled={confirmDisabled} onClick={onConfirm}>
      <Check size={17} />{"Confirm Collection"}
    </button>
  </footer>;
}

export function ResidentCollectionParcels({ roomGroups, parcelCount, parcelDetails = {}, samplePhoto }) {
  return (
    <div className="collection-parcel-list resident-selected-parcel-list" aria-label={`${parcelCount} ${parcelCount === 1 ? 'parcel' : 'parcels'} selected`}>
      {[...roomGroups].map(([room, parcels]) => <div className="collection-room-group" key={room}>
        <div className="collection-parcel-list-heading"><strong>{room} · {parcels.length} {parcels.length === 1 ? 'parcel' : 'parcels'}</strong></div>
      {parcels.map((parcel) => {
        const details = parcelDetails[parcel.parcel_id];
        return <article key={parcel.parcel_id}>
          <CollectionParcelThumbnail key={details?.photoPath || "no-photo"} photoPath={details?.photoPath} samplePhoto={samplePhoto} />
          <strong className="collection-selected-tracking">{parcel.tracking_number}</strong>
          <div className="collection-selected-info"><span>{parcel.courier_name || "Courier"}</span>
            <span>Arrived: {formatParcelTableDateTime(details?.registeredAt || parcel.created_at)}</span>
          </div>
          <em className={parcel.is_overdue ? "overdue" : "pending"}>{parcel.is_overdue ? "Overdue" : "Awaiting collection"}</em>
        </article>;
      })}</div>)}
    </div>
  );
}
