import { CheckCircle2 } from 'lucide-react';
import { formatMalaysiaDate } from '../utils/disputes.js';

export function IssueResolutionMessage({ message }) {
  const role = message.sender.role === 'STAFF' ? 'Staff' : message.sender.role === 'GUARD' ? 'Guard' : 'Admin';
  return <li className="issue-resolution-message">
    <div className="issue-resolution-message-title"><CheckCircle2 size={16} aria-hidden="true" /><strong>Issue Resolved</strong></div>
    <div className="issue-resolution-message-author">{message.sender.role === 'STAFF' ? 'Staff' : `${message.sender.name || role} (${role})`}</div>
    <p>{message.message}</p>
    <time dateTime={message.created_at}>{formatMalaysiaDate(message.created_at, { hour: '2-digit', minute: '2-digit' })}</time>
  </li>;
}
