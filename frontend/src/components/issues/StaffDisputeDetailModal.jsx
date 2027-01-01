import { LoadingSkeleton } from '../common/Spinner.jsx';
import { AlertCircle, Info, MessageSquare, Plus, SendHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ModalBackdrop } from '../common/ModalBackdrop.jsx';
import { blockUnsavedDismissal } from '../../utils/unsavedChanges.js';

import { useAuth } from "../../context/AuthContext.jsx";
import {
  getDispute,
  getDisputeEvidence,
  getDisputeHistory,
  getDisputeMessages,
  sendDisputeMessage,
  transitionDispute
} from "../../services/api.js";
import {
  disputeIssueLabel,
  disputeStatusLabel
} from "../../utils/disputes.js";
import { isIssueHandler, issueStatusOptions } from '../../utils/disputes.js';
import { IssueStaffCollaboration } from './IssueStaffCollaboration.jsx';
import { useIssueMessageReads } from '../../hooks/useIssueMessageReads.js';
import { getAccessToken } from '../../services/tokenStorage.js';
import { acquireRealtimeSocket, releaseRealtimeSocket } from '../../services/socket.js';
import { AdminIssueDetailDates, AdminIssueDetailSummary, AdminIssueTimeline } from './AdminIssueDetailSummary.jsx';
import { IssueHandlerControl } from './IssueHandlerControl.jsx';
import { IssueTeamConfirmDialog } from './IssueTeamConfirmDialog.jsx';
import { IssueStatusConfirmDialog } from './IssueStatusConfirmDialog.jsx';
import { adminIssueCardTitle } from '../../utils/adminDisputes.js';
import { IssueChatMessages } from './IssueChatMessages.jsx';
import { IssueChatAttachment } from './IssueChatAttachment.jsx';
import { IssueChatEmptyState } from './IssueChatEmptyState.jsx';
import { isChatSendKey, useChatScroll, useChatTextarea } from '../../hooks/useChatTextarea.js';
import { mergeIssueChatMessages } from '../../utils/issueChat.js';

const MAX_MESSAGE = 2000;

function StaffConversation({ dispute, onActivity, onMessagesRead, active = true, showHeading = true }) {
  const { user, token } = useAuth();
  const root = useRef(null);
  const textarea = useRef(null);
  const loadRequest = useRef(0);
  const loaded = useRef(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [photos, setPhotos] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const resolved = dispute.status === "RESOLVED";
  const replyNotice = user?.role !== 'GUARD' ? ''
    : dispute.status === 'OPEN' ? 'Start the review before replying to the resident.'
    : !isIssueHandler(dispute, user.user_id) ? 'Guards must be assigned to this issue to reply to the resident.' : '';
  const canReply = !resolved && !replyNotice;
  const canSend = Boolean(draft.trim() || photos.length) && canReply && !isSending;
  useChatTextarea(textarea, draft, active && canReply);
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
    try {
      const all = [];
      let page = 1, pages = 1;
      do {
        const data = await getDisputeMessages(dispute.dispute_id, { page, limit: 100 }, { accessToken: token });
        if (request !== loadRequest.current || getAccessToken() !== token) return;
        all.push(...(data.messages || [])); pages = Number(data.pagination?.total_pages) || 0; page++;
      } while (page <= pages);
      const animate = loaded.current;
      loaded.current = true;
      setMessages(current => mergeIssueChatMessages(current, all, animate));
    } catch (requestError) {
      if (!loaded.current && request === loadRequest.current) setError(requestError.message || "Unable to load the conversation.");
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
      const data = await sendDisputeMessage(dispute.dispute_id, message, { photos });
      setMessages(current => mergeIssueChatMessages(current, [data.dispute_message]));
      setDraft("");
      setPhotos([]);
      onActivity?.();
    } catch (requestError) {
      setError(requestError.message || "Unable to send this message.");
    } finally {
      setIsSending(false);
    }
  }

  return (
    <section ref={root} data-unsaved-busy={isSending} className="staff-dispute-section staff-dispute-conversation" aria-label="Resident chat">
      {showHeading && <div className="staff-dispute-section-title">
        <h3><MessageSquare size={16} /> Resident Chat</h3>
      </div>}

      <div className="issue-chat-history" aria-busy={isLoading}>
      {isLoading ? (
        <div className="staff-conversation-loading"><LoadingSkeleton label="Loading messages" variant="rows" /></div>
      ) : messages.length === 0 ? (
        !error && <IssueChatEmptyState />
      ) : (
        <IssueChatMessages disputeId={dispute.dispute_id} className="staff-conversation-list" messages={messages} viewerId={user?.user_id} residentId={dispute.resident?.user_id} />
      )}
      </div>

      {error && <div className="dispute-message error" role="alert"><AlertCircle size={16} /> {error}</div>}
      {!resolved && replyNotice && <p className="staff-conversation-reply-notice"><Info size={13} aria-hidden="true" /><span>{replyNotice}</span></p>}
      {canReply && (
        <form className="staff-conversation-form" onSubmit={submitMessage}>
          <IssueChatAttachment preview photos={photos} onChange={setPhotos} disabled={isSending} />
          <div className="issue-chat-input issue-staff-composer">
          <IssueChatAttachment icon={Plus} photos={photos} onChange={setPhotos} disabled={isSending} />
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
            <button data-unsaved-save className="issue-chat-send" type="submit" aria-label="Send" title="Send" aria-busy={isSending} disabled={!canSend}>
              <SendHorizontal size={21} aria-hidden="true" />
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

export function StaffDisputeDetailModal({ disputeId, onClose, onChanged, onMessageSent, onMessagesRead, presentation = "modal", initialResolve = false }) {
  const { user } = useAuth();
  const objectUrlsRef = useRef([]);
  const requestRef = useRef(0);
  const detailController = useRef(null);
  const historyRequest = useRef(0);
  const dialogRef = useRef(null);
  const tabPositions = useRef({});
  const drawer = presentation === "drawer";
  const [tab, setTab] = useState("conversation");
  const [isResolving, setIsResolving] = useState(initialResolve);
  const [confirmStatus, setConfirmStatus] = useState(null);
  const [dispute, setDispute] = useState(null);
  const [history, setHistory] = useState(null);
  const [historyError, setHistoryError] = useState(false);
  const [evidence, setEvidence] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    if (!drawer) return;
    const panel = dialogRef.current?.querySelector('.admin-issue-detail-tab-content');
    if (panel) panel.scrollTop = tabPositions.current[tab] || 0;
  }, [drawer, tab]);

  const clearObjectUrls = useCallback(() => {
    objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrlsRef.current = [];
  }, []);

  const loadHistory = useCallback(async (signal) => {
    const request = ++historyRequest.current;
    setHistoryError(false);
    try {
      const result = await getDisputeHistory(disputeId, { signal });
      if (request === historyRequest.current) setHistory(result.history || []);
    } catch {
      if (request === historyRequest.current && !signal?.aborted) setHistoryError(true);
    }
  }, [disputeId]);

  const loadDetail = useCallback(async ({ quiet = false } = {}) => {
    const request = ++requestRef.current;
    detailController.current?.abort();
    const controller = new AbortController();
    detailController.current = controller;
    const { signal } = controller;
    if (!quiet) setIsLoading(true);
    setError("");
    const progressive = import.meta.env.VITE_RENDER_ISSUE_FAST_LOAD === 'true';
    if (progressive) void loadHistory(signal);
    try {
      const [detailData, historyData] = await Promise.all([
        getDispute(disputeId, { signal }),
        progressive ? null : getDisputeHistory(disputeId, { signal })
      ]);
      const nextDispute = detailData.dispute;
      if (request !== requestRef.current) return;
      clearObjectUrls();
      const attachments = nextDispute.evidence || [];
      const loadAttachment = async (item) => {
        let update;
        try {
          const result = await getDisputeEvidence(disputeId, item.evidence_id, { signal });
          if (request !== requestRef.current) return;
          const url = URL.createObjectURL(result.blob);
          objectUrlsRef.current.push(url);
          update = { ...item, url };
        } catch {
          if (request !== requestRef.current) return;
          update = { ...item, unavailable: true };
        }
        return update;
      };
      if (progressive) {
        setDispute(nextDispute);
        setEvidence(attachments);
        for (const item of attachments) void loadAttachment(item).then(update => {
          if (update && request === requestRef.current) {
            setEvidence(current => current.map(photo => photo.evidence_id === item.evidence_id ? update : photo));
          }
        });
      } else {
        const loaded = await Promise.all(attachments.map(loadAttachment));
        if (request !== requestRef.current) return;
        setDispute(nextDispute);
        setHistory(historyData.history || []);
        setEvidence(loaded);
      }
    } catch (requestError) {
      if (request === requestRef.current) setError(requestError.message || "Unable to load this issue.");
    } finally {
      if (request === requestRef.current) setIsLoading(false);
    }
  }, [clearObjectUrls, disputeId, loadHistory]);

  useEffect(() => {
    void loadDetail();
    return () => {
      ++requestRef.current;
      ++historyRequest.current;
      detailController.current?.abort();
      clearObjectUrls();
    };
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
          if (current) void loadHistory();
        }
      } catch { /* Preserve the open draft on temporary refresh errors. */ }
    };
    socket.on('dispute:changed', changed);
    return () => { current = false; socket.off('dispute:changed', changed); releaseRealtimeSocket(); };
  }, [disputeId, loadHistory]);

  const mentionsRead = useCallback(() => {
    onMessagesRead?.();
    void getDispute(disputeId).then(({ dispute: updated }) => {
      setDispute(current => current?.dispute_id === disputeId ? { ...current, unread_staff_mention_count: updated.unread_staff_mention_count } : current);
    }).catch(() => {});
  }, [disputeId, onMessagesRead]);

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
    try {
      await transitionDispute(disputeId, targetStatus, extra);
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

  const options = dispute ? issueStatusOptions(dispute, user) : [];

  function selectDetailTab(value) {
    if (value === tab) return;
    tabPositions.current[tab] = dialogRef.current?.querySelector('.admin-issue-detail-tab-content')?.scrollTop || 0;
    setTab(value);
  }

  function startResolution() {
    setError(''); setIsResolving(true);
  }

  function updateHandling(result) {
    setDispute(result.dispute); setError(''); onChanged?.();
    void loadHistory();
  }

  function requestTransition(option) {
    setError('');
    if (option.status === 'RESOLVED') startResolution();
    else setConfirmStatus(option);
  }

  return createPortal(
    <ModalBackdrop className={`modal-backdrop staff-dispute-modal-backdrop workspace-theme-surface${drawer ? ' admin-dispute-drawer-backdrop' : ''}`} onClose={onClose}>
      <section ref={dialogRef} data-unsaved-busy={isSaving} className={`staff-dispute-modal ${drawer ? 'admin-dispute-drawer' : 'animate-modal'}`} role="dialog" aria-modal="true" aria-labelledby="staff-dispute-title">
        <header className="staff-dispute-modal-header">
          <div>
            <span>{dispute?.dispute_reference || 'ISSUE'}</span>
            <div className={drawer ? 'admin-issue-detail-title' : undefined}>
              <h2 id="staff-dispute-title">{dispute ? drawer ? adminIssueCardTitle(dispute) : disputeIssueLabel(dispute.issue_type) : "Issue Details"}</h2>
              {drawer && dispute && <span className={`dispute-status status-${dispute.status.toLowerCase()}`}>{disputeStatusLabel(dispute.status)}</span>}
            </div>
            {drawer && dispute && <AdminIssueDetailDates dispute={dispute} />}
          </div>
          <button className="issue-detail-close" type="button" aria-label="Close issue details" onClick={() => { if (!blockUnsavedDismissal(dialogRef.current)) onClose(); }}><X size={19} aria-hidden="true" /></button>
        </header>

        {isLoading ? (
          <div className="staff-dispute-modal-state"><LoadingSkeleton label="Loading issue" /></div>
        ) : error && !dispute ? (
          <div className="staff-dispute-modal-state error"><AlertCircle size={24} /><strong>Unable to open issue</strong><span>{error}</span></div>
        ) : dispute ? (
          <>

            <div className="staff-dispute-modal-body">
              {error && <div className="dispute-message error" role="alert">{error}</div>}
              {drawer && <AdminIssueDetailSummary dispute={dispute} evidence={evidence}
                onParcelUpdated={() => { void loadDetail({ quiet: true }); onChanged?.(); }} />}
              <div className={drawer ? 'admin-issue-detail-discussion' : undefined}>
            {drawer && <div className="admin-dispute-detail-tabs" role="tablist" aria-label="Case details">
              {['conversation', 'collaboration', 'activity'].map((value, index, values) => <button type="button" role="tab" key={value}
                id={`case-tab-${value}`} aria-controls="case-detail-panel" aria-selected={tab === value} tabIndex={tab === value ? 0 : -1}
                onClick={() => selectDetailTab(value)} onKeyDown={event => {
                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                  event.preventDefault();
                  const next = event.key === 'Home' ? 0 : event.key === 'End' ? values.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + values.length) % values.length;
                  selectDetailTab(values[next]); document.getElementById(`case-tab-${values[next]}`)?.focus({ preventScroll: true });
                }}>{value === 'conversation' ? 'Resident Chat' : value === 'collaboration' ? <span>Staff Notes{Number(dispute.unread_staff_mention_count) > 0 && <> · {dispute.unread_staff_mention_count}</>}</span> : 'Activity History'}</button>)}
            </div>}

            <div className={drawer ? `admin-issue-detail-tab-content${tab !== 'activity' ? ' is-chat-tab' : ''}` : undefined} id={drawer ? 'case-detail-panel' : undefined} role={drawer ? 'tabpanel' : undefined} tabIndex={drawer ? 0 : undefined} aria-labelledby={drawer ? `case-tab-${tab}` : undefined}>

              <div className="issue-chat-tab" hidden={tab !== 'conversation'}><StaffConversation dispute={dispute} onActivity={onMessageSent} onMessagesRead={onMessagesRead} active={tab === 'conversation'} showHeading={false} /></div>
              <div className="issue-chat-tab" hidden={tab !== 'collaboration'}>
                <IssueStaffCollaboration key={dispute.dispute_id} dispute={dispute} onActivity={onMessageSent} onMentionsRead={mentionsRead} active={tab === 'collaboration'} showHeading={false} /></div>
              {drawer && tab === 'activity' && <>
                {historyError && <div className="dispute-message error" role="alert">Unable to load activity history. <button type="button" className="dispute-secondary-button" onClick={() => void loadHistory()}>Try Again</button></div>}
                {history && <AdminIssueTimeline disputeId={dispute.dispute_id} resident={dispute.resident} history={history} showHeading={false} />}
              </>}
            </div>
            </div>
            </div>

            <footer className="staff-dispute-modal-footer">
              <span>Status updates and responses are recorded in Activity History.</span>
              {drawer && <IssueHandlerControl dispute={dispute} disabled={isSaving || isResolving || Boolean(confirmStatus)} onUpdated={updateHandling} />}
              <div className={drawer ? 'admin-issue-footer-actions' : undefined}>
                {drawer && options.map(option => <button key={option.status} type="button"
                  className={options.length > 1 && option.status === 'ESCALATED' ? 'dispute-secondary-button' : 'dispute-primary-button'}
                  disabled={isSaving || isResolving || Boolean(confirmStatus)} onClick={() => requestTransition(option)}>
                  {option.status === 'IN_REVIEW_GUARD' && user.role === 'ADMIN' ? 'Assign & Start Review' : option.label}
                </button>)}
              </div>
            </footer>
          </>
        ) : null}
      </section>
      {confirmStatus && <IssueStatusConfirmDialog option={confirmStatus} container={dialogRef.current} busy={isSaving} error={error}
        onCancel={() => { if (!isSaving) { setConfirmStatus(null); setError(''); } }} onConfirm={extra => performTransition(confirmStatus.status, extra)} />}
      {isResolving && options.some(option => option.status === 'RESOLVED') && <IssueTeamConfirmDialog action="CLOSE" container={dialogRef.current} busy={isSaving} error={error} onCancel={() => { if (!isSaving) { setIsResolving(false); setError(''); } }} onConfirm={note => {
        if (note) void performTransition('RESOLVED', { resolution_response: note });
      }} />}
    </ModalBackdrop>,
    document.body
  );
}
