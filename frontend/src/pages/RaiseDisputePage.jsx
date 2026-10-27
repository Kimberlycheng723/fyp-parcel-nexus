import { AlertCircle, ArrowLeft, CalendarDays, Check, FileText, Info, MapPin, MessageSquareWarning, Truck, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { ProtectedLayout } from "../components/ProtectedLayout.jsx";
import { IssueTypeSelect } from "../components/IssueTypeSelect.jsx";
import { IssueCourierSelect } from "../components/IssueCourierSelect.jsx";
import { IssueSubmittedDialog } from "../components/IssueSubmittedDialog.jsx";
import { IssueParcelSearch } from "../components/IssueParcelSearch.jsx";
import { IssueReportPersonSelect } from "../components/IssueReportPersonSelect.jsx";
import { IssueDraftConfirmDialog } from "../components/IssueDraftConfirmDialog.jsx";
import { IssueDraftBanner } from "../components/IssueDraftBanner.jsx";
import { IssueParcelPhoto } from "../components/IssueParcelPhoto.jsx";
import { Spinner } from "../components/Spinner.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useIssueReportDraft } from "../hooks/useIssueReportDraft.js";
import { checkIssueTrackingNumber, createStaffIssue, createResidentDispute, getIssueCouriers } from "../services/api.js";
import { getAccessToken } from "../services/tokenStorage.js";
import { navigate } from "../utils/navigation.js";
import { formatMalaysiaDate } from "../utils/disputes.js";

const MAX_EVIDENCE_FILES = 3;
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_DESCRIPTION_LENGTH = 4000;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png"]);
const REPORT_DESCRIPTION_PLACEHOLDER = 'Please describe what happened and provide any details that may help us resolve your issue.';

function SelectedParcelDetails({ parcel }) {
  return <div className="issue-selected-parcel" role="group" aria-label="Selected parcel details">
    <IssueParcelPhoto key={parcel.parcel_id} parcel={parcel} />
    <dl className="issue-parcel-summary-details">
      <div><span className="issue-parcel-detail-icon"><Truck size={21} aria-hidden="true" /></span><dt>Courier</dt><dd>{parcel.courier_name || 'Not recorded'}</dd></div>
      <div><span className="issue-parcel-detail-icon"><CalendarDays size={21} aria-hidden="true" /></span><dt>Registration date</dt><dd>{formatMalaysiaDate(parcel.created_at, { year: 'numeric', month: 'short', day: 'numeric' })}</dd></div>
      <div><span className="issue-parcel-detail-icon"><MapPin size={21} aria-hidden="true" /></span><dt>Parcel room</dt><dd>{parcel.parcel_room_name || 'Not assigned'}</dd></div>
      <div><span className="issue-parcel-detail-icon"><FileText size={21} aria-hidden="true" /></span><dt>Current status</dt><dd>{parcel.status === 'COLLECTED' ? 'Collected' : 'Awaiting collection'}</dd></div>
    </dl>
  </div>;
}

function fileIdentity(file) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

export function RaiseDisputePage() {
  const { user, token } = useAuth();
  const onBehalf = ['ADMIN', 'GUARD'].includes(user?.role);
  const [reportingResident, setReportingResident] = useState(null);
  const inputRef = useRef(null);
  const formRef = useRef(null);
  const busyRef = useRef(false);
  const [trackingNumber, setTrackingNumber] = useState('');
  const [courierName, setCourierName] = useState('');
  const [courierId, setCourierId] = useState('');
  const [otherCourierName, setOtherCourierName] = useState('');
  const [couriers, setCouriers] = useState([]);
  const [courierStatus, setCourierStatus] = useState('idle');
  const [retryCouriers, setRetryCouriers] = useState(0);
  const [trackingMatch, setTrackingMatch] = useState({ status: 'idle', query: '', registered: false });
  const [retryTracking, setRetryTracking] = useState(0);
  const [deliveryDate, setDeliveryDate] = useState('');
  const [issueType, setIssueType] = useState("");
  const [parcel, setParcel] = useState(null);
  const [parcelSearch, setParcelSearch] = useState('');
  const [linkParcel, setLinkParcel] = useState(false);
  const [description, setDescription] = useState("");
  const [summary, setSummary] = useState('');
  const [evidence, setEvidence] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState("");
  const [submittedIssue, setSubmittedIssue] = useState(null);
  const success = Boolean(submittedIssue);
  const [draftConfirmation, setDraftConfirmation] = useState(null);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const draftValues = useMemo(() => ({ trackingNumber, courierName, courierId, otherCourierName, deliveryDate, issueType, parcel, parcelSearch, linkParcel, summary, description, evidence, ...(onBehalf ? { reportingResident } : {}) }),
    [trackingNumber, courierName, courierId, otherCourierName, deliveryDate, issueType, parcel, parcelSearch, linkParcel, summary, description, evidence, onBehalf, reportingResident]);
  const draft = useIssueReportDraft({ user, token, values: draftValues, onRestore(values) {
    setSubmitAttempted(false);
    setSubmittedIssue(null); setIsSubmitting(false); busyRef.current = false;
    setTrackingNumber(values.trackingNumber); setCourierName(values.courierName); setDeliveryDate(values.deliveryDate);
    setCourierId(values.courierId || ''); setSummary(values.summary || '');
    setOtherCourierName(values.otherCourierName || '');
    setIssueType(values.issueType); setParcel(values.parcel); setLinkParcel(values.linkParcel);
    setParcelSearch(values.parcelSearch);
    setDescription(values.description); setEvidence(values.evidence);
    if (onBehalf) setReportingResident(values.reportingResident || null);
  } });
  const previousDraftPhase = useRef(draft.phase);

  useEffect(() => {
    if (draft.phase === 'editing' && ['restoring', 'discarding'].includes(previousDraftPhase.current)) {
      formRef.current?.querySelector('[role="combobox"]')?.focus();
    }
    previousDraftPhase.current = draft.phase;
  }, [draft.phase]);

  useEffect(() => {
    const nextPreviews = evidence.map((file) => ({ file, url: URL.createObjectURL(file) }));
    setPreviews(nextPreviews);

    return () => nextPreviews.forEach((preview) => URL.revokeObjectURL(preview.url));
  }, [evidence]);

  useEffect(() => {
    if (issueType !== 'PARCEL_NOT_IN_SYSTEM' || draft.phase !== 'editing') return;
    const controller = new AbortController();
    let current = true;
    setCouriers([]); setCourierStatus('loading');
    getIssueCouriers({ accessToken: token, signal: controller.signal }).then(result => {
      if (current && getAccessToken() === token) { setCouriers(result.couriers); setCourierStatus('ready'); }
    }).catch(() => { if (current && getAccessToken() === token) setCourierStatus('error'); });
    return () => { current = false; controller.abort(); };
  }, [issueType, draft.phase, token, retryCouriers]);

  useEffect(() => {
    if (issueType !== 'PARCEL_NOT_IN_SYSTEM' || draft.phase !== 'editing') return;
    const query = trackingNumber.trim();
    if (!query) { setTrackingMatch({ status: 'idle', query, registered: false }); return; }
    const controller = new AbortController();
    let current = true;
    setTrackingMatch({ status: 'loading', query, registered: false });
    const timer = setTimeout(async () => {
      try {
        const result = await checkIssueTrackingNumber(query, { accessToken: token, signal: controller.signal });
        if (typeof result.registered !== 'boolean') throw new Error('Unable to check tracking number.');
        if (current && getAccessToken() === token) setTrackingMatch({ status: 'ready', query, registered: result.registered });
      } catch {
        if (current && getAccessToken() === token) setTrackingMatch({ status: 'error', query, registered: false });
      }
    }, 350);
    return () => { current = false; controller.abort(); clearTimeout(timer); };
  }, [issueType, trackingNumber, draft.phase, token, retryTracking]);

  const requiresParcel = ['MISSING_PARCEL', 'INCORRECT_COLLECTION_STATUS', 'INCORRECT_PARCEL_DETAILS'].includes(issueType);
  const useParcel = requiresParcel || (issueType === 'OTHER' && linkParcel);
  const isUnregistered = issueType === 'PARCEL_NOT_IN_SYSTEM';
  const isOther = issueType === 'OTHER';
  const descriptionLimit = isOther ? 1000 : MAX_DESCRIPTION_LENGTH;
  const courierChoices = useMemo(() => [...couriers, { courier_id: 'OTHER', courier_name: 'Other' }], [couriers]);
  const selectedCourier = courierChoices.find(row => courierId ? row.courier_id === courierId : row.courier_name === courierName);
  const isOtherCourier = selectedCourier?.courier_id === 'OTHER';
  const duplicateRegistered = isUnregistered && trackingMatch.query === trackingNumber.trim() && trackingMatch.registered;
  const fieldsDisabled = isSubmitting || duplicateRegistered;
  const trimmedDescription = description.trim();
  const fieldErrors = submitAttempted ? {
    issueType: issueType ? '' : 'Please select an issue type.',
    parcel: useParcel && !parcel ? 'Please select a parcel from the list.' : '',
    trackingNumber: isUnregistered && !trackingNumber.trim() ? 'Tracking number is required.' : '',
    courier: isUnregistered && !selectedCourier ? 'Please select a courier.' : '',
    otherCourierName: isUnregistered && isOtherCourier && !otherCourierName.trim() ? 'Courier name is required.' : '',
    deliveryDate: isUnregistered && !deliveryDate ? 'Delivery date is required.' : '',
    summary: isOther && !summary.trim() ? 'Short summary is required.' : '',
    description: !trimmedDescription ? 'Description is required.' : ''
  } : {};
  const isValid = Boolean(
    issueType
    && (!onBehalf || reportingResident)
    && (!useParcel || parcel)
    && (!isUnregistered || (trackingNumber.trim() && selectedCourier && deliveryDate && trackingMatch.status === 'ready' && trackingMatch.query === trackingNumber.trim() && !duplicateRegistered))
    && (!isUnregistered || !isOtherCourier || (otherCourierName.trim() && otherCourierName.trim().length <= 120))
    && (!isOther || (summary.trim() && summary.trim().length <= 60))
    && trimmedDescription.length > 0
    && trimmedDescription.length <= descriptionLimit
  );

  function changeIssueType(type) {
    if (type === issueType) return;
    setIssueType(type);
    setParcel(null);
    setParcelSearch('');
    setLinkParcel(type === 'OTHER');
    setError('');
    setSubmitAttempted(false);
  }

  function requestIssueTypeChange() {
    const trigger = formRef.current?.querySelector('.issue-type-select [role="combobox"]');
    trigger?.focus(); trigger?.click(); trigger?.scrollIntoView({block: 'center'});
  }

  function changeReportingPerson(person) {
    if (person?.user_id !== reportingResident?.user_id) {
      setParcel(null); setParcelSearch(''); setError(''); setSubmitAttempted(false);
    }
    setReportingResident(person);
  }

  function addFiles(fileList) {
    if (busyRef.current || fieldsDisabled) return;
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    setError("");
    const existingIds = new Set(evidence.map(fileIdentity));
    const accepted = [];

    for (const file of incoming) {
      const extension = file.name.split(".").pop()?.toLowerCase();
      const hasAllowedExtension = file.type === "image/jpeg"
        ? ["jpg", "jpeg"].includes(extension)
        : extension === "png";

      if (!ALLOWED_TYPES.has(file.type) || !hasAllowedExtension) {
        setError("Evidence must be a JPG, JPEG, or PNG image.");
        continue;
      }
      if (file.size > MAX_FILE_SIZE) {
        setError(`${file.name} is larger than 5 MB.`);
        continue;
      }
      if (!existingIds.has(fileIdentity(file))) {
        accepted.push(file);
        existingIds.add(fileIdentity(file));
      }
    }

    if (evidence.length + accepted.length > MAX_EVIDENCE_FILES) {
      setError("You can upload a maximum of 3 evidence images.");
      return;
    }

    setEvidence((current) => [...current, ...accepted]);
  }

  function handleDrop(event) {
    event.preventDefault();
    setIsDragging(false);
    addFiles(event.dataTransfer.files);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitAttempted(true);
    if (!isValid || busyRef.current) return;

    busyRef.current = true;
    setIsSubmitting(true);
    setError("");
    setSubmittedIssue(null);

    try {
      if (getAccessToken() !== token) throw new Error('Your signed-in account changed. Reopen this page to continue.');
      const draftVersion = await draft.prepareSubmission();
      const data = await (onBehalf ? createStaffIssue : createResidentDispute)({
        ...(onBehalf ? { residentUserId: reportingResident.user_id } : {}),
        draftVersion,
        parcelId: useParcel ? parcel.parcel_id : undefined,
        trackingNumber: isUnregistered ? trackingNumber.trim() : '', courierId: isUnregistered ? selectedCourier.courier_id : '', deliveryDate: isUnregistered ? deliveryDate : '',
        courierName: isUnregistered && isOtherCourier ? otherCourierName.trim() : '',
        summary: isOther ? summary.trim() : '',
        issueType,
        description: trimmedDescription,
        evidence
      }, { accessToken: token });
      draft.submissionFinished(true);
      setSubmittedIssue(data.dispute);
    } catch (requestError) {
      draft.submissionFinished(false, requestError);
      if (requestError.code === 'PARCEL_ALREADY_REGISTERED') {
        setTrackingMatch({status:'ready',query:trackingNumber.trim(),registered:true}); setError('');
      } else setError(requestError.message || "Unable to submit the issue.");
      setIsSubmitting(false);
      busyRef.current = false;
    }
  }

  return (
    <ProtectedLayout pageHeading={false}>
      <section className="raise-dispute-page animate-rise">
        <header className="workspace-page-heading issue-report-page-heading">
          <button type="button" className="issue-report-back-button" aria-label="Back to issues" title="Back to issues" disabled={isSubmitting || Boolean(success)} onClick={() => navigate('/issues')}>
            <ArrowLeft size={21} aria-hidden="true" />
          </button>
          <h1>Report an issue</h1>
          <div className="issue-draft-heading">
            {draft.phase === 'editing' && draft.status === 'saved' && !success && <span className="issue-draft-status" role="status" title={draft.savedAt ? `Last saved ${formatMalaysiaDate(draft.savedAt, { hour: '2-digit', minute: '2-digit' })}` : undefined}><Check size={14} aria-hidden="true" />Draft saved</span>}
            {draft.phase === 'editing' && draft.status === 'saving' && <span className="issue-draft-status" role="status">Saving draft...</span>}
          </div>
        </header>
        <form ref={formRef} className="raise-dispute-form" onSubmit={handleSubmit}>

          {error && <div className="dispute-message error" role="alert"><AlertCircle size={18} /> {error}</div>}
          {draft.error && <div className="dispute-message error issue-draft-error" role="alert"><AlertCircle size={18} aria-hidden="true" /><span>{draft.error}</span>{(draft.phase === 'load-error' || draft.status === 'error' || draft.status === 'conflict' || draft.phase === 'prompt' || draft.phase === 'account-changed') && <button type="button" onClick={() => draft.status === 'conflict' && draft.phase !== 'account-changed' ? setDraftConfirmation('reload') : draft.retry()}>{draft.phase === 'account-changed' ? 'Reopen page' : draft.status === 'conflict' || draft.phase === 'prompt' ? 'Reload draft' : 'Retry draft save'}</button>}</div>}
          {(draft.phase === 'loading' || draft.phase === 'restoring') && <div className="issue-draft-loading" role="status"><Spinner label={draft.phase === 'loading' ? 'Checking for a saved draft...' : 'Restoring your draft and photos...'} /></div>}
          {(draft.phase === 'prompt' || draft.phase === 'discarding') && <IssueDraftBanner savedAt={draft.savedDraft?.saved_at}
            busy={draft.phase === 'discarding'} onStartNew={() => setDraftConfirmation('discard')} onContinue={draft.continueDraft} />}
          {draft.phase === 'editing' && <>
          {onBehalf && <IssueReportPersonSelect value={reportingResident} onChange={changeReportingPerson} disabled={isSubmitting} />}
          <IssueTypeSelect value={issueType} onChange={changeIssueType} disabled={isSubmitting} error={fieldErrors.issueType} />

          {issueType && <>
          {isOther && <fieldset className="issue-parcel-related">
            <legend>Is this issue related to a specific parcel? <b>*</b></legend>
            <div className="issue-parcel-related-options">{[true, false].map(related => <label key={String(related)}><input className="issue-related-input" type="radio" name="parcel-related" value={String(related)} checked={linkParcel === related} disabled={isSubmitting}
              onChange={() => { setLinkParcel(related); setParcel(null); setParcelSearch(''); }} /><span>{related ? 'Yes' : 'No'}</span></label>)}</div>
          </fieldset>}
          {useParcel ? <>
            {(!onBehalf || reportingResident) && <IssueParcelSearch key={`${issueType}:${reportingResident?.user_id || ''}`} residentUserId={onBehalf ? reportingResident.user_id : undefined} value={parcel} onChange={setParcel} searchText={parcelSearch} onSearchChange={setParcelSearch} disabled={isSubmitting} error={fieldErrors.parcel} onNotFound={tracking => { setTrackingNumber(tracking.trim()); changeIssueType('PARCEL_NOT_IN_SYSTEM'); }} />}
            {parcel && <SelectedParcelDetails parcel={parcel} />}
          </> : isUnregistered && <>
            <label className="dispute-form-field"><span>Tracking number <b>*</b></span><input value={trackingNumber} placeholder="Enter your tracking number" maxLength={120} required disabled={isSubmitting} aria-invalid={Boolean(fieldErrors.trackingNumber)} aria-describedby={fieldErrors.trackingNumber ? 'issue-tracking-error' : undefined} onChange={event => setTrackingNumber(event.target.value)} />{fieldErrors.trackingNumber && <small className="issue-field-error" id="issue-tracking-error" role="alert">{fieldErrors.trackingNumber}</small>}</label>
            {trackingNumber.trim() && trackingMatch.status === 'loading' && <p className="issue-lookup-status" role="status">Checking for a registered parcel...</p>}
            {trackingMatch.status === 'error' && <p className="issue-lookup-status" role="alert">Unable to check for a registered parcel. <button type="button" onClick={() => setRetryTracking(value => value + 1)}>Retry</button></p>}
            {duplicateRegistered && <section className="issue-duplicate-match" aria-label="Registered parcel found">
              <div className="issue-duplicate-notice" role="status"><Info size={18} aria-hidden="true" /><p>This tracking number is already registered in the system. If you’re experiencing an issue with this parcel, please select a different issue type.</p>
                <button type="button" className="dispute-secondary-button" onClick={requestIssueTypeChange}>Change Issue Type</button></div>
            </section>}
            <div className="issue-delivery-fields">
              <IssueCourierSelect couriers={courierChoices} value={selectedCourier} status={courierStatus} disabled={fieldsDisabled} error={fieldErrors.courier || fieldErrors.otherCourierName}
                customName={otherCourierName} onCustomNameChange={setOtherCourierName}
                onChange={courier => { setCourierId(courier.courier_id); setCourierName(courier.courier_name); }} onRetry={() => setRetryCouriers(value => value + 1)} />
              <label className="dispute-form-field"><span>Delivery Date <b>*</b></span><input type="date" value={deliveryDate} required disabled={fieldsDisabled} aria-invalid={Boolean(fieldErrors.deliveryDate)} onChange={event => setDeliveryDate(event.target.value)} />{fieldErrors.deliveryDate && <small className="issue-field-error" role="alert">{fieldErrors.deliveryDate}</small>}</label>
            </div>
          </>}

          {isOther && <label className="dispute-form-field"><span>Short Summary <b>*</b></span>
            <span className="dispute-description-control"><input value={summary} maxLength={60} required placeholder="Briefly describe your issue" disabled={isSubmitting} aria-invalid={Boolean(fieldErrors.summary)} onChange={event => setSummary(event.target.value)} />
              <span className="dispute-description-counter issue-summary-counter" aria-hidden="true">{summary.length} / 60</span></span>
            {fieldErrors.summary && <small className="issue-field-error" role="alert">{fieldErrors.summary}</small>}
          </label>}

          <label className="dispute-form-field issue-description-field">
            <span>Description <b>*</b></span>
            <span className="dispute-description-control">
              <textarea
                value={description}
                maxLength={descriptionLimit}
                rows={6}
                required
                aria-invalid={Boolean(fieldErrors.description)}
                aria-describedby={fieldErrors.description ? 'issue-description-error' : undefined}
                placeholder={isOther || isUnregistered ? REPORT_DESCRIPTION_PLACEHOLDER : 'Please provide as much detail as possible to help us investigate and resolve your issue faster.'}
                onChange={(event) => setDescription(event.target.value)}
                disabled={fieldsDisabled}
              />
              <span className="dispute-description-counter" aria-hidden="true">{description.length} / {descriptionLimit}</span>
            </span>
            {fieldErrors.description && <small className="issue-field-error" id="issue-description-error" role="alert">{fieldErrors.description}</small>}
          </label>

          <div className="dispute-form-field issue-evidence-field">
            <span>Photos <small>(optional)</small></span>
            {(isUnregistered || isOther) && <p className="issue-photo-hint">{isUnregistered ? 'A screenshot from your courier app helps us find your parcel faster.' : 'A screenshot or photo can help us better understand your issue.'}</p>}
            <div
              className={`dispute-evidence-dropzone ${isDragging ? "dragging" : ""}${fieldsDisabled ? ' is-disabled' : ''}`}
              aria-disabled={fieldsDisabled}
              onDragEnter={(event) => { event.preventDefault(); if (!fieldsDisabled) setIsDragging(true); }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
            >
              <span className="dispute-upload-icon"><Upload size={20} /></span>
              <div className="dispute-upload-prompt">
                Drag and drop or <button type="button" disabled={fieldsDisabled || evidence.length >= MAX_EVIDENCE_FILES} onClick={() => inputRef.current?.click()}>browse</button> to upload photos
              </div>
              <small>JPG, JPEG, or PNG up to 5 MB each · {evidence.length}/{MAX_EVIDENCE_FILES} uploaded</small>
              <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                multiple
                disabled={evidence.length >= MAX_EVIDENCE_FILES || fieldsDisabled}
                onChange={(event) => {
                  addFiles(event.target.files);
                  event.target.value = "";
                }}
              />
            </div>

            {previews.length > 0 && (
              <div className="dispute-evidence-previews">
                {previews.map(({ file, url }) => (
                  <figure key={fileIdentity(file)}>
                    <img src={url} alt={`Selected evidence ${file.name}`} />
                    <figcaption>
                      <span title={file.name}>{file.name}</span>
                      <small>{(file.size / (1024 * 1024)).toFixed(1)} MB</small>
                    </figcaption>
                    <button type="button" disabled={fieldsDisabled} aria-label={`Remove ${file.name}`} onClick={() => setEvidence((current) => current.filter((item) => fileIdentity(item) !== fileIdentity(file)))}>
                      <X size={15} />
                    </button>
                  </figure>
                ))}
              </div>
            )}
          </div>

          </>}

          <div className="issue-report-completion">
          {issueType && <aside className="issue-report-next" aria-labelledby="issue-report-next-title">
            <Info size={18} aria-hidden="true" />
            <div>
              <h2 id="issue-report-next-title">What happens next?</h2>
              <p>{onBehalf ? 'The selected resident will be notified and your staff account will be recorded as the reporter.' : "We're here to help! We'll review your report as soon as possible and do our best to get back to you within 7 days. You'll receive a notification when there's an update."}</p>
            </div>
          </aside>}
            <div className="issue-report-submit">
              <button className="dispute-primary-button" type="submit" disabled={!isValid || isSubmitting || draft.status === 'conflict'}>
                {success ? <><Check size={17} aria-hidden="true" />Submitted</> : isSubmitting ? <Spinner label="Submitting..." /> : <><MessageSquareWarning size={17} aria-hidden="true" />Submit Issue</>}
              </button>
            </div>
          </div>
          </>}
        </form>
      </section>
      {draftConfirmation && draft.phase !== 'account-changed' && <IssueDraftConfirmDialog action={draftConfirmation}
        onClose={() => setDraftConfirmation(null)} onConfirm={draftConfirmation === 'discard' ? draft.startNew : draft.retry} />}
      {submittedIssue && draft.phase === 'editing' && <IssueSubmittedDialog issue={submittedIssue}
        onView={() => navigate(onBehalf ? `/issues?dispute_id=${submittedIssue.dispute_id}` : `/issues/${submittedIssue.dispute_id}`)} onBack={() => navigate('/issues')} />}
    </ProtectedLayout>
  );
}
