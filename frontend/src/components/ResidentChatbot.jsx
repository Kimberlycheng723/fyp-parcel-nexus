import { AlertCircle, Plus, RefreshCw, SendHorizontal, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Spinner } from "./Spinner.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { getChatbotAvailability, getDisputes, getResidentParcels, sendChatbotMessage } from "../services/api.js";
import { acquireRealtimeSocket, releaseRealtimeSocket } from '../services/socket.js';
import { getAccessToken } from '../services/tokenStorage.js';
import { buildChatbotHistory, chatbotErrorState, chatbotQuestionKind, CHATBOT_LIMITS, CHATBOT_QUESTIONS, formatChatbotIssues, formatChatbotParcels } from "../utils/chatbot.js";
import { DISPUTE_ISSUE_TYPES } from '../utils/disputes.js';
import { completeChatEntrance } from '../utils/issueChat.js';
import { navigate } from '../utils/navigation.js';
import { IssueParcelSearch } from './IssueParcelSearch.jsx';
import { topModalLayer } from '../utils/modalBehavior.js';
import robotStates from '../assets/parcel-assistant-states.png';
import holdingRobot from '../assets/parcel-assistant-holding.png';
import waitingParcels from '../assets/dashboard/resident-parcel-stack-waiting.png';
import overdueParcels from '../assets/dashboard/resident-parcel-stack-clock.png';
import issueUpdates from '../assets/issues/other-v2.png';
import issueReport from '../assets/issues/unrecognized-collection-v2.png';
import { RobotPetCanvas } from './RobotPetCanvas.jsx';

const ROBOT_FRAMES = { idle: [0, 0], thinking: [1, 0], replying: [0, 1] };
const FULL_PAGE_CHAT = '(max-width: 599px), (max-height: 500px) and (hover: none) and (pointer: coarse)';
function chatViewport() {
  const visual = window.visualViewport;
  return {
    width: window.innerWidth, height: window.innerHeight,
    fullPage: window.matchMedia(FULL_PAGE_CHAT).matches,
    visibleHeight: visual?.scale === 1 ? visual.height : undefined,
    visibleTop: visual?.scale === 1 ? visual.offsetTop : undefined
  };
}
function AssistantRobot({ className = '', expression = 'idle' }) {
  const holding = expression === 'holding' || expression === 'flying';
  const [column, row] = ROBOT_FRAMES[expression] || ROBOT_FRAMES.idle;
  return <span className={`parcel-assistant-robot ${className}${holding ? ' is-seated' : ''}`} aria-hidden="true">
    <span className="pet-base-frame"><img data-expression={!holding ? expression : undefined} src={robotStates} alt="" draggable="false"
      style={{ transform: `translate(${column * -50}%, ${row * -50}%)` }} /></span>
    <img className="pet-seated-frame" data-expression={holding ? expression : undefined} src={holdingRobot} alt="" draggable="false" />
  </span>;
}

const SUGGESTIONS = [
  { illustration: waitingParcels, question: CHATBOT_QUESTIONS.waiting },
  { illustration: overdueParcels, question: CHATBOT_QUESTIONS.overdue },
  { illustration: issueUpdates, question: CHATBOT_QUESTIONS.issues, blueAccents: true },
  { illustration: issueReport, question: CHATBOT_QUESTIONS.report, blueAccents: true }
];

function ChatbotReplyText({ content }) {
  const blocks = [];
  for (const line of content.split('\n').map(line => line.trim()).filter(Boolean)) {
    const match = /^(?:([-*])|(\d+)\.)\s+(.+)$/.exec(line);
    const tag = !match ? 'p' : match[1] ? 'ul' : 'ol';
    if (tag !== 'p' && blocks.at(-1)?.tag === tag) blocks.at(-1).items.push(match[3]);
    else blocks.push({ tag, items: [match?.[3] ?? line], start: match?.[2] });
  }
  return blocks.map(({ tag: Tag, items, start }, index) => Tag === 'p' ? <p key={index}>{items[0]}</p>
    : <Tag key={index} start={start ? Number(start) : undefined}>{items.map((item, row) => <li key={row}>{item}</li>)}</Tag>);
}

function ChatbotIssueGuide({ onOpen }) {
  const issueTypeId = useId();
  const typeSelect = useRef(null);
  const [parcel, setParcel] = useState(null);
  const [unlisted, setUnlisted] = useState(false);
  const [tracking, setTracking] = useState('');
  const [step, setStep] = useState(1);
  const [issueType, setIssueType] = useState('');
  const types = DISPUTE_ISSUE_TYPES.filter(type => parcel ? type.value !== 'PARCEL_NOT_IN_SYSTEM'
    : ['PARCEL_NOT_IN_SYSTEM', 'OTHER'].includes(type.value));
  useEffect(() => { if (step === 2) typeSelect.current?.focus(); }, [step]);

  return <div className="chatbot-report-guide">
    {step === 1 ? <>
      <ol><li>Pick the parcel.</li></ol>
      {!unlisted && <IssueParcelSearch value={parcel} onChange={setParcel} onSearchChange={setTracking}
        onNotFound={value => { setTracking(value); setParcel(null); setUnlisted(true); }} searchText={tracking} />}
      <label className="chatbot-unlisted-parcel"><input type="checkbox" checked={unlisted} onChange={event => {
        setUnlisted(event.target.checked); setParcel(null);
      }} /> Parcel isn't listed or doesn't apply</label>
      <button type="button" className="chatbot-reply-action" disabled={!parcel && !unlisted} onClick={() => setStep(2)}>Continue</button>
    </> : <>
      <ol start={2}><li>Pick the problem.</li><li>Review and submit your report on the form.</li></ol>
      <label htmlFor={issueTypeId}>Issue category</label>
      <select id={issueTypeId} ref={typeSelect} value={issueType} onChange={event => setIssueType(event.target.value)}>
        <option value="">Select an issue category</option>
        {types.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}
      </select>
      <button type="button" className="chatbot-reply-action" disabled={!issueType} onClick={() => onOpen({ parcel, issueType, trackingNumber: tracking.trim() })}>Open Report Form</button>
    </>}
  </div>;
}

export function ResidentChatbot() {
  const { user, isCheckingSession } = useAuth();
  if (isCheckingSession || user?.role !== 'RESIDENT') return null;
  return <ResidentAssistantAvailability key={user.user_id} />;
}

function ResidentAssistantAvailability() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let revision = 0;
    const controller = new AbortController();
    async function refresh() {
      const request = ++revision;
      try {
        const result = await getChatbotAvailability({ signal: controller.signal });
        if (!controller.signal.aborted && request === revision) setEnabled(result.enabled === true);
      } catch { if (!controller.signal.aborted && request === revision) setEnabled(false); }
    }
    function changed(settings) { ++revision; setEnabled(settings.enabled === true); }
    const socket = acquireRealtimeSocket();
    socket.on('assistant:availability-changed', changed);
    socket.on('connect', refresh);
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 30000);
    void refresh();
    return () => {
      controller.abort(); window.clearInterval(timer); window.removeEventListener('focus', refresh);
      socket.off('assistant:availability-changed', changed); socket.off('connect', refresh); releaseRealtimeSocket();
    };
  }, []);
  return enabled ? <ResidentChatbotWindow onDisabled={() => setEnabled(false)} /> : null;
}

function ResidentChatbotWindow({ onDisabled }) {
  const [open, setOpen] = useState(false);
  const [expression, setExpression] = useState('idle');
  const [flying, setFlying] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [position, setPosition] = useState(null);
  const [viewport, setViewport] = useState(chatViewport);
  const [dragging, setDragging] = useState(false);
  const drag = useRef(null), suppressClick = useRef(false);
  const launcher = useRef(null), panel = useRef(null);
  const restoreFocus = useRef(false);
  const fullPage = open && viewport.fullPage;
  const petSize = 96, edge = 12;
  const petExpression = expression === 'idle'
    ? hovered && !dragging ? 'holding' : flying ? 'flying' : 'idle'
    : expression;
  useEffect(() => {
    setFlying(false);
    if (expression !== 'idle' || open || dragging) return;
    let landing;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      setFlying(true);
      landing = window.setTimeout(() => setFlying(false), 2600);
    }, 18000);
    return () => { window.clearInterval(timer); window.clearTimeout(landing); };
  }, [expression, open, dragging]);
  function clampPosition(point) {
    return {
      x: Math.max(edge, Math.min(point.x, window.innerWidth - petSize - edge)),
      y: Math.max(edge, Math.min(point.y, window.innerHeight - petSize - edge))
    };
  }
  useEffect(() => {
    function resize() {
      setViewport(chatViewport());
      setPosition(current => current ? clampPosition(current) : null);
    }
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('scroll', resize);
    return () => {
      window.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('scroll', resize);
    };
  }, []);
  function startDrag(event) {
    if (event.button !== 0) return;
    const box = launcher.current.getBoundingClientRect();
    drag.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: box.x, y: box.y, moved: false };
    suppressClick.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function moveDrag(event) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const dx = event.clientX - current.startX, dy = event.clientY - current.startY;
    if (!current.moved && Math.hypot(dx, dy) < 5) return;
    current.moved = true;
    suppressClick.current = true;
    setDragging(true);
    setPosition(clampPosition({ x: current.x + dx, y: current.y + dy }));
  }
  function endDrag(event) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  const point = position || { x: viewport.width - petSize - 20, y: viewport.height - petSize - 20 };
  const panelWidth = Math.min(384, viewport.width - 24);
  const spaceAbove = Math.max(0, point.y - edge - 8);
  const spaceBelow = Math.max(0, viewport.height - point.y - petSize - edge - 8);
  const panelHeight = Math.min(540, Math.max(spaceAbove, spaceBelow));
  const panelLeft = Math.max(edge, Math.min(point.x + petSize - panelWidth, viewport.width - panelWidth - edge));
  const panelTop = spaceAbove >= spaceBelow ? point.y - panelHeight - 8 : point.y + petSize + 8;
  useEffect(() => {
    function openRequested() {
      const url = new URL(window.location.href);
      if (url.searchParams.get('chatbot') !== 'open') return;
      setOpen(true);
      url.searchParams.delete('chatbot');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }
    openRequested();
    window.addEventListener('popstate', openRequested);
    return () => window.removeEventListener('popstate', openRequested);
  }, []);
  useEffect(() => {
    if (open) {
      if (window.matchMedia(FULL_PAGE_CHAT).matches) panel.current?.focus({ preventScroll: true });
      else panel.current?.querySelector('textarea')?.focus();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      launcher.current?.focus({ preventScroll: true });
    }
  }, [open]);
  useEffect(() => {
    if (!fullPage) return;
    const shell = document.querySelector('.parcel-workspace-shell');
    const wasInert = shell?.inert;
    if (shell) shell.inert = true;
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });
    return () => { if (shell) shell.inert = wasInert; };
  }, [fullPage]);
  function close() { restoreFocus.current = true; setOpen(false); }
  return <aside data-pet-expression={petExpression} className={`workspace-theme-surface resident-chatbot-widget${dragging ? ' is-dragging' : ''}${fullPage ? ' is-full-page' : ''}`}
    style={position ? { left: position.x, top: position.y, right: 'auto', bottom: 'auto' } : undefined}>
    <div ref={panel} id="resident-chatbot-panel" className="resident-chatbot-panel" role="dialog" aria-label="AI Assistant"
      aria-modal={fullPage || undefined} tabIndex={-1} hidden={!open}
      style={fullPage ? { top: viewport.visibleTop, height: viewport.visibleHeight }
        : { position: 'fixed', left: panelLeft, top: panelTop, width: panelWidth, height: panelHeight }}
      onKeyDown={event => { if (event.key === 'Escape' && !topModalLayer()) { event.stopPropagation(); close(); } }}>
      <ChatbotConversation fullPage={fullPage} onClose={close} onExpressionChange={setExpression} onDisabled={onDisabled} />
    </div>
    <button ref={launcher} className="resident-chatbot-launcher" type="button" title="AI Assistant — drag to move" inert={fullPage}
      onPointerEnter={event => { if (event.pointerType !== 'touch') setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)} onBlur={() => setHovered(false)}
      onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={() => { drag.current = null; setDragging(false); }}
      onKeyDown={event => {
        const direction = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[event.key];
        if (!direction) return;
        event.preventDefault();
        const box = launcher.current.getBoundingClientRect();
        setPosition(clampPosition({ x: box.x + direction[0], y: box.y + direction[1] }));
      }}
      aria-label="Open AI Assistant" aria-expanded={open} aria-controls="resident-chatbot-panel" onClick={() => {
        if (suppressClick.current) { suppressClick.current = false; return; }
        if (!open && !position) {
          const box = launcher.current.getBoundingClientRect();
          setPosition(clampPosition({ x: box.x, y: box.y }));
        }
        setOpen(current => !current);
      }}><RobotPetCanvas expression={petExpression} fallback={<AssistantRobot expression={petExpression} />} />
      <span className="resident-chatbot-launcher-label">AI Assistant</span></button>
  </aside>;
}

function ChatbotConversation({ fullPage, onClose, onExpressionChange, onDisabled }) {
  const { user, token } = useAuth();
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState(null);
  const [failedRequest, setFailedRequest] = useState(null);
  const [isDenied, setIsDenied] = useState(false);
  const [retryUntil, setRetryUntil] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const activeRequest = useRef(null);
  const nextMessageId = useRef(0);
  const transcriptRef = useRef(null);
  const inputRef = useRef(null);
  const expression = isSending ? 'thinking' : messages.at(-1)?.role === 'assistant' ? 'replying' : 'idle';
  useEffect(() => {
    onExpressionChange(expression);
    if (expression !== 'replying') return;
    const timer = window.setTimeout(() => onExpressionChange('idle'), 4500);
    return () => window.clearTimeout(timer);
  }, [expression, messages, onExpressionChange]);

  useEffect(() => () => {
    activeRequest.current?.controller.abort();
    activeRequest.current = null;
  }, []);

  useEffect(() => {
    if (transcriptRef.current) transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
  }, [messages, isSending, error]);

  useEffect(() => {
    function updateCountdown() {
      setRemainingSeconds(Math.max(0, Math.ceil((retryUntil - Date.now()) / 1000)));
    }
    updateCountdown();
    if (retryUntil <= Date.now()) return undefined;
    const interval = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(interval);
  }, [retryUntil]);

  function startNewConversation() {
    activeRequest.current?.controller.abort();
    activeRequest.current = null;
    setMessages([]);
    setDraft("");
    setFailedRequest(null);
    setError(isDenied ? { message: "Your account does not have access to AI Chatbot.", retryable: false } : null);
    setIsSending(false);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  async function submitMessage(question = draft, retry = null) {
    const message = question.trim();
    if (activeRequest.current || isDenied || Date.now() < retryUntil || !message) return;
    if (question.length > CHATBOT_LIMITS.message) {
      setError({ message: "Please keep your message within 2000 characters.", retryable: false });
      return;
    }
    const userMessageId = retry?.userMessageId ?? ++nextMessageId.current;
    const history = retry?.history ?? buildChatbotHistory(messages, message);
    const attempt = { controller: new AbortController(), timedOut: false };
    activeRequest.current = attempt;
    setIsSending(true);
    setError(null);
    setFailedRequest(null);
    setDraft("");
    if (retry) {
      setMessages((current) => current.map((item) => item.id === userMessageId ? { ...item, status: "pending" } : item));
    } else {
      setMessages((current) => [...current, { id: userMessageId, role: "user", content: message, status: "pending" }]
        .slice(-CHATBOT_LIMITS.displayedMessages));
    }
    const timeout = window.setTimeout(() => {
      attempt.timedOut = true;
      attempt.controller.abort();
    }, CHATBOT_LIMITS.requestTimeoutMs);
    try {
      const options = { signal: attempt.controller.signal, accessToken: token };
      // Suggestions use resident APIs too, so check availability before every action.
      if (!(await getChatbotAvailability(options)).enabled) { onDisabled(); return; }
      const kind = chatbotQuestionKind(message);
      const { reply, action } = kind === 'report' ? { reply: "Let's get your issue report ready.", action: 'report' }
        : kind === 'waiting' || kind === 'overdue' ? formatChatbotParcels(kind, await getResidentParcels({ limit: 5 }, options))
        : kind === 'issues' ? formatChatbotIssues(await getDisputes({ sort: 'UNREAD_FIRST', limit: 5 }, options))
        : await sendChatbotMessage({ message, history }, options);
      if (activeRequest.current !== attempt || (token && getAccessToken() !== token)) return;
      const replyId = ++nextMessageId.current;
      setMessages((current) => [...current.map((item) => item.id === userMessageId ? { ...item, status: "answered" } : item),
        { id: replyId, role: "assistant", content: reply, action, status: "received" }].slice(-CHATBOT_LIMITS.displayedMessages));
    } catch (requestError) {
      if (requestError.code === 'CHATBOT_DISABLED') { onDisabled(); return; }
      if (activeRequest.current !== attempt) return;
      const state = chatbotErrorState(attempt.timedOut ? { status: 504 } : requestError);
      setMessages((current) => current.map((item) => item.id === userMessageId ? { ...item, status: "failed" } : item));
      setError(state);
      setIsDenied(Boolean(state.denied));
      setFailedRequest({ message, history, userMessageId });
      setDraft(message);
      if (state.retryAfter) setRetryUntil(Date.now() + state.retryAfter * 1000);
    } finally {
      window.clearTimeout(timeout);
      if (activeRequest.current === attempt) {
        activeRequest.current = null;
        setIsSending(false);
        window.requestAnimationFrame(() => inputRef.current?.focus());
      }
    }
  }

  function submitDraft(event) {
    event.preventDefault();
    const retry = failedRequest?.message === draft.trim() ? failedRequest : null;
    void submitMessage(draft, retry);
  }

  function handleKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      submitDraft(event);
    }
  }

  const isCoolingDown = remainingSeconds > 0;
  const cannotSend = isSending || isDenied || isCoolingDown || !draft.trim() || draft.length > CHATBOT_LIMITS.message;

  return (
    <section className="chatbot-page" aria-label="AI Chatbot conversation">
      <header className="resident-chatbot-header"><h2>AI Assistant</h2>
      <button className="chatbot-new-button" type="button" onClick={startNewConversation} title="New conversation" aria-label="New Conversation"
        disabled={!messages.length && !draft && !error && !isSending}>
        <Plus size={18} aria-hidden="true" />
      </button>
      <button type="button" title={fullPage ? 'Close AI Assistant' : 'Minimize conversation'} aria-label={fullPage ? 'Close AI Assistant' : 'Minimize conversation'} onClick={onClose}><X size={18} aria-hidden="true" /></button></header>
      <div className="chatbot-surface">
        <div className="chatbot-transcript" ref={transcriptRef} role="log" aria-label="Conversation" aria-live="polite"
          aria-relevant="additions text" tabIndex={0}>
          {messages.length === 0 ? (
            <section className="chatbot-welcome">
              <h2>How can I help?</h2>
              <div className="chatbot-suggestions">
                {SUGGESTIONS.map(({ illustration, question, blueAccents }) => (
                  <button type="button" key={question} onClick={() => void submitMessage(question)}
                    disabled={isSending || isDenied || isCoolingDown}>
                    <img className={blueAccents ? 'chatbot-suggestion-art has-blue-accents' : 'chatbot-suggestion-art'}
                      src={illustration} alt="" width="19" height="19" />
                    <span>{question}</span>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <div className="chatbot-message-list">
              {messages.map((message) => (
                <article className={`chatbot-message ${message.role}`} key={message.id} onAnimationEnd={completeChatEntrance}>
                  <span className="chatbot-sender">{message.role === "user" ? "You" : "AI Assistant"}</span>
                  {message.role === 'assistant' ? <div className="chatbot-message-text chatbot-reply-text">
                    <ChatbotReplyText content={message.content} />
                    {message.action === 'report' && message === messages.at(-1) && <ChatbotIssueGuide onOpen={prefill => {
                      onClose();
                      navigate('/issues/new', { issueReport: { ...prefill, userId: user.user_id } });
                    }} />}
                    {['parcels', 'issues'].includes(message.action) && <button type="button" className="chatbot-reply-action" onClick={() => {
                      onClose();
                      navigate(message.action === 'parcels' ? '/dashboard' : '/issues');
                    }}>{message.action === 'parcels' ? 'View My Parcels' : 'View My Issues'}</button>}
                  </div> : <p className="chatbot-message-text">{message.content}</p>}
                  {message.status === "failed" && <small>No reply received</small>}
                </article>
              ))}
              {isSending && (
                <Spinner label="Thinking..." />
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="chatbot-error" role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{error.message}</span>
            {error.retryable && failedRequest && (
              <button type="button" onClick={() => void submitMessage(failedRequest.message, failedRequest)}
                disabled={isSending || isCoolingDown || isDenied}>
                <RefreshCw size={15} /> Retry
              </button>
            )}
          </div>
        )}

        <form className="chatbot-composer" onSubmit={submitDraft}>
          <div className="dispute-conversation-form">
            <div className="resident-chat-composer-row">
              <textarea id="chatbot-message-input" ref={inputRef} value={draft} onChange={(event) => setDraft(event.target.value)}
                onKeyDown={handleKeyDown} maxLength={CHATBOT_LIMITS.message} rows={1} disabled={isSending || isDenied}
                placeholder="Write a message..." aria-label="Your message" aria-describedby={isCoolingDown ? "chatbot-input-status" : undefined} />
              <button className="issue-chat-send" type="submit" title="Send message" aria-label="Send message" disabled={cannotSend}>
                <SendHorizontal size={21} aria-hidden="true" />
              </button>
            </div>
          </div>
          {isCoolingDown && <p className="chatbot-composer-meta" id="chatbot-input-status" role="status">Please wait {remainingSeconds}s before trying again.</p>}
        </form>
      </div>
    </section>
  );
}
