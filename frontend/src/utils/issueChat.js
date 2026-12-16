export function mergeIssueChatMessages(current, incoming, animate = true) {
  const messages = new Map(current.map(message => [message.message_id, message]));
  for (const message of incoming) {
    const previous = messages.get(message.message_id);
    messages.set(message.message_id, { ...message, animateIn: previous?.animateIn ?? animate });
  }
  return [...messages.values()].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
    || a.message_id.localeCompare(b.message_id));
}

export function completeChatEntrance(event) {
  if (event.target === event.currentTarget && event.animationName === 'issue-chat-enter') {
    event.currentTarget.dataset.entranceComplete = 'true';
  }
}
