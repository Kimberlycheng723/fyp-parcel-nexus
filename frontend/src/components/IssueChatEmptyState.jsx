import { MessageCircle, MessageSquareText } from 'lucide-react';

export function IssueChatEmptyState({ internal = false }) {
  return <div className="issue-chat-empty">
    <div className="issue-chat-empty-art" aria-hidden="true">
      <MessageSquareText className="issue-chat-empty-back" strokeWidth={1.25} />
      <MessageCircle className="issue-chat-empty-front" strokeWidth={1.25} />
    </div>
    <p>{internal ? 'No internal notes yet.' : 'No messages from the resident yet.'}</p>
  </div>;
}
