import {
  AlertCircle,
  CircleX,
  Edit3,
  Plus,
  SendHorizontal,
  X
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import withdrawArt from '../../assets/issues/withdraw-confirm.png';
import messagesIcon from '../../assets/issues/resident-messages-icon.png';
import { ModalBackdrop } from '../common/ModalBackdrop.jsx';
import { IssueChatEmptyArt } from './IssueChatEmptyState.jsx';
import { blockUnsavedDismissal } from '../../utils/unsavedChanges.js';

import { useAuth } from "../../context/AuthContext.jsx";
import {
  deleteResidentDispute,
  getDisputeMessages,
  sendDisputeMessage,
  updateResidentDispute
} from "../../services/api.js";
import { navigate } from "../../utils/navigation.js";
import { LoadingSkeleton } from '../common/Spinner.jsx';
import { IssueChatMessages } from './IssueChatMessages.jsx';
import { IssueChatAttachment } from './IssueChatAttachment.jsx';
import { isChatSendKey, useChatScroll } from '../../hooks/useChatTextarea.js';
import { useIssueMessageReads } from '../../hooks/useIssueMessageReads.js';
import { mergeIssueChatMessages } from '../../utils/issueChat.js';
import { getAccessToken } from '../../services/tokenStorage.js';
import { acquireRealtimeSocket, releaseRealtimeSocket } from '../../services/socket.js';
import { IssueTypeSelect } from "./IssueTypeSelect.jsx";
import { SingleDatePicker } from '../common/SingleDatePicker.jsx';
import { IssuePhotoUpload, MAX_ISSUE_PHOTOS } from "./IssuePhotoUpload.jsx";
import { isIssuePhoto, PHOTO_FORMATS } from '../../utils/issuePhotoFormats.js';
import { DISPUTE_ISSUE_TYPES, RESIDENT_EDITABLE_ISSUE_TYPES } from '../../../../backend/shared/issueLabels.mjs';

const EDITABLE_CATEGORIES = DISPUTE_ISSUE_TYPES.filter(item => RESIDENT_EDITABLE_ISSUE_TYPES.includes(item.value));

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_DESCRIPTION = 4000;
const MAX_MESSAGE = 2000;

function fileIdentity(file) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function validateFiles(fileList, currentCount) {
  const files = Array.from(fileList || []);
  if (currentCount + files.length > MAX_ISSUE_PHOTOS) {
    return { error: `You can upload a maximum of ${MAX_ISSUE_PHOTOS} evidence images.` };
  }

  for (const file of files) {
    if (!isIssuePhoto(file)) {
      return { error: `Evidence must be a ${PHOTO_FORMATS} image.` };
    }
    if (file.size > MAX_FILE_SIZE) {
      return { error: `${file.name} is larger than 5 MB.` };
    }
  }

  return { files };
}

export function ResidentDisputeEditor({ dispute, evidenceImages, onClose, onUpdated, fullPage }) {
  const headingRef = useRef(null);
  const [issueType, setIssueType] = useState(dispute.issue_type);
  const [description, setDescription] = useState(dispute.description);
  const [summary, setSummary] = useState(dispute.summary || '');
  const [trackingNumber, setTrackingNumber] = useState(dispute.reported_tracking_number || '');
  const [courierName, setCourierName] = useState(dispute.reported_courier_name || '');
  const [deliveryDate, setDeliveryDate] = useState(dispute.reported_delivery_date?.slice(0,10) || '');
  const [keptEvidenceIds, setKeptEvidenceIds] = useState(
    evidenceImages.map((item) => item.evidence_id)
  );
  const [newEvidence, setNewEvidence] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (fullPage) headingRef.current?.focus({ preventScroll: true });
  }, [fullPage]);

  useEffect(() => {
    const next = newEvidence.map((file) => ({ file, url: URL.createObjectURL(file) }));
    setPreviews(next);
    return () => next.forEach((item) => URL.revokeObjectURL(item.url));
  }, [newEvidence]);

  const trimmedDescription = description.trim();
  const requiresDeliveryDetails = dispute.issue_type === 'PARCEL_NOT_IN_SYSTEM' && !dispute.parcel.parcel_id;
  const deliveryDetailLabel = requiresDeliveryDetails ? <> <b>*</b></> : ' (optional)';
  const descriptionLimit = issueType === 'OTHER' && dispute.summary ? 1000 : MAX_DESCRIPTION;
  const canSave = issueType
    && (!requiresDeliveryDetails || (trackingNumber.trim() && courierName.trim() && deliveryDate))
    && trimmedDescription.length > 0
    && trimmedDescription.length <= descriptionLimit
    && (issueType !== 'OTHER' || !dispute.summary || (summary.trim() && summary.trim().length <= 60))
    && !isSaving;

  function addFiles(fileList) {
    if (isSaving) return;
    const existing = new Set(newEvidence.map(fileIdentity));
    const incoming = Array.from(fileList || []).filter(file => {
      const id = fileIdentity(file);
      if (existing.has(id)) return false;
      existing.add(id);
      return true;
    });
    const result = validateFiles(incoming, keptEvidenceIds.length + newEvidence.length);
    if (result.error) {
      setError(result.error);
      return;
    }

    setNewEvidence(current => [...current, ...result.files]);
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canSave) return;
    setIsSaving(true);
    setError("");

    try {
      await updateResidentDispute({
        disputeId: dispute.dispute_id,
        issueType,
        description: trimmedDescription,
        ...(issueType === 'OTHER' && (dispute.summary || summary.trim()) ? { summary: summary.trim() } : {}),
        keptEvidenceIds,
        ...(!dispute.parcel.parcel_id ? { trackingNumber, courierName, deliveryDate } : {}),
        evidence: newEvidence
      });
      await onUpdated();
      onClose();
    } catch (requestError) {
      setError(requestError.message || "Unable to update this issue.");
      setIsSaving(false);
    }
  }

  function dismissEditor(event) {
    if (!blockUnsavedDismissal(event.currentTarget.form)) onClose();
  }

  const form = (
      <form className={`dispute-edit-modal${fullPage ? '' : ' animate-modal'}`} data-unsaved-changes={issueType !== dispute.issue_type || description !== dispute.description
        || summary !== (dispute.summary || '') || trackingNumber !== (dispute.reported_tracking_number || '')
        || courierName !== (dispute.reported_courier_name || '') || deliveryDate !== (dispute.reported_delivery_date?.slice(0, 10) || '')
        || newEvidence.length > 0 || keptEvidenceIds.length !== evidenceImages.length} data-unsaved-busy={isSaving}
        {...(!fullPage && { role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'edit-dispute-title' })} onSubmit={handleSubmit}>
        {fullPage ? <header>
          <h1 id="edit-dispute-title" ref={headingRef} tabIndex={-1}>Edit Issue</h1>
          <button type="button" className="issue-detail-close" aria-label="Close edit issue" disabled={isSaving} onClick={dismissEditor}><X size={19} aria-hidden="true" /></button>
        </header> : <header>
          <h2 id="edit-dispute-title">Edit Issue</h2>
          <button type="button" aria-label="Close edit issue" onClick={dismissEditor}><X size={18} /></button>
        </header>}
        <div className="dispute-edit-modal-body">
          {error && <div className="dispute-message error" role="alert"><AlertCircle size={17} /><span>{error}</span></div>}

          <IssueTypeSelect value={issueType} onChange={setIssueType} categories={EDITABLE_CATEGORIES}
            disabled={isSaving} readOnly={!RESIDENT_EDITABLE_ISSUE_TYPES.includes(dispute.issue_type)} />
          {dispute.parcel.parcel_id ? <label className="dispute-form-field">
            <span>Related Parcel</span>
            <input value={`${dispute.parcel.tracking_number} · ${dispute.parcel.courier_name}`} disabled />
          </label> : (dispute.issue_type !== 'OTHER' || dispute.reported_tracking_number) && <>
            <label className="dispute-form-field"><span>Tracking number{deliveryDetailLabel}</span><input value={trackingNumber} required={requiresDeliveryDetails} maxLength={120} disabled={isSaving} onChange={event => setTrackingNumber(event.target.value)} /></label>
            <label className="dispute-form-field"><span>Courier{deliveryDetailLabel}</span><input value={courierName} required={requiresDeliveryDetails} maxLength={120} disabled={isSaving} onChange={event => setCourierName(event.target.value)} /></label>
            <div className="dispute-form-field">
              <span id="edit-delivery-date-label">Delivery date{deliveryDetailLabel}</span>
              <SingleDatePicker id="edit-delivery-date" labelId="edit-delivery-date-label" value={deliveryDate}
                onChange={setDeliveryDate} disabled={isSaving} />
            </div>
          </>}
          {issueType === 'OTHER' && <label className="dispute-form-field"><span>Short summary {dispute.summary && <b>*</b>}</span>
            <input value={summary} maxLength={60} required={Boolean(dispute.summary)} disabled={isSaving} placeholder="Briefly describe your issue" onChange={event => setSummary(event.target.value)} />
          </label>}
          <label className="dispute-form-field issue-description-field">
            <span>Description <b>*</b></span>
            <span className="dispute-description-control">
              <textarea value={description} maxLength={descriptionLimit} required disabled={isSaving} onChange={(event) => setDescription(event.target.value)} />
              <span className="dispute-description-counter" aria-hidden="true">{description.length} / {descriptionLimit}</span>
            </span>
          </label>

          <IssuePhotoUpload disabled={isSaving} onAdd={addFiles} photos={[
            ...evidenceImages.filter(item => keptEvidenceIds.includes(item.evidence_id)).map(item => ({
              id: item.evidence_id, name: item.original_filename, size: item.file_size, url: item.url,
              onRemove: () => setKeptEvidenceIds(current => current.filter(id => id !== item.evidence_id))
            })),
            ...previews.map(({ file, url }) => ({
              id: fileIdentity(file), name: file.name, size: file.size, url,
              onRemove: () => setNewEvidence(current => current.filter(item => fileIdentity(item) !== fileIdentity(file)))
            }))
          ]} />
        </div>
        <footer>
          <button className="dispute-secondary-button" type="button" disabled={isSaving} onClick={onClose}>Cancel</button>
          <button data-unsaved-save className="dispute-primary-button" type="submit" aria-busy={isSaving} disabled={!canSave}>{"Save Changes"}</button>
        </footer>
      </form>
  );

  if (fullPage) {
    return <main className="resident-issue-edit-page workspace-theme-surface" aria-labelledby="edit-dispute-title">{form}</main>;
  }

  return createPortal(
    <ModalBackdrop className="modal-backdrop dispute-workspace-modal-backdrop workspace-theme-surface" onClose={onClose} disabled={isSaving}>
      {form}
    </ModalBackdrop>,
    document.body
  );
}

function DeleteDisputeModal({ dispute, onClose }) {
  const [error, setError] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  async function confirmDelete() {
    setIsDeleting(true);
    setError("");
    try {
      await deleteResidentDispute(dispute.dispute_id);
      navigate("/issues");
    } catch (requestError) {
      setError(requestError.message || "Unable to delete this issue.");
      setIsDeleting(false);
    }
  }

  return createPortal(
    <ModalBackdrop className="modal-backdrop dispute-workspace-modal-backdrop workspace-theme-surface" onClose={onClose} disabled={isDeleting}>
      <section className="dispute-delete-modal animate-modal" role="dialog" aria-modal="true" aria-labelledby="delete-dispute-title">
        <img className="dispute-withdraw-art" src={withdrawArt} alt="" />
        <h2 id="delete-dispute-title">Withdraw this issue?</h2>
        <p>{dispute.dispute_reference} will be removed from your issue history. This action cannot be undone.</p>
        {error && <div className="dispute-message error" role="alert">{error}</div>}
        <div className="logout-confirm-actions">
          <button className="secondary-button" type="button" disabled={isDeleting} onClick={onClose}>Cancel</button>
          <button className="danger-confirm-button" type="button" aria-busy={isDeleting} disabled={isDeleting} onClick={confirmDelete}>Withdraw Issue</button>
        </div>
      </section>
    </ModalBackdrop>,
    document.body
  );
}

export function ResidentDisputeConversation({ disputeId, resolved: initiallyResolved }) {
  const { user } = useAuth();
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [photos, setPhotos] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const [resolved, setResolved] = useState(initiallyResolved);
  const conversationRef = useRef(null);
  const loaded = useRef(false);
  const resolution = resolved ? messages.findLast(message => message.message_type === 'RESOLUTION') : null;
  const chatMessages = resolution ? messages.filter(message => message.message_type !== 'RESOLUTION') : messages;
  useChatScroll(conversationRef, messages, !isLoading, user?.user_id, '.dispute-conversation-list');
  const token = getAccessToken();
  useIssueMessageReads({ root: conversationRef, disputeId, userId: user?.user_id, token, active: !isLoading && Boolean(token), messages, trackStaffReplies: true });

  useEffect(() => {
    let cancelled = false;
    let request = 0;
    const load = async () => {
      const generation = ++request;
      try {
        const all = []; let page = 1, pages = 1, readOnly = false, hasConversationState = false;
        do {
          const data = await getDisputeMessages(disputeId, { page, limit: 100 });
          if (cancelled || generation !== request) return;
          all.push(...(data.messages || []));
          if (typeof data.conversation?.read_only === 'boolean') { hasConversationState = true; readOnly ||= data.conversation.read_only; }
          pages = Number(data.pagination?.total_pages) || 0; page++;
        } while (page <= pages);
        const animate = loaded.current;
        loaded.current = true;
        setMessages(current => mergeIssueChatMessages(current, all, animate));
        setResolved(hasConversationState ? readOnly : initiallyResolved);
      } catch (requestError) { if (!loaded.current && !cancelled && generation === request) setError(requestError.message || 'Unable to load conversation.'); }
      finally { if (!cancelled && generation === request) setIsLoading(false); }
    };
    void load();
    const socket = acquireRealtimeSocket();
    const changed = event => { if (event.dispute_id === disputeId && ['MESSAGE_CREATED', 'STATUS_CHANGED'].includes(event.action)) void load(); };
    const reconnect = () => { void load(); };
    socket.on('dispute:changed', changed);
    socket.on('connect', reconnect);
    return () => { cancelled = true; socket.off('dispute:changed', changed); socket.off('connect', reconnect); releaseRealtimeSocket(); };
  }, [disputeId, initiallyResolved]);

  const trimmedDraft = draft.trim();
  const canSend = Boolean(trimmedDraft || photos.length) && !isSending && !resolved;

  async function submitMessage(event) {
    event.preventDefault();
    if (!canSend || trimmedDraft.length > MAX_MESSAGE) return;
    setIsSending(true);
    setError("");
    try {
      const data = await sendDisputeMessage(disputeId, trimmedDraft, { photos });
      setMessages(current => mergeIssueChatMessages(current, [data.dispute_message]));
      setDraft("");
      setPhotos([]);
    } catch (requestError) {
      setError(requestError.message || "Unable to send this message.");
    } finally {
      setIsSending(false);
    }
  }

  function handleComposerKeyDown(event) {
    if (!isChatSendKey(event)) return;
    event.preventDefault();
    if (!event.repeat && canSend) event.currentTarget.form?.requestSubmit();
  }

  return (
    <section ref={conversationRef} className="resident-dispute-conversation">
      <div className="resident-dispute-section-heading resident-chat-header">
        <span className="resident-chat-heading-icon" style={{ '--resident-messages-icon': `url(${messagesIcon})` }} aria-hidden="true"><img src={messagesIcon} alt="" /></span>
        <div>
          <h2>Messages</h2>
          <p>Our security and management teams will reply here.</p>
        </div>
      </div>
      {isLoading ? <div className="dispute-conversation-loading"><LoadingSkeleton label="Loading messages" variant="rows" /></div> : chatMessages.length === 0 && !resolution ? (
        <div className="resident-issue-message-empty illustrated-empty-state"><IssueChatEmptyArt /><strong className="illustrated-empty-title">No messages yet</strong></div>
      ) : (
        <IssueChatMessages disputeId={disputeId} className="dispute-conversation-list" messages={chatMessages} viewerId={user?.user_id} showSenderNames={false} trackStaffReplies residentResolution={resolution} />
      )}
      {error && <div className="dispute-message error" role="alert"><AlertCircle size={16} /><span>{error}</span></div>}
      {!resolved && (
        <form className="dispute-conversation-form" onSubmit={submitMessage}>
          <IssueChatAttachment preview photos={photos} onChange={setPhotos} disabled={isSending} />
          <div className="resident-chat-composer-row">
            <IssueChatAttachment icon={Plus} photos={photos} onChange={setPhotos} disabled={isSending} />
            <textarea value={draft} maxLength={MAX_MESSAGE} rows={1} aria-label="Message" placeholder="Write a message..." readOnly={isSending} onChange={(event) => setDraft(event.target.value)} onKeyDown={handleComposerKeyDown} />
            <button className="issue-chat-send" type="submit" aria-label={isSending ? 'Sending message' : 'Send message'} title="Send message" disabled={!canSend}><SendHorizontal size={21} aria-hidden="true" /></button>
          </div>
        </form>
      )}
    </section>
  );
}

export function ResidentDisputeActions({ dispute, onEdit, editButtonRef }) {
  const [showDelete, setShowDelete] = useState(false);
  if (dispute.status !== 'OPEN') return null;

  return (
    <>
      <div className="resident-dispute-workspace-actions">
        <button ref={editButtonRef} className="dispute-secondary-button" type="button" onClick={onEdit}><Edit3 size={15} aria-hidden="true" /> Edit Issue</button>
        <button className="dispute-delete-button" type="button" onClick={() => setShowDelete(true)}><CircleX size={15} aria-hidden="true" /> Withdraw Issue</button>
      </div>
      {showDelete && <DeleteDisputeModal dispute={dispute} onClose={() => setShowDelete(false)} />}
    </>
  );
}
