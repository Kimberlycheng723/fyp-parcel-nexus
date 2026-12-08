import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileImage,
  FileSearch,
  LoaderCircle,
  MessageSquare,
  Plus,
  SendHorizontal,
  ShieldCheck,
  UserCheck,
  UsersRound,
  X
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ModalBackdrop } from './ModalBackdrop.jsx';
import { blockUnsavedDismissal } from '../utils/unsavedChanges.js';
import { IssueParcelLink } from './IssueParcelLink.jsx';

import { useAuth } from "../context/AuthContext.jsx";
import {
  getDispute,
  getDisputeEvidence,
  getDisputeHistory,
  getDisputeMessages,
  sendDisputeMessage,
  transitionDispute,
  updateGuardDisputeResponse
} from "../services/api.js";
import {
  disputeIssueLabel,
  disputeStatusLabel,
  formatMalaysiaDate
} from "../utils/disputes.js";
import { issueHandlers, isIssueHandler, issueStatusOptions } from '../utils/disputes.js';
import { IssueStaffCollaboration } from './IssueStaffCollaboration.jsx';
import { useIssueMessageReads } from '../hooks/useIssueMessageReads.js';
import { getAccessToken } from '../services/tokenStorage.js';
import { acquireRealtimeSocket, releaseRealtimeSocket } from '../services/socket.js';
import { Spinner } from "./Spinner.jsx";
import { AdminIssueDetailDates, AdminIssueDetailSummary, AdminIssueTimeline } from './AdminIssueDetailSummary.jsx';
import { IssueAttachmentPreview } from './IssueAttachmentPreview.jsx';
import { IssueHandlerControl } from './IssueHandlerControl.jsx';
import { IssueTeamConfirmDialog } from './IssueTeamConfirmDialog.jsx';
import { IssueStatusConfirmDialog } from './IssueStatusConfirmDialog.jsx';
import { adminIssueCardTitle } from '../utils/adminDisputes.js';
import { IssueChatMessages } from './IssueChatMessages.jsx';
import { IssueChatAttachment } from './IssueChatAttachment.jsx';
import { IssueChatEmptyState } from './IssueChatEmptyState.jsx';
import { isChatSendKey, useChatScroll, useChatTextarea } from '../hooks/useChatTextarea.js';
import { parcelRoomLabel } from "../utils/parcelRooms.js";
import { navigate } from "../utils/navigation.js";

const MAX_MESSAGE = 2000;
const MAX_STAFF_NOTE = 4000;

function transitionOptions(role, dispute, userId) {
  return issueStatusOptions(dispute, { role, user_id: userId }).map(option => ({ ...option, icon: option.status === 'RESOLVED' ? CheckCircle2 : ShieldCheck }));
}

function StaffConversation({ dispute, onActivity, onMessagesRead, active = true, showHeading = true }) {
  const { user, token } = useAuth();
  const root = useRef(null);
  const textarea = useRef(null);
  const loadRequest = useRef(0);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [photo, setPhoto] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const resolved = dispute.status === "RESOLVED";
  const canSend = Boolean(draft.trim() || photo) && !resolved && !isSending;
  useChatTextarea(textarea, draft, active && !resolved);
  useChatScroll(root, messages, active, user?.user_id);
  useIssueMessageReads({ root, disputeId: dispute.dispute_id, userId: user?.user_id, token, active, messages, onMessagesRead });
  const lastResolutionShown = useRef(null);
  useLayoutEffect(() => {
    const latest = [...messages].reverse().find(item => item.message_type === 'RESOLUTION');
    const list = root.current?.querySelector('.staff-conversation-list');
    if (active && resolved && latest && list?.clientHeight && lastResolutionShown.current !== latest.message_id) {
      list.scrollTop = list.scrollHeight; lastResolutionShown.current = latest.message_id;
    }
  }, [active, resolved, messages]);

  const loadMessages = useCallback(async () => {
    const request = ++loadRequest.current;
    setIsLoading(true);
    setError("");
    try {
      const all = [];
      let page = 1, pages = 1;
      do {
        const data = await getDisputeMessages(dispute.dispute_id, { page, limit: 100 }, { accessToken: token });
        if (request !== loadRequest.current || getAccessToken() !== token) return;
        all.push(...(data.messages || [])); pages = Number(data.pagination?.total_pages) || 0; page++;
      } while (page <= pages);
      setMessages(all);
    } catch (requestError) {
      if (request === loadRequest.current) setError(requestError.message || "Unable to load the conversation.");
    } finally {
      if (request === loadRequest.current) setIsLoading(false);
    }
  }, [dispute.dispute_id, token]);

  useEffect(() => {
    void loadMessages();
    const socket = acquireRealtimeSocket();
    const changed = event => { if (event.dispute_id === dispute.dispute_id && ['MESSAGE_CREATED', 'STATUS_CHANGED'].includes(event.action)) void loadMessages(); };
    socket.on('dispute:changed', changed);
    return () => { ++loadRequest.current; socket.off('dispute:changed', changed); releaseRealtimeSocket(); };
  }, [loadMessages, dispute.dispute_id]);

  async function submitMessage(event) {
    event.preventDefault();
    const message = draft.trim();
    if (!canSend || message.length > MAX_MESSAGE) return;

    setIsSending(true);
    setError("");
    try {
      const data = await sendDisputeMessage(dispute.dispute_id, message, { photo });
      setMessages((current) => current.some((item) => item.message_id === data.dispute_message.message_id)
        ? current
        : [...current, data.dispute_message]);
      setDraft("");
      setPhoto(null);
      onActivity?.();
    } catch (requestError) {
      setError(requestError.message || "Unable to send this message.");
    } finally {
      setIsSending(false);
    }
  }

  return (
    <section ref={root} data-unsaved-changes={!resolved && Boolean(draft || photo)} data-unsaved-busy={isSending} className="staff-dispute-section staff-dispute-conversation" aria-label="Resident chat">
      {showHeading ? <div className="staff-dispute-section-title">
        <h3><MessageSquare size={16} /> Resident chat</h3>
        {resolved && <span>Read-only</span>}
      </div> : resolved && <p className="staff-dispute-empty-copy">Read-only</p>}

      <div className="issue-chat-history" aria-busy={isLoading}>
      {isLoading ? (
        <div className="staff-conversation-loading"><Spinner label="Loading messages..." /></div>
      ) : messages.length === 0 ? (
        !error && <IssueChatEmptyState />
      ) : (
        <IssueChatMessages disputeId={dispute.dispute_id} className="staff-conversation-list" messages={messages} viewerId={user?.user_id} residentId={dispute.resident?.user_id} />
      )}
      </div>

      {error && <div className="dispute-message error" role="alert"><AlertCircle size={16} /> {error}</div>}
      {resolved ? (
        <p className="staff-conversation-readonly">This conversation is read-only because the issue is closed.</p>
      ) : (
        <form className="staff-conversation-form" onSubmit={submitMessage}>
          <IssueChatAttachment preview photo={photo} onChange={setPhoto} disabled={isSending} />
          <div className="issue-chat-input issue-staff-composer">
          <IssueChatAttachment icon={Plus} onChange={setPhoto} disabled={isSending} />
          <textarea
            ref={textarea}
            aria-label="Write a message to the resident"
            rows={1}
            maxLength={MAX_MESSAGE}
            value={draft}
            readOnly={isSending}
            placeholder="Write a message…"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={event => {
              if (!isChatSendKey(event)) return;
              event.preventDefault();
              if (!event.repeat && canSend) event.currentTarget.form?.requestSubmit();
            }}
          />
            <button data-unsaved-save className="issue-chat-send" type="submit" aria-label={isSending ? 'Sending...' : 'Send'} title="Send" aria-busy={isSending} disabled={!canSend}>
              {isSending ? <LoaderCircle size={21} aria-hidden="true" /> : <SendHorizontal size={21} aria-hidden="true" />}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

export function StaffDisputeDetailModal({ disputeId, onClose, onChanged, onMessagesRead, presentation = "modal", initialResolve = false }) {
  const { user } = useAuth();
  const objectUrlsRef = useRef([]);
  const requestRef = useRef(0);
  const dialogRef = useRef(null);
  const tabPositions = useRef({});
  const drawer = presentation === "drawer";
  const [tab, setTab] = useState("conversation");
  const [isResolving, setIsResolving] = useState(initialResolve);
  const [confirmStatus, setConfirmStatus] = useState(null);
  const [dispute, setDispute] = useState(null);
  const [history, setHistory] = useState([]);
  const [evidence, setEvidence] = useState([]);
  const [guardResponse, setGuardResponse] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useLayoutEffect(() => {
    if (!drawer) return;
    const panel = dialogRef.current?.querySelector('.admin-issue-detail-tab-content');
    if (panel) panel.scrollTop = tabPositions.current[tab] || 0;
  }, [drawer, tab]);

  const clearObjectUrls = useCallback(() => {
    objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrlsRef.current = [];
  }, []);

  const loadDetail = useCallback(async () => {
    const request = ++requestRef.current;
    setIsLoading(true);
    setError("");
    clearObjectUrls();
    try {
      const [detailData, historyData] = await Promise.all([
        getDispute(disputeId),
        getDisputeHistory(disputeId)
      ]);
      const nextDispute = detailData.dispute;
      if (request !== requestRef.current) return;
      const loadedEvidence = await Promise.all((nextDispute.evidence || []).map(async (item) => {
        try {
          const result = await getDisputeEvidence(disputeId, item.evidence_id);
          if (request !== requestRef.current) return { ...item, url: "" };
          const url = URL.createObjectURL(result.blob);
          objectUrlsRef.current.push(url);
          return { ...item, url };
        } catch {
          return { ...item, url: "", unavailable: true };
        }
      }));
      if (request !== requestRef.current) return;
      setDispute(nextDispute);
      setHistory(historyData.history || []);
      setEvidence(loadedEvidence);
      setGuardResponse(nextDispute.guard_response || "");
    } catch (requestError) {
      if (request === requestRef.current) setError(requestError.message || "Unable to load this issue.");
    } finally {
      if (request === requestRef.current) setIsLoading(false);
    }
  }, [clearObjectUrls, disputeId]);

  useEffect(() => {
    void loadDetail();
    return () => { ++requestRef.current; clearObjectUrls(); };
  }, [clearObjectUrls, loadDetail]);

  useEffect(() => {
    let current = true;
    const socket = acquireRealtimeSocket();
    const changed = async event => {
      if (event.dispute_id !== disputeId || event.action === 'MESSAGES_READ') return;
      try {
        const result = await getDispute(disputeId);
        if (current) setDispute(result.dispute);
        if (['TEAM_CHANGED', 'COLLABORATOR_JOINED', 'COLLABORATOR_INVITED', 'COLLABORATOR_DECLINED', 'STATUS_CHANGED'].includes(event.action)) {
          const historyData = await getDisputeHistory(disputeId);
          if (current) setHistory(historyData.history || []);
        }
      } catch { /* Preserve the open draft on temporary refresh errors. */ }
    };
    socket.on('dispute:changed', changed);
    return () => { current = false; socket.off('dispute:changed', changed); releaseRealtimeSocket(); };
  }, [disputeId]);

  useEffect(() => {
    if (!drawer) return;
    const previous = document.activeElement;
    const previousCase = previous?.dataset.disputeId;
    const overflow = document.body.style.overflow;
    const shell = document.querySelector('.parcel-workspace-shell');
    const wasInert = shell?.inert;
    document.body.style.overflow = 'hidden';
    if (shell) shell.inert = true;
    dialogRef.current?.querySelector('button')?.focus();
    return () => {
      document.body.style.overflow = overflow;
      if (shell) shell.inert = wasInert;
      const restored = previous?.isConnected ? previous
        : (previousCase && document.querySelector(`[data-dispute-id="${CSS.escape(previousCase)}"]`))
          || document.querySelector('.admin-disputes-viewbar [aria-selected="true"]');
      restored?.focus({ preventScroll: true });
    };
  }, [drawer]);

  async function performTransition(targetStatus, extra = {}) {
    if (isSaving) return;
    setIsSaving(true);
    setError("");
    setSuccess("");
    try {
      const data = await transitionDispute(disputeId, targetStatus, extra);
      setSuccess(data.message || "Issue updated.");
      if (targetStatus === 'RESOLVED') setIsResolving(false);
      setConfirmStatus(null);
      await loadDetail();
      onChanged?.();
    } catch (requestError) {
      setError(requestError.message || "Unable to update issue status.");
    } finally {
      setIsSaving(false);
    }
  }

  async function saveStaffNotes() {
    if (isSaving) return;
    const value = guardResponse.trim();
    if (!value) {
      setError("Guard response is required.");
      return;
    }

    setIsSaving(true);
    setError("");
    setSuccess("");
    try {
      const data = await updateGuardDisputeResponse(disputeId, value);
      setSuccess(data.message || "Notes saved.");
      await loadDetail();
      onChanged?.();
    } catch (requestError) {
      setError(requestError.message || "Unable to save the response.");
    } finally {
      setIsSaving(false);
    }
  }

  const options = dispute ? transitionOptions(user.role, dispute, user.user_id) : [];
  const statusOptions = options;
  const singleStatusOption = statusOptions.length === 1 ? statusOptions[0] : null;
  const StatusActionIcon = singleStatusOption?.icon || ShieldCheck;
  const assignedToMe = isIssueHandler(dispute, user.user_id);
  const canEditGuardResponse = user.role === "GUARD"
    && dispute?.status === "IN_REVIEW_GUARD"
    && assignedToMe;

  function selectDetailTab(value) {
    if (value === tab) return;
    if (blockUnsavedDismissal(dialogRef.current)) return;
    tabPositions.current[tab] = dialogRef.current?.querySelector('.admin-issue-detail-tab-content')?.scrollTop || 0;
    setTab(value);
  }

  function startResolution() {
    setError(''); setSuccess(''); setIsResolving(true);
  }

  function updateHandling(result) {
    setDispute(result.dispute); setSuccess(result.message || 'Handling team updated.'); setError(''); onChanged?.();
    const generation = requestRef.current;
    void getDisputeHistory(disputeId).then(data => { if (requestRef.current === generation) setHistory(data.history || []); }).catch(() => {});
  }

  function requestTransition(option) {
    setError(''); setSuccess('');
    if (option.status === 'RESOLVED') startResolution();
    else setConfirmStatus(option);
  }

  return createPortal(
    <ModalBackdrop className={`modal-backdrop staff-dispute-modal-backdrop workspace-theme-surface${drawer ? ' admin-dispute-drawer-backdrop' : ''}`} onClose={onClose}
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.defaultPrevented || event.target.closest('[role="alertdialog"], dialog:modal')) return;
        const menu = dialogRef.current?.querySelector('.admin-issue-status-menu[open]');
        if (menu) { event.preventDefault(); event.stopPropagation(); menu.open = false; menu.querySelector('summary')?.focus(); }
      }}>
      <section ref={dialogRef} data-unsaved-changes={canEditGuardResponse && guardResponse !== (dispute.guard_response || '')} data-unsaved-busy={isSaving} className={`staff-dispute-modal ${drawer ? 'admin-dispute-drawer' : 'animate-modal'}`} role="dialog" aria-modal="true" aria-labelledby="staff-dispute-title">
        <header className="staff-dispute-modal-header">
          <div>
            <span>{dispute?.dispute_reference || 'ISSUE'}</span>
            <div className={drawer ? 'admin-issue-detail-title' : undefined}>
              <h2 id="staff-dispute-title">{dispute ? drawer ? adminIssueCardTitle(dispute) : disputeIssueLabel(dispute.issue_type) : "Issue Details"}</h2>
              {drawer && dispute && <span className={`dispute-status status-${dispute.status.toLowerCase()}`}>{disputeStatusLabel(dispute.status)}</span>}
            </div>
            {drawer && dispute && <AdminIssueDetailDates dispute={dispute} />}
            {dispute && !drawer && <p>Date Reported {formatMalaysiaDate(dispute.created_at, { hour: "2-digit", minute: "2-digit" })} · Unit {dispute.resident?.unit_full_code}</p>}
          </div>
          <button type="button" aria-label="Close issue details" onClick={() => { if (!blockUnsavedDismissal(dialogRef.current)) onClose(); }}><X size={19} /></button>
        </header>

        {isLoading ? (
          <div className="staff-dispute-modal-state"><Spinner label="Loading issue..." /></div>
        ) : error && !dispute ? (
          <div className="staff-dispute-modal-state error"><AlertCircle size={24} /><strong>Unable to open issue</strong><span>{error}</span></div>
        ) : dispute ? (
          <>
            {!drawer && <div className="staff-dispute-status-strip">
              <span className={`dispute-status status-${dispute.status.toLowerCase()}`}>{disputeStatusLabel(dispute.status)}</span>
              <span><UserCheck size={15} /> Handled by: <strong>{issueHandlers(dispute).map(person => person.name || person.role).join(', ') || 'Unassigned'}</strong></span>
              <span><Clock3 size={15} /> Last Activity {formatMalaysiaDate(dispute.latest_activity_at, { hour: "2-digit", minute: "2-digit" })}</span>
            </div>}

            <div className="staff-dispute-modal-body">
              {(error || success) && <div className={`dispute-message ${error ? "error" : "success"}`} role={error ? "alert" : "status"}>{error || success}</div>}
              {drawer && <AdminIssueDetailSummary dispute={dispute} evidence={evidence} />}
              <div className={drawer ? 'admin-issue-detail-discussion' : undefined}>
            {drawer && <div className="admin-dispute-detail-tabs" role="tablist" aria-label="Case details">
              {['conversation', 'collaboration', 'activity'].map((value, index, values) => <button type="button" role="tab" key={value}
                id={`case-tab-${value}`} aria-controls="case-detail-panel" aria-selected={tab === value} tabIndex={tab === value ? 0 : -1}
                onClick={() => selectDetailTab(value)} onKeyDown={event => {
                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                  event.preventDefault();
                  const next = event.key === 'Home' ? 0 : event.key === 'End' ? values.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + values.length) % values.length;
                  selectDetailTab(values[next]); document.getElementById(`case-tab-${values[next]}`)?.focus({ preventScroll: true });
                }}>{value === 'conversation' ? 'Resident chat' : value === 'collaboration' ? 'Internal Notes' : 'Activity History'}</button>)}
            </div>}

            <div className={drawer ? `admin-issue-detail-tab-content${tab !== 'activity' ? ' is-chat-tab' : ''}` : undefined} id={drawer ? 'case-detail-panel' : undefined} role={drawer ? 'tabpanel' : undefined} tabIndex={drawer ? 0 : undefined} aria-labelledby={drawer ? `case-tab-${tab}` : undefined}>

              {!drawer && <div className="staff-dispute-detail-columns">
                <main>
                  {!drawer && <section className="staff-dispute-section">
                    {dispute.summary && <><h3>Short Summary</h3><p className="staff-dispute-description">{dispute.summary}</p></>}
                    <h3>Issue Description</h3>
                    <p className="staff-dispute-description">{dispute.description}</p>
                  </section>}

                  {!drawer && <section className="staff-dispute-section">
                    <div className="staff-dispute-section-title"><h3>Attachments</h3><span>{evidence.length} {evidence.length === 1 ? "photo" : "photos"}</span></div>
                    {evidence.length === 0 ? <p className="staff-dispute-empty-copy">No attachments yet.</p> : (
                      <div className="staff-dispute-evidence-grid">
                        {evidence.map((item) => (
                          <figure key={item.evidence_id}>
                            {item.url ? <IssueAttachmentPreview photo={item} /> : <span><FileImage size={22} /> Image unavailable</span>}
                            <figcaption title={item.original_filename}>{item.original_filename}</figcaption>
                          </figure>
                        ))}
                      </div>
                    )}
                  </section>}

                  <section className="staff-dispute-section">
                    <h3>Parcel Details</h3>
                    {dispute.parcel?.parcel_id && <button className="secondary-button" type="button" onClick={() => navigate(`/parcel-trace?parcel_id=${dispute.parcel.parcel_id}&dispute_id=${dispute.dispute_id}`)}><FileSearch size={15} /> Investigate Parcel</button>}
                    <dl className="staff-dispute-parcel-details">
                      <div><dt>Tracking Number</dt><dd><IssueParcelLink parcel={dispute.parcel} /></dd></div>
                      <div><dt>Courier</dt><dd>{dispute.parcel?.courier_name || 'Not provided'}</dd></div>
                      {!drawer && dispute.parcel?.parcel_id && <div className="dispute-parcel-room-row"><dt>Parcel Room</dt><dd>{parcelRoomLabel(dispute.parcel)}</dd></div>}
                      {!drawer && <div><dt>Resident Unit</dt><dd>{dispute.resident?.unit_full_code}</dd></div>}
                      <div><dt>Parcel Status</dt><dd>{!dispute.parcel?.parcel_id ? 'Not linked to a registered parcel' : dispute.parcel.status === "COLLECTED" ? "Collected" : "Pending Collection"}</dd></div>
                      {dispute.reported_delivery_date && <div><dt>Reported delivery</dt><dd>{String(dispute.reported_delivery_date).slice(0,10)}</dd></div>}
                      {dispute.parcel?.parcel_id && <div><dt>Registered</dt><dd>{formatMalaysiaDate(dispute.parcel.created_at, { hour: "2-digit", minute: "2-digit" })}</dd></div>}
                      {dispute.parcel?.collected_at && <div><dt>Collected</dt><dd>{formatMalaysiaDate(dispute.parcel.collected_at, { hour: "2-digit", minute: "2-digit" })}</dd></div>}
                    </dl>
                  </section>
                </main>

                <aside>
                  <section className="staff-dispute-section">
                    <h3>Guard Response</h3>
                    <textarea
                      aria-label="Guard response"
                      rows={6}
                      maxLength={MAX_STAFF_NOTE}
                      value={guardResponse}
                      readOnly={!canEditGuardResponse}
                      placeholder="The assigned Guard can record their response here."
                      onChange={(event) => setGuardResponse(event.target.value)}
                    />
                    {user.role === "GUARD" && canEditGuardResponse && <button className="staff-note-save-button" type="button" disabled={isSaving || !guardResponse.trim()} onClick={saveStaffNotes}>Save Guard Response</button>}
                  </section>

                  {!drawer && <section className="staff-dispute-section">
                    <h3>Activity History</h3>
                    <ol className="staff-dispute-timeline">
                      {history.map((item) => (
                        <li key={item.history_id}>
                          <span />
                          <div><strong>{disputeStatusLabel(item.new_status)}</strong><p>{item.note}</p><time>{formatMalaysiaDate(item.created_at, { hour: "2-digit", minute: "2-digit" })}</time></div>
                        </li>
                      ))}
                    </ol>
                  </section>}
                </aside>
              </div>}

              {drawer ? <div className="issue-chat-tab" hidden={tab !== 'conversation'}><StaffConversation dispute={dispute} onActivity={onChanged} onMessagesRead={onMessagesRead} active={tab === 'conversation'} showHeading={false} /></div>
                : <StaffConversation dispute={dispute} onActivity={onChanged} onMessagesRead={onMessagesRead} />}
              {drawer ? <div className="issue-chat-tab" hidden={tab !== 'collaboration'}>
                {(dispute.guard_response || dispute.admin_resolution_notes) && <details className="admin-issue-previous-notes"><summary>Previous staff notes</summary>
                  {dispute.guard_response && <p><strong>Guard response</strong>{dispute.guard_response}</p>}
                  {dispute.admin_resolution_notes && <p><strong>Admin notes</strong>{dispute.admin_resolution_notes}</p>}
                </details>}
                <IssueStaffCollaboration key={dispute.dispute_id} dispute={dispute} onActivity={onChanged} active={tab === 'collaboration'} showHeading={false} /></div>
                : <IssueStaffCollaboration key={dispute.dispute_id} dispute={dispute} onActivity={onChanged} />}
              {drawer && tab === 'activity' && <AdminIssueTimeline history={history} showHeading={false} />}
            </div>
            </div>
            </div>

            <footer className="staff-dispute-modal-footer">
              <span>Status updates and responses are recorded in Activity History.</span>
              {drawer && <IssueHandlerControl dispute={dispute} disabled={isSaving || isResolving || Boolean(confirmStatus)} onUpdated={updateHandling} />}
              <div className={drawer ? 'admin-issue-footer-actions' : undefined}>
                {!drawer && options.map((option) => {
                  const Icon = option.icon || ShieldCheck;
                  return <button className={`staff-transition-button ${option.tone || ""}`} type="button" disabled={isSaving} onClick={() => requestTransition(option)} key={option.status}><Icon size={15} /> {option.label}</button>;
                })}
                {drawer && singleStatusOption && <button type="button" className="dispute-primary-button" disabled={isSaving || isResolving || Boolean(confirmStatus)} onClick={() => requestTransition(singleStatusOption)}><StatusActionIcon size={15} aria-hidden="true" />{singleStatusOption.label}</button>}
                {drawer && statusOptions.length > 1 && <details className="admin-issue-status-menu">
                  <summary aria-disabled={isSaving || isResolving}>Change Status<ChevronDown size={14} aria-hidden="true" /></summary>
                  <div>{statusOptions.map(option => {
                    const Icon = option.icon || ShieldCheck;
                    return <button type="button" key={option.status} disabled={isSaving || isResolving} onClick={event => {
                      event.currentTarget.closest('details').open = false;
                      requestTransition(option);
                    }}><Icon size={15} aria-hidden="true" />{option.label}</button>;
                  })}</div>
                </details>}
              </div>
            </footer>
          </>
        ) : null}
      </section>
      {confirmStatus && <IssueStatusConfirmDialog option={confirmStatus} container={dialogRef.current} busy={isSaving} error={error}
        onCancel={() => { if (!isSaving) { setConfirmStatus(null); setError(''); } }} onConfirm={extra => performTransition(confirmStatus.status, extra)} />}
      {isResolving && options.some(option => option.status === 'RESOLVED') && <IssueTeamConfirmDialog action="CLOSE" container={dialogRef.current} busy={isSaving} error={error} onCancel={() => { if (!isSaving) { setIsResolving(false); setError(''); } }} onConfirm={note => { if (note) void performTransition('RESOLVED', { resolution_response: note }); }} />}
    </ModalBackdrop>,
    document.body
  );
}
