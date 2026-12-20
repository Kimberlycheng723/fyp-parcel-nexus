import emptyChatArt from '../../assets/issues/empty-chat.png';

export function IssueChatEmptyArt() {
  return <div className="issue-chat-empty-art" aria-hidden="true"><img src={emptyChatArt} alt="" /></div>;
}

export function IssueChatEmptyState({ internal = false }) {
  return <div className="issue-chat-empty illustrated-empty-state">
    <IssueChatEmptyArt />
    <p className="illustrated-empty-title">{internal ? 'No internal notes yet.' : 'No messages from the resident yet.'}</p>
  </div>;
}
