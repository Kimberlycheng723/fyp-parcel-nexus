import { ImageOff, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getDisputeMessagePhoto } from '../services/api.js';
import { formatMalaysiaDate } from '../utils/disputes.js';
import { IssueResolutionMessage } from './IssueResolutionMessage.jsx';
import { PhotoZoom } from './ParcelDetailSections.jsx';
import { StaffAvatar } from './StaffAvatar.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useProfilePhoto } from '../hooks/useProfilePhoto.js';

const TIME_OPTIONS = { day: undefined, month: undefined, year: undefined, hour: 'numeric', minute: '2-digit', hour12: true };

function ResidentMessageAvatar({ disputeId, person }) {
  const { token } = useAuth();
  const url = useProfilePhoto(person.user_id ? `/issues/${disputeId}/participants/${person.user_id}/photo` : null, person.profile_photo_updated_at, token);
  const [failed, setFailed] = useState('');
  return <span className="shared-staff-avatar" aria-hidden="true">{url && failed !== url ? <img src={url} alt="" onError={() => setFailed(url)} /> : <UserRound size={18} />}</span>;
}

function MessagePhoto({ disputeId, messageId, createdAt, timeLabel }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl;
    getDisputeMessagePhoto(disputeId, messageId, { signal: controller.signal }).then(({ blob }) => {
      if (!controller.signal.aborted) { objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); }
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [disputeId, messageId]);

  return error ? <span className="issue-chat-photo-status"><ImageOff size={16} aria-hidden="true" /> Photo unavailable</span>
    : url ? <>
      <button className="issue-chat-photo" type="button" aria-label="Open message photo" onClick={() => setZoom(true)}>
        <img src={url} alt="Attached photo" onError={() => setError(true)} />
        <time className="issue-chat-photo-time" dateTime={createdAt}>{timeLabel}</time>
      </button>
      {zoom && <PhotoZoom src={url} title="Message photo" onClose={() => setZoom(false)} />}
    </> : <span className="issue-chat-photo-status" role="status">Loading photo...</span>;
}

export function IssueChatMessages({ disputeId, messages, viewerId, residentId, trackStaffReplies = false, className, listRef, renderBody, showSenderNames = true }) {
  const now = Date.now();
  const today = formatMalaysiaDate(now);
  const yesterday = formatMalaysiaDate(now - 86_400_000);
  const days = [];
  for (const item of messages) {
    const date = formatMalaysiaDate(item.created_at);
    if (days.at(-1)?.date !== date) days.push({ date, messages: [] });
    days.at(-1).messages.push(item);
  }

  return <ol ref={listRef} className={className}>
    {days.map(({ date, messages: dayMessages }) => {
      const dayLabel = date === today ? 'Today' : date === yesterday ? 'Yesterday' : date;
      return <li className="issue-chat-day-group" key={dayMessages[0].message_id}>
        <div className="issue-chat-day"><time dateTime={dayMessages[0].created_at}>{dayLabel}</time></div>
        <ol className="issue-chat-day-messages" aria-label={dayLabel}>
          {dayMessages.map(item => {
      const own = item.sender.user_id === viewerId;
      const resident = item.sender.role === 'RESIDENT';
      const timeLabel = formatMalaysiaDate(item.created_at, TIME_OPTIONS);
      const sender = item.sender.name || (item.sender.role === 'STAFF' ? 'Staff' : resident ? 'Resident' : item.sender.role);
      const withSender = !own && showSenderNames;
      const body = <>
        {item.has_photo && <MessagePhoto disputeId={disputeId} messageId={item.message_id} createdAt={item.created_at} timeLabel={timeLabel} />}
        {(!item.has_photo || item.message?.trim()) && <p data-time={item.has_photo ? undefined : timeLabel}>
          <span>{renderBody ? renderBody(item) : item.message}</span>
          {!item.has_photo && <time dateTime={item.created_at}>{timeLabel}</time>}
        </p>}
      </>;

      return item.message_type === 'RESOLUTION' ? <IssueResolutionMessage key={item.message_id} message={item} timeLabel={timeLabel} /> : (
          <li key={item.message_id} className={`issue-chat-bubble ${own ? 'own' : resident ? 'resident' : 'staff'}${item.has_photo ? ' has-photo' : ''}${withSender ? ' with-sender' : ''}`}
            aria-label={own ? 'Your message' : undefined}
            data-resident-message-id={residentId && item.sender.user_id === residentId ? item.message_id : undefined}
            data-staff-reply-id={trackStaffReplies && item.sender.role === 'STAFF' && item.message_type !== 'RESOLUTION' ? item.message_id : undefined}>
            {withSender ? <>
              <span className="issue-chat-sender-avatar">{resident ? <ResidentMessageAvatar disputeId={disputeId} person={item.sender} /> : <StaffAvatar person={item.sender} />}</span>
              <strong className="issue-chat-sender-name">{sender}</strong>
              <div className="issue-chat-sender-content">{body}</div>
            </> : body}
          </li>
        );
          })}
        </ol>
      </li>;
    })}
  </ol>;
}
