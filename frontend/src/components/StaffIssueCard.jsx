import { AtSign, Building2, CalendarDays, CircleHelp, Clock3, MapPin, MessageCircleMore } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { adminIssueCardTitle, issueOpenAge } from '../utils/adminDisputes.js';
import { StaffAvatar } from './StaffAvatar.jsx';
import { formatMalaysiaDate, issueHandlers } from '../utils/disputes.js';
import { parcelRoomLabel } from '../utils/parcelRooms.js';

const count = value => (Number(value) || 0).toLocaleString('en-MY');
const metricCount = value => value == null ? '--' : count(value);

export function Handler({ dispute, maxVisible = 3 }) {
  const handlers = issueHandlers(dispute);
  const extra = handlers.slice(maxVisible);
  const extraNames = extra.map(handler => handler.name || handler.role).join(', ');
  const tooltipId = useId(), tooltipRef = useRef(null);
  const [tooltip, setTooltip] = useState(null), [tooltipPosition, setTooltipPosition] = useState(null);
  function showName(event, name) {
    const bounds = event.currentTarget.getBoundingClientRect();
    setTooltip({ name, left: bounds.left, top: bounds.top, bottom: bounds.bottom });
  }
  useLayoutEffect(() => {
    if (!tooltip || !tooltipRef.current) return;
    const bounds = tooltipRef.current.getBoundingClientRect();
    setTooltipPosition({
      left: Math.max(8, Math.min(tooltip.left, window.innerWidth - bounds.width - 8)),
      top: tooltip.top - bounds.height - 8 >= 8 ? tooltip.top - bounds.height - 8 : tooltip.bottom + 8
    });
  }, [tooltip]);
  useEffect(() => {
    if (!tooltip) return;
    const hide = () => setTooltip(null);
    const keyDown = event => { if (event.key === 'Escape') hide(); };
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    window.addEventListener('blur', hide);
    document.addEventListener('keydown', keyDown);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      window.removeEventListener('blur', hide);
      document.removeEventListener('keydown', keyDown);
    };
  }, [tooltip]);
  const avatarEvents = name => ({
    tabIndex: 0,
    'aria-describedby': tooltip?.name === name ? tooltipId : undefined,
    onMouseEnter: event => showName(event, name), onMouseLeave: () => setTooltip(null),
    onFocus: event => showName(event, name), onBlur: () => setTooltip(null)
  });
  return <span className="issue-handler-group admin-issue-avatar-stack" role="group" aria-label="Handling staff">
    {handlers.length ? <>{handlers.slice(0, maxVisible).map(handler => <span key={handler.user_id} className="admin-case-handler" {...avatarEvents(handler.name || handler.role)} role="img" aria-label={`${handler.name || handler.role}, ${handler.role === 'GUARD' ? 'Guard' : 'Admin'}`}><i aria-hidden="true"><StaffAvatar person={handler} /></i></span>)}
      {extra.length > 0 && <span className="admin-issue-avatar-more" role="img" {...avatarEvents(extraNames)} aria-label={`${extra.length} more handling staff: ${extraNames}`}>+{extra.length}</span>}</>
      : <span className="admin-issue-avatar-empty" role="img" aria-label="Unassigned" title="No staff assigned"><CircleHelp size={24} strokeWidth={1.75} aria-hidden="true" /></span>}
    {tooltip && createPortal(<span ref={tooltipRef} role="tooltip" id={tooltipId} className="admin-issue-handler-tooltip workspace-theme-surface" style={{ ...tooltipPosition, visibility: tooltipPosition ? 'visible' : 'hidden' }}>{tooltip.name}</span>, document.body)}
  </span>;
}

export function IssueActivity({ dispute, residentFirst = false }) {
  const awaitingReply = dispute.status !== 'RESOLVED' && dispute.resident_awaiting_reply === true;
  const metrics = [
    ...(Number(dispute.staff_mention_count) > 0 ? [{ label: 'Staff notes mentioning you', value: dispute.staff_mention_count, icon: AtSign, kind: 'staff', title: 'Staff notes mentioning you' }] : []),
    { label: 'Resident chat', value: dispute.message_counts?.resident, icon: MessageCircleMore, kind: 'resident', title: awaitingReply ? 'Resident awaiting a reply' : 'Resident conversation', awaitingReply }
  ];
  if (residentFirst) metrics.reverse();
  return <div className="admin-issue-card-metrics">{metrics.map(({ label, value, icon: Icon, kind, title: hint, awaitingReply: waiting }) => <span key={label} className={`admin-issue-card-metric is-${kind}${waiting ? ' is-awaiting-reply' : ''}`} title={`${hint}: ${metricCount(value)}`} aria-label={`${label}: ${metricCount(value)}${waiting ? ', awaiting reply' : ''}`}><span className="admin-issue-metric-symbol" aria-hidden="true"><Icon size={17} />{waiting && <i className="admin-issue-reply-dot" />}</span><strong>{metricCount(value)}</strong></span>)}</div>;
}

export function IssueOpenAge({ age, durationOnly = false }) {
  return <time className={`admin-issue-open-age${age.overdue ? ' is-overdue' : ''}`} dateTime={age.dateTime}
    title={`Reported ${formatMalaysiaDate(age.dateTime, { hour: '2-digit', minute: '2-digit' })}`}>
    {age.overdue && <Clock3 size={12} aria-hidden="true" />}{durationOnly ? age.label : `Open for ${age.label}`}
  </time>;
}

export function StaffIssueCard({ dispute, onOpen, disabled = false, showOpenAge = false, now = Date.now() }) {
  const title = adminIssueCardTitle(dispute);
  const age = issueOpenAge(dispute, now);
  const parcel = dispute.parcel;
  return <article className={`admin-case-card staff-dispute-card admin-issue-card${age?.overdue ? ' is-overdue' : ''}`} role="button" tabIndex={disabled ? -1 : 0} aria-disabled={disabled || undefined}
    aria-label={`Open issue ${dispute.dispute_reference}`} data-dispute-id={dispute.dispute_id} draggable={false}
    onClick={() => { if (!disabled) onOpen(dispute.dispute_id); }}
    onKeyDown={event => { if (!disabled && ['Enter', ' '].includes(event.key)) { event.preventDefault(); onOpen(dispute.dispute_id); } }}
    onDragStart={event => event.preventDefault()}>
    {age && (age.overdue || showOpenAge) && <div className="admin-issue-card-alert"><IssueOpenAge age={age} /></div>}
    <h3 title={title}>{title}</h3>
    <dl className="admin-issue-card-details">
      {parcel?.parcel_room_name?.trim() && <div className="admin-issue-card-room"><dt><MapPin size={12} aria-hidden="true" />Parcel room</dt><dd title={parcelRoomLabel(parcel)}>{parcelRoomLabel(parcel)}</dd></div>}
      <div className="admin-issue-card-unit"><dt><Building2 size={12} aria-hidden="true" />Unit</dt><dd><span className="admin-issue-unit-number" title={dispute.resident?.unit_full_code || parcel?.unit_full_code}>{dispute.resident?.unit_full_code || parcel?.unit_full_code || 'No unit'}</span></dd></div>
      <div className="admin-issue-card-reported"><dt><CalendarDays size={12} aria-hidden="true" />Reported</dt><dd><time dateTime={dispute.created_at} title={`Reported ${formatMalaysiaDate(dispute.created_at, { hour: '2-digit', minute: '2-digit' })}`}>{formatMalaysiaDate(dispute.created_at)}</time></dd></div>
    </dl>
    <footer className="admin-issue-card-footer"><Handler dispute={dispute} /><IssueActivity dispute={dispute} /></footer>
  </article>;
}
