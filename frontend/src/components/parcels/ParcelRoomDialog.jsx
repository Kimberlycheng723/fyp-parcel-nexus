import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createParcelRoom, getParcelRoomDeactivationImpact, updateParcelRoom } from "../../services/api.js";
import { validateRoomForm } from "../../utils/parcelRooms.js";
import { blockUnsavedDismissal } from '../../utils/unsavedChanges.js';
import { useMobileModalViewport } from '../../hooks/useMobileModalViewport.js';
import { ParcelFilterDropdown } from '../common/ParcelFilterDropdown.jsx';
import { SettingsConfirmDialog } from '../settings/SettingsConfirmDialog.jsx';

const statusOptions = [{ value: 'in-use', label: 'In use' }, { value: 'out-of-use', label: 'Out of use' }];

export function ParcelRoomDialog({ mode, room, onClose, onSaved, onForbidden }) {
  const dialogRef = useRef(null);
  useMobileModalViewport(dialogRef);
  const submitting = useRef(false);
  const [name, setName] = useState(room?.name || "");
  const [inUse, setInUse] = useState(room?.is_active ?? true);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const isCreate = mode === "create";
  const title = isCreate ? "Add Parcel Room" : "Edit Parcel Room";
  const dirty = name !== (room?.name || '') || inUse !== (room?.is_active ?? true);
  const { errors: validationErrors, input } = validateRoomForm({ name, description: "" });
  const canSubmit = !isSaving && !validationErrors.name && !errors.name
    && (isCreate || input.name !== room.name || inUse !== room.is_active);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
      else document.querySelector(".parcel-rooms-heading button")?.focus();
    };
  }, []);

  useEffect(() => {
    if (errors.name) dialogRef.current.querySelector('#parcel-room-name')?.focus();
  }, [errors.name]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting.current || confirmation || !canSubmit) return;
    setError("");
    const changes = {};
    if (isCreate || input.name !== room.name) changes.name = input.name;
    if (isCreate || inUse !== room.is_active) changes.is_active = inUse;
    if (isCreate || !room.is_active || changes.is_active !== false) return persist(changes);
    submitting.current = true;
    setIsSaving(true);
    try {
      const impact = await getParcelRoomDeactivationImpact(room.id);
      setConfirmation({ changes, ...impact });
    } catch (requestError) {
      if (requestError.status === 403) onForbidden(requestError.message);
      else setError(requestError.message);
    } finally {
      submitting.current = false;
      setIsSaving(false);
    }
  }

  async function persist(changes) {
    if (submitting.current) return;
    submitting.current = true;
    setIsSaving(true);
    try {
      const result = isCreate ? await createParcelRoom(changes) : await updateParcelRoom(room.id, changes);
      onSaved(result.parcel_room);
    } catch (requestError) {
      setConfirmation(null);
      if (requestError.status === 403) { onForbidden(requestError.message); return; }
      if (requestError.code === 'PARCEL_ROOM_ALREADY_EXISTS') {
        setErrors({ name: requestError.message });
      } else setError(requestError.message);
    } finally {
      submitting.current = false;
      setIsSaving(false);
    }
  }

  const waiting = confirmation?.parcels_still_waiting;
  return (<>
    <dialog ref={dialogRef} data-unsaved-changes={dirty} data-unsaved-busy={isSaving} className="account-modal parcel-room-dialog" aria-labelledby="parcel-room-dialog-title"
      onCancel={(event) => { event.preventDefault(); if (!submitting.current) onClose(); }}>
      <form onSubmit={handleSubmit} noValidate>
        <header className="account-modal-heading">
          <div><h2 id="parcel-room-dialog-title">{title}</h2></div>
          <button className="icon-only-button" type="button" title="Close" aria-label="Close parcel room dialog" onClick={() => { if (!blockUnsavedDismissal(dialogRef.current)) onClose(); }} disabled={isSaving}><X size={18} /></button>
        </header>
        <div className="mobile-form-fields">
          <div className="account-modal-grid">
            <label className="account-modal-field wide" htmlFor="parcel-room-name">
              <span>Room Name <em>*</em></span>
              <input id="parcel-room-name" value={name} autoFocus required disabled={isSaving} placeholder="e.g. Lobby Parcel Room"
                aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "parcel-room-name-error" : undefined}
                onChange={(event) => { setName(event.target.value); setErrors((current) => ({ ...current, name: "" })); }} />
              {errors.name && <p className="parcel-room-field-error" id="parcel-room-name-error" role="alert">{errors.name}</p>}
            </label>
            <div className="account-modal-field wide parcel-room-status-field">
              <span>Status</span>
              <ParcelFilterDropdown id="parcel-room-status" label="" ariaLabel="Status"
                describedBy={inUse ? undefined : 'parcel-room-status-help'} disabled={isSaving}
                value={inUse ? 'in-use' : 'out-of-use'} options={statusOptions}
                onChange={value => setInUse(value === 'in-use')} />
            </div>
            {!inUse && <p className="parcel-room-status-help" id="parcel-room-status-help">Rooms that are out of use cannot be selected for new parcel registrations. Existing parcel assignments will be preserved.</p>}
          </div>
        {error && <p className="parcel-room-request-error" role="alert">{error}</p>}
        </div>
        <footer className="account-modal-footer">
          <div className="modal-footer-actions">
            <button className="dispute-secondary-button" type="button" onClick={onClose} disabled={isSaving}>Cancel</button>
            <button data-unsaved-save className="dispute-primary-button" type="submit" aria-busy={isSaving} disabled={!canSubmit}>
              {isCreate ? "Save" : "Save Changes"}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
    {confirmation && <SettingsConfirmDialog
      title={confirmation.can_deactivate ? `Set ${confirmation.changes.name ?? room.name} to Out of use?` : 'This room must stay in use'}
      confirmLabel="Set Out of Use" danger busy={isSaving} onCancel={() => setConfirmation(null)}
      onConfirm={confirmation.can_deactivate ? () => persist(confirmation.changes) : undefined}>
      {confirmation.can_deactivate
        ? `${waiting === 0 ? 'No parcels are' : waiting === 1 ? '1 parcel is' : `${waiting} parcels are`} still waiting here.`
        : 'At least one parcel room must remain in use. Set another room to In use first.'}
    </SettingsConfirmDialog>}
  </>);
}
