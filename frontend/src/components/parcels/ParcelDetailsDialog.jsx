import { Barcode, Building2, Flag, Package, Pencil, Phone, Tag, Truck, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { parcelRoomLabel } from "../../utils/parcelRooms.js";
import { getParcelRegistrationPhoto } from "../../services/api.js";
import { useAuth } from '../../context/AuthContext.jsx';
import { navigate } from '../../utils/navigation.js';
import { ParcelCollectionPhoto, ParcelDetailStatusBadge, ParcelDetailRow as DetailRow, ParcelHistoryLog, ParcelRecordHeading, ParcelPhotoCard, useParcelHistory } from './ParcelDetailSections.jsx';

export function ParcelDetailsDialog({ parcel, onClose, onEdit, renderEditor, resident = false }) {
  const { user } = useAuth() || {};
  const staff = !resident && ['ADMIN', 'GUARD'].includes(user?.role);
  const inlineRecord = staff && Boolean(renderEditor);
  const history = useParcelHistory(parcel.parcel_id, staff);
  const dialogRef = useRef(null);
  const [editing, setEditing] = useState(false);
  const [working, setWorking] = useState(false);
  const [photoLoadFailed, setPhotoLoadFailed] = useState(false);
  const [resolvedPhotoUrl, setResolvedPhotoUrl] = useState("");
  const photoPath = String(parcel.parcel_photo_url || "").trim();
  const registeredAt = parcel.registered_at || parcel.created_at;

  useEffect(() => {
    const previousFocus = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current.showModal();
    return () => {
      document.body.style.overflow = overflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    if (inlineRecord) return;
    let mounted = true;
    let objectUrl = "";
    const controller = new AbortController();
    setResolvedPhotoUrl("");
    setPhotoLoadFailed(false);
    if (photoPath) {
      getParcelRegistrationPhoto(photoPath, { signal: controller.signal }).then(({ blob }) => {
        objectUrl = URL.createObjectURL(blob);
        if (mounted) setResolvedPhotoUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      }).catch(() => { if (mounted) setPhotoLoadFailed(true); });
    }
    return () => { mounted = false; controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [photoPath, inlineRecord]);

  function finishEditing(refresh = false) {
    setEditing(false);
    if (refresh) history.refreshLatest();
    requestAnimationFrame(() => dialogRef.current?.querySelector('button[aria-label="Edit"]')?.focus({ preventScroll: true }));
  }

  const photos = <div className="parcel-record-photos">
    <ParcelPhotoCard title="Registration Photo" captionLabel={resident ? 'Registered on' : undefined} date={registeredAt} src={resolvedPhotoUrl} hideEmptyStatus
      error={photoLoadFailed} loading={Boolean(photoPath && !resolvedPhotoUrl && !photoLoadFailed)} onError={() => setPhotoLoadFailed(true)} />
    <ParcelCollectionPhoto parcel={parcel} history={history} resident={resident} />
  </div>;

  return createPortal(
    <dialog ref={dialogRef} className={`parcel-management-modal parcel-details-modal parcel-details-dialog parcel-side-panel parcel-record-panel workspace-theme-surface${resident ? ' is-resident' : ''}`}
      aria-label={editing ? 'Edit parcel' : 'Parcel details'} onCancel={event => { if (working) event.preventDefault(); else onClose(); }}
      onClick={event => { if (resident && event.target === event.currentTarget) onClose(); }}>
      {inlineRecord ? renderEditor({ editing, history, onEdit: () => setEditing(true), onCancel: () => finishEditing(), onDone: () => finishEditing(true), onBusyChange: setWorking }) :
        <div className="parcel-record-edit-form parcel-record-panel">
          <header>
            <ParcelRecordHeading parcel={parcel} issues={history.data?.related_issues} resident={resident} />
            <div className="parcel-record-header-actions">
              <button type="button" onClick={onClose} aria-label="Close parcel details"><X size={19} aria-hidden="true" /></button>
            </div>
          </header>
          <div className="parcel-edit-body">
            <div className="parcel-record-main">
              {resident && photos}
              <div className="parcel-record-fields">
                {!resident && <div className="parcel-record-section-header">
                  <h3 className="parcel-record-section-title">Parcel Details</h3>
                  {staff && onEdit && <button className="parcel-record-section-edit" type="button" aria-label="Edit" onClick={() => onEdit(parcel)}><Pencil size={15} aria-hidden="true" /><span>Edit</span></button>}
                </div>}
                {!resident && <DetailRow icon={Barcode} label="Tracking number" value={parcel.tracking_number} />}
                <DetailRow icon={Building2} label="Unit number" value={parcel.unit?.full_unit_code || parcel.unit_full_code || 'Not recorded'} />
                <DetailRow icon={Truck} label="Courier" value={parcel.courier?.courier_name || parcel.courier_name || 'Not recorded'} />
                {staff && <DetailRow icon={Phone} label="Delivery person contact" value={parcel.delivery_person_contact || 'Not recorded'} />}
                <DetailRow icon={Package} label="Parcel room" value={parcelRoomLabel(parcel)} />
                <DetailRow icon={Tag} label="Status" value={<ParcelDetailStatusBadge parcel={parcel} resident={resident} />} />
                {!resident && photos}
              </div>
            </div>
            {staff && <ParcelHistoryLog history={history} />}
          </div>
          {resident && user?.role === 'RESIDENT' && <footer className="parcel-resident-footer">
            <button type="button" className="parcel-resident-report" onClick={() => {
                onClose();
                navigate('/issues/new', { issueReport: { userId: user.user_id, parcel: {
                  parcel_id: parcel.parcel_id, tracking_number: parcel.tracking_number, created_at: registeredAt,
                  courier_name: parcel.courier?.courier_name || parcel.courier_name,
                  parcel_room_name: parcelRoomLabel(parcel), status: parcel.status
                } } });
            }}><Flag size={16} aria-hidden="true" />Report an issue for this parcel</button>
          </footer>}
        </div>}
    </dialog>,
    document.body
  );
}
