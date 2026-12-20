import { formatMalaysiaDate } from '../../utils/disputes.js';

const RESOLUTION_DATE = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', year: 'numeric'
});

export function ResidentIssueResolution({ message }) {
  const date = new Date(message.created_at || NaN);
  const parts = Number.isNaN(date.getTime()) ? null : Object.fromEntries(
    RESOLUTION_DATE.formatToParts(date).map(({ type, value }) => [type, value])
  );
  return <li className="resident-issue-resolution issue-resolution-message">
    <div className="issue-resolution-message-title">
      <strong>{parts ? <>Closed on <time dateTime={message.created_at}>{parts.day} {parts.month} {parts.year}</time></> : 'Issue closed'}</strong>
    </div>
    <p>{message.message}</p>
  </li>;
}

export function IssueResolutionMessage({ message, timeLabel, children }) {
  const role = message.sender.role === 'STAFF' ? 'Staff' : message.sender.role === 'GUARD' ? 'Guard' : 'Admin';
  return <li className="issue-resolution-message">
    <div className="issue-resolution-message-title"><strong>Issue Resolved</strong></div>
    <div className="issue-resolution-message-author">{message.sender.role === 'STAFF' ? 'Staff' : `${message.sender.name || role} (${role})`}</div>
    <p>{message.message}</p>
    <time dateTime={message.created_at}>{timeLabel ?? formatMalaysiaDate(message.created_at, { hour: '2-digit', minute: '2-digit' })}</time>
    {children}
  </li>;
}
