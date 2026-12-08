import { AlertCircle, AtSign, LoaderCircle, LockKeyhole, Plus, SendHorizontal } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { getDisputeMessages, getIssueCollaborationStaff, sendDisputeMessage } from '../services/api.js';
import { getAccessToken } from '../services/tokenStorage.js';
import { acquireRealtimeSocket, releaseRealtimeSocket } from '../services/socket.js';
import { getIssueMentionSearch, splitIssueMentions } from '../utils/issueMentions.js';
import { Spinner } from './Spinner.jsx';
import { IssueChatEmptyState } from './IssueChatEmptyState.jsx';
import { IssueChatMessages } from './IssueChatMessages.jsx';
import { IssueChatAttachment } from './IssueChatAttachment.jsx';
import { isChatSendKey, useChatScroll, useChatTextarea } from '../hooks/useChatTextarea.js';
import { StaffAvatar as ProfileStaffAvatar } from './StaffAvatar.jsx';

function StaffAvatar({ person }) {
  return <span className="issue-staff-avatar" aria-hidden="true"><ProfileStaffAvatar person={person} /></span>;
}

function MentionText({ text, mentions }) {
  return splitIssueMentions(text, mentions).map((part, index) => part.userId
    ? <span className="issue-inline-mention" key={index}>{part.text}</span> : part.text);
}

export function IssueStaffCollaboration({ dispute, onActivity, showHeading = true, active: isActive = true }) {
  const { user, token } = useAuth();
  const id = useId();
  const root = useRef(null);
  const textarea = useRef(null);
  const highlight = useRef(null);
  const picker = useRef(null);
  const mentionCaret = useRef(null);
  const busy = useRef(false);
  const request = useRef(0);
  const [messages, setMessages] = useState([]);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [staffError, setStaffError] = useState('');
  const [staffLoading, setStaffLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState('');
  const [photo, setPhoto] = useState(null);
  const [mentions, setMentions] = useState([]);
  const [search, setSearch] = useState(null);
  const [active, setActive] = useState(0);
  const closed = dispute.status === 'RESOLVED';
  const canSend = Boolean(draft.trim() || photo) && !closed && !sending;
  useChatTextarea(textarea, draft, isActive && !closed);
  useChatScroll(root, messages, isActive, user.user_id);
  const rows = staff.filter(person => !mentions.some(selected => selected.user_id === person.user_id)
    && `${person.name} ${person.role}`.toLowerCase().includes((search?.query || '').toLowerCase()));
  const syncHighlight = useCallback(() => {
    if (!textarea.current || !highlight.current) return;
    highlight.current.style.width = `${textarea.current.clientWidth}px`;
    highlight.current.style.height = `${textarea.current.clientHeight}px`;
    highlight.current.scrollTop = textarea.current.scrollTop;
    highlight.current.scrollLeft = textarea.current.scrollLeft;
  }, []);
  useLayoutEffect(syncHighlight, [syncHighlight, draft, mentions, closed]);
  useLayoutEffect(() => {
    if (mentionCaret.current === null || !textarea.current) return;
    const cursor = mentionCaret.current;
    mentionCaret.current = null;
    textarea.current.focus();
    textarea.current.setSelectionRange(cursor, cursor);
  }, [draft, mentions]);
  useEffect(() => {
    if (!textarea.current) return;
    const observer = new ResizeObserver(syncHighlight);
    observer.observe(textarea.current);
    return () => observer.disconnect();
  }, [syncHighlight, closed]);

  const load = useCallback(async () => {
    const current = ++request.current;
    try {
      const all = [];
      let page = 1, pages = 1;
      do {
        const data = await getDisputeMessages(dispute.dispute_id, { scope: 'staff', page, limit: 100 }, { accessToken: token });
        if (current !== request.current || getAccessToken() !== token) return;
        all.push(...data.messages); pages = Number(data.pagination?.total_pages) || 0; page++;
      } while (page <= pages);
      setMessages(all); setError('');
    } catch (requestError) { if (current === request.current) setError(requestError.message || 'Unable to load staff messages.'); }
    finally { if (current === request.current) setLoading(false); }
  }, [dispute.dispute_id, token]);
  useEffect(() => {
    void load();
    const socket = acquireRealtimeSocket();
    const changed = event => { if (event.dispute_id === dispute.dispute_id) void load(); };
    socket.on('dispute:changed', changed);
    return () => { ++request.current; socket.off('dispute:changed', changed); releaseRealtimeSocket(); };
  }, [load, dispute.dispute_id]);
  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    setStaffError(''); setStaffLoading(true);
    async function loadStaff() {
      try {
        const all = new Map();
        let page = 1, pages = 1;
        do {
          const data = await getIssueCollaborationStaff(page, { accessToken: token, signal: controller.signal });
          if (!current || getAccessToken() !== token) return;
          data.staff.filter(person => ['ADMIN', 'GUARD'].includes(person.role) && person.user_id !== user.user_id)
            .forEach(person => all.set(person.user_id, person));
          pages = Number(data.pagination.total_pages) || 0; page++;
        } while (page <= pages);
        setStaff([...all.values()]);
      } catch { if (current) setStaffError('Staff search is unavailable.'); }
      finally { if (current) setStaffLoading(false); }
    }
    if (!closed) void loadStaff();
    return () => { current = false; controller.abort(); };
  }, [token, user.user_id, retry, closed]);
  useEffect(() => {
    if (!search) return;
    const outside = event => { if (!picker.current?.contains(event.target) && event.target !== textarea.current) setSearch(null); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [search]);
  useEffect(() => { if (search) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' }); }, [active, search, id]);

  function choose(person) {
    const start = search?.start ?? textarea.current.selectionStart;
    const end = search?.end ?? start;
    const inserted = `@${person.name} `;
    if (mentions.length >= 10 || draft.length - (end - start) + inserted.length > 2000) return;
    mentionCaret.current = start + inserted.length;
    setDraft(draft.slice(0, start) + inserted + draft.slice(end));
    setMentions(current => [...current, person]); setSearch(null); setActive(0);
  }
  function mentionKeyDown(event) {
    if (!search) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setSearch(null); }
    else if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); setActive(index => rows.length ? (index + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length : 0); }
    else if (isChatSendKey(event)) { event.preventDefault(); if (!event.repeat && rows[active]) choose(rows[active]); }
    else if (event.key === 'Tab' && event.target === textarea.current) setSearch(null);
  }
  async function submit(event) {
    event.preventDefault();
    if (busy.current || !canSend || getAccessToken() !== token) return;
    busy.current = true; setSending(true); setError(''); setSearch(null);
    try {
      const result = await sendDisputeMessage(dispute.dispute_id, draft.trim(), { internal: true, mentionUserIds: mentions.map(person => person.user_id), photo }, { accessToken: token });
      if (getAccessToken() !== token) return;
      setMessages(current => current.some(message => message.message_id === result.dispute_message.message_id) ? current : [...current, result.dispute_message]);
      setDraft(''); setPhoto(null); setMentions([]); setSearch(null); onActivity?.();
    } catch (requestError) { setError(requestError.message || 'Unable to send staff message.'); }
    finally { busy.current = false; setSending(false); }
  }
  return <section ref={root} data-unsaved-changes={!closed && Boolean(draft || photo)} data-unsaved-busy={sending} className="staff-dispute-section issue-staff-collaboration" aria-label="Internal Notes">
    <div className="staff-dispute-section-title">{showHeading && <h3><LockKeyhole size={16} aria-hidden="true" />Internal Notes</h3>}<span>Staff only</span></div>
    <div className="issue-chat-history" aria-busy={loading}>
    {loading ? <div className="staff-conversation-loading"><Spinner label="Loading staff messages..." /></div> : messages.length ? (
      <IssueChatMessages disputeId={dispute.dispute_id} className="staff-conversation-list" messages={messages} viewerId={user.user_id}
        renderBody={message => <MentionText text={message.message} mentions={message.mentions} />} />
    ) : !error && <IssueChatEmptyState internal />}
    </div>
    {error && <div className="dispute-message error" role="alert"><AlertCircle size={16} /><span>{error}</span><button type="button" onClick={() => void load()}>Reload</button></div>}
    {closed ? <p className="staff-conversation-readonly">This issue is closed. Internal Notes are read-only.</p> : <form className="staff-conversation-form" onSubmit={submit}>
      <IssueChatAttachment preview photo={photo} onChange={setPhoto} disabled={sending} />
      <div className="issue-message-editor issue-chat-input issue-staff-composer">
      <IssueChatAttachment icon={Plus} onChange={setPhoto} disabled={sending} />
      <button className="issue-mention-trigger" type="button" aria-label="Mention staff" title="Mention staff" disabled={sending || mentions.length >= 10} onClick={() => {
        const cursor = textarea.current.selectionStart; setSearch({ query: '', start: cursor, end: cursor }); setActive(0);
        requestAnimationFrame(() => picker.current?.querySelector('input')?.focus());
      }}><AtSign size={20} aria-hidden="true" /></button>
      <div className="issue-message-text">
      <div ref={highlight} className="issue-message-highlight" aria-hidden="true"><MentionText text={draft} mentions={mentions} />{'\u200b'}</div>
      <textarea ref={textarea} aria-label="Staff-only message" rows={1} maxLength={2000} value={draft} readOnly={sending}
        aria-controls={search ? `${id}-mentions` : undefined} aria-expanded={Boolean(search)}
        aria-activedescendant={search && rows[active] ? `${id}-${active}` : undefined}
        placeholder="@ staff to notify them"
        onChange={event => {
          const text = event.target.value, cursor = event.target.selectionStart;
          setDraft(text); setActive(0);
          setSearch(getIssueMentionSearch(text, cursor, mentions));
        }} onKeyDown={event => {
          if (search) { mentionKeyDown(event); return; }
          if (!isChatSendKey(event)) return;
          event.preventDefault();
          if (!event.repeat && canSend) event.currentTarget.form?.requestSubmit();
        }} onScroll={syncHighlight} />
      </div>
      <button data-unsaved-save className="issue-chat-send" type="submit" aria-label={sending ? 'Sending...' : 'Send'} title="Send" aria-busy={sending} disabled={!canSend}>{sending ? <LoaderCircle size={21} aria-hidden="true" /> : <SendHorizontal size={21} aria-hidden="true" />}</button>
      </div>
      {search && <section ref={picker} className="issue-mention-picker" aria-label="Mention staff">
        <input role="combobox" aria-label="Find staff to mention" aria-expanded="true" aria-controls={`${id}-mentions`} aria-autocomplete="list" aria-activedescendant={rows[active] ? `${id}-${active}` : undefined} placeholder="Search staff name or role" value={search.query} onKeyDown={mentionKeyDown} onChange={event => { setSearch(current => ({ ...current, query: event.target.value })); setActive(0); }} />
        <div id={`${id}-mentions`} role="listbox" aria-label="Staff members">
          {rows.map((person, index) => <button id={`${id}-${index}`} key={person.user_id} role="option" aria-selected={active === index} type="button" tabIndex={-1}
            onPointerMove={() => setActive(index)} onMouseDown={event => event.preventDefault()} onClick={() => choose(person)}><StaffAvatar person={person} /><span className="issue-mention-person"><span>{person.name}</span><small>{person.role === 'GUARD' ? 'Guard' : 'Admin'}</small></span></button>)}
          {staffLoading ? <p role="status">Loading staff...</p> : !rows.length && <p>No matching staff.</p>}
        </div>
        {staffError && <p role="alert">{staffError} <button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button></p>}
      </section>}
    </form>}
  </section>;
}
