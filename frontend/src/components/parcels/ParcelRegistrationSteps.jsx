import { ArrowLeft, Camera, Check, ChevronDown, Edit2, ImagePlus, LogOut, Package, Plus, Search, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PhotoUploadArtwork } from '../common/PhotoUploadArtwork.jsx';
import { ISSUE_PHOTO_ACCEPT } from '../../utils/issuePhotoFormats.js';
import { RegistrationRoomPicker } from './RegistrationRoomPicker.jsx';
import { ProfilePhoneField } from '../common/ProfilePhoneField.jsx';
import { AuthFieldError } from '../common/AuthFieldError.jsx';
import { ParcelEmptyArt } from './ParcelEmptyArt.jsx';
import { courierBadgeStyle } from '../../utils/courierBadges.js';
import { getParcelRegistrationPhoto } from '../../services/api.js';

function useRegistrationPhoto(localUrl, path) {
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    setLoaded(null);
    if (localUrl || !path) return;
    const controller = new AbortController();
    let url;
    getParcelRegistrationPhoto(path, { signal: controller.signal }).then(({ blob }) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setLoaded({ path, url });
    }).catch(() => {
      if (!controller.signal.aborted) setLoaded({ path, url: '', failed: true });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [localUrl, path]);
  return { src: localUrl || (loaded?.path === path ? loaded?.url : '') || '', failed: !localUrl && loaded?.path === path && loaded?.failed };
}

function RegistrationParcelThumbnail({ parcel }) {
  const { src } = useRegistrationPhoto(parcel.photoPreviewUrl, parcel.parcel_photo_url);
  return src ? <img src={src} alt="" /> : <span className="no-photo-thumb"><Package size={18} /></span>;
}

const steps = ['Parcel room', 'Courier info', 'Parcel details'];

function RegistrationPhotoDropzone({ busy, onDrop, onBrowse, onCamera }) {
  const [dragging, setDragging] = useState(false);
  return <div className={`trace-photo-dropzone registration-photo-dropzone${dragging && !busy ? ' is-dragging' : ''}`}
    onDragOver={event => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
      if (!busy) setDragging(true);
    }}
    onDragLeave={event => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
    }}
    onDrop={event => {
      event.preventDefault();
      setDragging(false);
      if (!busy && event.dataTransfer.files[0]) onDrop(event.dataTransfer.files[0]);
    }}>
    <PhotoUploadArtwork />
    <div className="trace-upload-copy">
      <p><span className="trace-upload-drop-prompt">Drop your parcel photo here, or </span>
        <button className="trace-photo-browse" type="button" disabled={busy} onClick={onBrowse}>
          <span className="trace-upload-drop-prompt">browse</span><span className="trace-upload-touch-prompt">Upload a parcel photo</span>
        </button></p>
      <p>JPEG, PNG or WebP up to 5 MB</p>
    </div>
    <div className="trace-upload-divider" aria-hidden="true">or</div>
    <button type="button" className="secondary-button trace-photo-camera" disabled={busy} onClick={onCamera}>
      <Camera size={20} aria-hidden="true" />Take Photo
    </button>
  </div>;
}

const registrationCourierCode = courier => (courier?.courier_code || courier?.short_name || courier?.courier_name?.slice(0, 3) || 'COU').toUpperCase();

function unitStatusLabel(status) {
  return {
    ACTIVE: "Active",
    PENDING_ACTIVATION: "Pending activation",
    DEACTIVATED: "Deactivated"
  }[status] || "No resident account";
}

const unitStatusTone = { ACTIVE: 'active', PENDING_ACTIVATION: 'pending' };

export function ParcelRegistrationHeader({ step, onBack, onExit, onStep, disabled, exitDisabled }) {
  return <>
    <header className="parcel-session-header registration-header" aria-label="Registration header">
      <button type="button" className="parcel-back-button" aria-label={step === 1 ? 'Back, exit registration' : `Back to ${step === 2 ? 'parcel room' : 'courier information'}`}
        title="Back" disabled={disabled} onClick={onBack}><ArrowLeft size={20} aria-hidden="true" /></button>
      <h1>Register New Parcel</h1>
      <button className="registration-exit-button" type="button" aria-label="Exit Registration" disabled={exitDisabled} onClick={onExit}>
        <LogOut size={17} aria-hidden="true" /><span>Exit<span className="registration-exit-long-label"> Registration</span></span>
      </button>
    </header>
    <ol className="parcel-step-bar" aria-label="Registration progress">
      {steps.map((label, index) => <li key={label} className={`parcel-step-pill ${step === index + 1 ? 'active' : step > index + 1 ? 'complete' : ''}`}>
        <button type="button" aria-label={`Step ${index + 1}: ${label}`} aria-current={step === index + 1 ? 'step' : undefined} disabled={disabled}
          onClick={() => onStep?.(index + 1)}><strong>{step > index + 1 ? <Check size={14} aria-hidden="true" /> : index + 1}</strong><span>{label}</span></button>
      </li>)}
    </ol>
  </>;
}

export function ParcelRegistrationRoomStep({ rooms, value, onChange, onContinue, disabled, error, describedBy, headingRef, pickerRef, children }) {
  return <section className="parcel-room-stage">
    <div className={`parcel-room-setup${rooms.length > 5 ? ' is-list' : rooms.length === 2 ? ' is-pair' : ''}`}>
      <div className="parcel-stage-heading">
        <h2 ref={headingRef} tabIndex={-1}>Parcel Room</h2>
        <p>Choose where the parcels will be stored.</p>
      </div>
      <div className="parcel-field parcel-room-select-field">
        <RegistrationRoomPicker ref={pickerRef} rooms={rooms} value={value} disabled={disabled} error={error} describedBy={describedBy} onChange={onChange} />
        {children}
      </div>
      <div className="registration-step-actions"><button className="parcel-primary-button" type="button" disabled={disabled || !rooms.some(room => room.id === value)}
        onClick={onContinue}>Continue</button></div>
    </div>
  </section>;
}

export function ParcelRegistrationDetailsStep({
  animate = false, selectedRoom, selectedCourier, deliveryContact, headingRef, unitDropdownRef,
  unitSearch = '', unitResults = [], isUnitDropdownOpen, isSearchingUnits, unitError, onUnitFocus, onUnitSearch, onSelectUnit,
  trackingNumber = '', trackingError, onTrackingChange, dateTimeParts, parcelFormError, addDisabled, addParcelToSession,
  fileInputRef, handlePhotoChange, onPhotoDrop, photoPreviewUrl, photoPath, isUploadingPhoto, isCheckingParcel, openCamera, onClearPhoto,
  sessionParcels = [], canFinish, removeSessionParcel, onEditSummary, onFinish,
  hasParcelEntry, onClearEntry, parcelIssue, onCorrect,
  mobile = false, onReview, reviewDisabled
}) {
  const { src: preview, failed: photoUnavailable } = useRegistrationPhoto(photoPreviewUrl, photoPath);
  const busy = isCheckingParcel || isUploadingPhoto;
  return <section className={`parcel-details-stage${animate ? " animate-rise" : ""}`}>
    <div className="parcel-courier-summary">
      <div className="registration-summary-fields">
      <div className="summary-contact summary-room"><span>Parcel room</span><strong>{selectedRoom?.name || 'Unavailable'}</strong></div>
      <div className="summary-courier">
        <b style={courierBadgeStyle(selectedCourier)}>{registrationCourierCode(selectedCourier)}</b>
        <div>
          <span>Courier</span>
          <strong>{selectedCourier?.courier_name}</strong>
        </div>
      </div>
      <div className="summary-contact">
        <span>Contact</span>
        <strong>{deliveryContact}</strong>
      </div>
      </div>
      <div className="summary-actions">
        <button type="button" aria-label="Edit" title="Edit registration details" onClick={onEditSummary} disabled={isCheckingParcel}>
          <Edit2 size={15} aria-hidden="true" /><span className="registration-summary-edit-label">Edit</span>
        </button>
      </div>
    </div>

    <div className="parcel-details-grid">
      <article className="parcel-entry-card">
        <h2 ref={headingRef} tabIndex={-1}>Parcel {sessionParcels.length + 1}</h2>

        <label className="parcel-field unit-search-field" ref={unitDropdownRef}>
          <span>
            Unit number <em>*</em>
          </span>
          <div className="parcel-input-icon">
            <Search size={18} />
            <input
              id="registration-unit-number"
              value={unitSearch}
              disabled={isCheckingParcel}
              aria-invalid={Boolean(unitError)}
              aria-describedby={unitError ? 'registration-unit-error' : undefined}
              maxLength={120}
              onFocus={onUnitFocus}
              onChange={event => onUnitSearch?.(event.target.value)}
              placeholder="Search by unit number (e.g. GC1-01-01)"
            />
          </div>
          <AuthFieldError id="registration-unit-error" message={unitError} />
          {isUnitDropdownOpen && (unitSearch || unitResults.length > 0 || isSearchingUnits) && (
            <div className="parcel-filter-menu unit-results-panel">
              {isSearchingUnits ? (
                <span className="sr-only" role="status">Searching units...</span>
              ) : unitResults.length > 0 ? (
                unitResults.map((unit) => (
                  <button type="button" key={unit.unit_id} onClick={() => onSelectUnit?.(unit)} disabled={isCheckingParcel}>
                    <strong>{unit.full_unit_code}</strong>
                    <span className={`account-status-badge account-status-text-only ${unitStatusTone[unit.resident_status] || 'inactive'}`}>
                      {unitStatusLabel(unit.resident_status)}
                    </span>
                  </button>
                ))
              ) : (
                <span className="unit-search-status">
                  Unit not found. Please ask Admin to create the resident/unit account first.
                </span>
              )}
            </div>
          )}
        </label>

        <label className="parcel-field">
          <span>
            Tracking number / Barcode <em>*</em>
          </span>
          <input
            id="registration-tracking-number"
            className="parcel-text-input mono-cell"
            value={trackingNumber}
            disabled={isCheckingParcel}
            maxLength={120}
            aria-invalid={Boolean(trackingError)}
            aria-describedby={trackingError ? 'registration-tracking-error' : undefined}
            onChange={event => onTrackingChange?.(event.target.value)}
            placeholder="Scan or enter tracking number (e.g. SPX9248103742MY)"
          />
          <AuthFieldError id="registration-tracking-error" message={trackingError} />
        </label>

        <div className="parcel-field">
          <span>Parcel photo (optional)</span>
          <input
            ref={fileInputRef}
            className="hidden-file-input"
            type="file"
            accept={ISSUE_PHOTO_ACCEPT}
            disabled={busy}
            onChange={handlePhotoChange}
          />
          {preview || photoPath ? (
              <div className="photo-capture-box has-preview">
                {preview ? <img src={preview} alt="Parcel preview" /> : <span role="status">{photoUnavailable ? 'Photo preview unavailable' : 'Loading parcel photo...'}</span>}
                <div className="photo-preview-actions">
                  <button type="button" onClick={openCamera} disabled={busy}>
                    <Camera size={15} /> Retake
                  </button>
                  <button type="button" onClick={() => fileInputRef.current?.click()} disabled={busy}>
                    <ImagePlus size={15} /> Upload
                  </button>
                  <button type="button" onClick={onClearPhoto} disabled={busy}>
                    <Trash2 size={15} /> Remove
                  </button>
                </div>
              </div>
            ) : (
              <RegistrationPhotoDropzone busy={busy} onDrop={onPhotoDrop}
                onBrowse={() => fileInputRef.current?.click()} onCamera={openCamera} />
            )}
        </div>

        <div className="parcel-field">
          <span>Session started</span>
          <div className="date-time-row">
            <input value={dateTimeParts.date} readOnly />
            <input value={dateTimeParts.time} readOnly />
          </div>
        </div>

        {parcelFormError && <p className="parcel-form-error" role="alert">{parcelFormError}</p>}
        {hasParcelEntry && <button className="parcel-secondary-button" type="button" onClick={() => onClearEntry()} disabled={busy}>Clear Parcel Details</button>}

        {!mobile && <div className="parcel-add-row">
          <button className="parcel-secondary-button" type="button" onClick={addParcelToSession} disabled={addDisabled}>
            <Check size={16} /> {isCheckingParcel ? 'Checking...' : 'Add Parcel'}
          </button>
        </div>}
      </article>

      {!mobile && <RegistrationParcelList parcels={sessionParcels} onRemove={removeSessionParcel} canFinish={canFinish} onFinish={onFinish}
        parcelIssue={parcelIssue} onCorrect={onCorrect} correctDisabled={hasParcelEntry || busy} />}
    </div>
    {mobile && <footer className="registration-step-actions registration-mobile-footer">
      <button className="parcel-secondary-button" type="button" disabled={addDisabled} onClick={addParcelToSession}>
        <Check size={16} aria-hidden="true" />{isCheckingParcel ? 'Checking...' : 'Add Parcel'}
      </button>
      <button className="parcel-primary-button" type="button" disabled={reviewDisabled} onClick={onReview}>Review Parcels</button>
    </footer>}
  </section>;
}

export function RegistrationParcelList({ parcels, onRemove, canFinish, onFinish, onBack, headingRef, parcelIssue, onCorrect, correctDisabled }) {
  return <aside className="session-panel">
        <header>
          <h2 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{parcels.length} {parcels.length === 1 ? 'parcel' : 'parcels'} added</h2>
        </header>

        <div className="session-parcel-list">
          {parcels.length === 0 ? (
            <div className="session-empty-state illustrated-empty-state">
              <ParcelEmptyArt />
              <strong className="illustrated-empty-title">No parcels added yet</strong>
              <p className="illustrated-empty-description">Enter the parcel details to get started.</p>
            </div>
          ) : (
            parcels.map((parcel) => (
              <div className="session-parcel-item" key={parcel.localId}>
                <RegistrationParcelThumbnail parcel={parcel} />
                <div>
                  <strong>
                    {parcel.unit.full_unit_code}
                  </strong>
                  <span>{parcel.tracking_number}</span>
                  {parcelIssue?.localId === parcel.localId && <>
                    <AuthFieldError message={parcelIssue.message} />
                    <button type="button" className="parcel-secondary-button" disabled={correctDisabled} onClick={() => onCorrect(parcel)}>Edit Parcel</button>
                  </>}
                </div>
                <button type="button" onClick={() => onRemove(parcel.localId)} aria-label="Remove parcel">
                  <X size={16} />
                </button>
              </div>
            ))
          )}
        </div>

        <footer className={onBack ? 'registration-mobile-footer registration-review-footer' : undefined}>
          <p>Residents will be notified after you finish registration.</p>
          {onBack && <button className="plain-cancel-button" type="button" onClick={onBack}>
            <ArrowLeft size={16} aria-hidden="true" />Back
          </button>}
          <button
            className="finish-registration-button"
            type="button"
            disabled={!canFinish}
            onClick={onFinish}
          >
            <Check size={16} /> Finish Registration
          </button>
        </footer>
      </aside>;
}

export function ParcelRegistrationCourierStep({
  headingRef, courierDropdownRef, phoneDropdownRef, selectedCourier, couriers, courierErrors = {},
  isCourierDropdownOpen, isLoadingCouriers, deliveryCountry, deliveryPhoneNumber,
  onToggleCourier, onSelectCourier, onEditCourier, onAddCourier, onPhoneChange, onBack, onContinue, continueDisabled
}) {
  return <section className="courier-info-stage">
    <div className="parcel-stage-heading">
      <h2 ref={headingRef} tabIndex={-1}>Courier Information</h2>
      <p>Enter the courier company and contact number.</p>
    </div>

    <div className="courier-info-card">
      <div className="courier-select-field" ref={courierDropdownRef}>
        <div className="parcel-field">
          <label className="registration-field-label" id="registration-courier-label">
            Courier company <em>*</em>
          </label>
          <button
            className={`courier-select-button ${isCourierDropdownOpen ? "open" : ""}`}
            type="button"
            data-selected={selectedCourier ? "" : undefined}
            aria-labelledby="registration-courier-label" aria-invalid={Boolean(courierErrors.courier)}
            aria-describedby={courierErrors.courier ? 'registration-courier-error' : undefined}
            onClick={onToggleCourier}
          >
            {selectedCourier ? (
              <>
                <b style={courierBadgeStyle(selectedCourier)}>{registrationCourierCode(selectedCourier)}</b>
                {selectedCourier.courier_name}
              </>
            ) : (
              <small>{"Select Courier Company"}</small>
            )}
            <ChevronDown size={18} />
          </button>
          <AuthFieldError id="registration-courier-error" message={courierErrors.courier} />
        </div>

        {isCourierDropdownOpen && (
          <div className="courier-dropdown-panel">
            {couriers.length === 0 && !isLoadingCouriers ? (
              <div className="courier-empty-option">No courier companies yet.</div>
            ) : (
              couriers.map((courier) => (
                <div className="courier-dropdown-row" key={courier.courier_id} data-selected={selectedCourier?.courier_id === courier.courier_id ? "" : undefined}>
                  <button
                    className="courier-option-button"
                    type="button"
                    onClick={() => onSelectCourier?.(courier.courier_id)}
                  >
                    <b style={courierBadgeStyle(courier)}>{registrationCourierCode(courier)}</b>
                    <span>{courier.courier_name}</span>
                  </button>
                  <button
                    className="courier-edit-option"
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onEditCourier?.(courier);
                    }}
                    title={`Edit ${courier.courier_name}`}
                    aria-label={`Edit ${courier.courier_name}`}
                  >
                    <Edit2 size={15} />
                  </button>
                </div>
              ))
            )}
            <button className="courier-add-option issue-parcel-more" type="button" onClick={onAddCourier}>
              <Plus size={14} aria-hidden="true" /> Add Company (Ask Guard for Help)
            </button>
          </div>
        )}
      </div>

      <div className="parcel-field">
        <label className="registration-field-label" htmlFor="registration-delivery-contact">
          Delivery person contact number <em>*</em>
        </label>
        <div className="registration-delivery-phone" ref={phoneDropdownRef}>
          <ProfilePhoneField inputId="registration-delivery-contact" showLabel={false} country={deliveryCountry} number={deliveryPhoneNumber}
            placeholder="12 345 6789" errorId="registration-contact-error" error={courierErrors.contact || ''}
            onChange={onPhoneChange} />
        </div>
      </div>
      <div className="registration-step-actions">
        <button className="plain-cancel-button" type="button" onClick={onBack}>
          <ArrowLeft className="registration-mobile-back-icon" size={16} aria-hidden="true" />Back
        </button>
        <button className="parcel-primary-button" type="button" onClick={onContinue} disabled={continueDisabled}>
          Continue
        </button>
      </div>
    </div>
  </section>;
}
