import { DISPUTE_ISSUE_TYPES } from './disputes.js';

export const CHATBOT_QUESTIONS = Object.freeze({
  waiting: 'Which parcels are waiting for me?',
  overdue: 'Do I have any overdue parcels?',
  issues: 'Any updates on my issues?',
  report: 'How do I report an issue?'
});

export const ISSUE_REPORT_STEPS = [
  '## Report an issue',
  "Here's how to let management know what happened.",
  '1. Go to **Issues** and select **Report an Issue**.',
  '2. Choose an issue category. Select the parcel if asked. If the parcel is not listed, choose Parcel not in system and enter the delivery details.',
  '3. Describe what happened and add photos if they help explain the issue.',
  '4. Select **Submit Issue**. You can check for updates on the Issues page.'
].join('\n');

export function chatbotQuestionKind(message) {
  const normalize = text => text.toLowerCase().trim().replace(/[?.!]+$/, '');
  const question = normalize(message);
  if (question === 'help me report an issue') return 'report';
  return Object.keys(CHATBOT_QUESTIONS).find(kind => normalize(CHATBOT_QUESTIONS[kind]) === question);
}

function inlineText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

export function formatChatbotParcels(kind, data) {
  const title = kind === 'overdue' ? 'Overdue parcels' : 'Parcels awaiting collection';
  const parcels = data.items.filter(parcel => kind !== 'overdue' || parcel.is_overdue);
  if (!parcels.length) return { title, reply: kind === 'overdue' ? 'Good news: you have no overdue parcels.' : 'Nothing to pick up right now.' };
  const items = [...parcels].sort((a, b) => Number(Boolean(b.is_overdue)) - Number(Boolean(a.is_overdue))).map(parcel => ({
    id: parcel.parcel_id,
    label: inlineText(parcel.tracking_number) || 'Parcel',
    detail: [inlineText(parcel.courier_name), inlineText(parcel.parcel_room_name)].filter(Boolean).join(' · '),
    status: kind !== 'overdue' && parcel.is_overdue ? 'Overdue' : ''
  }));
  const total = Math.max(items.length, Number(data.pagination?.total) || 0);
  const summary = total > items.length || parcels.some(parcel => parcel.is_overdue) ? ''
    : parcels.length === 1 ? 'Your parcel is ready to pick up. \u{1F4E6}' : 'Your parcels are ready to pick up. \u{1F4E6}';
  return recordReply(title, items, 'parcels', data.pagination, summary);
}

export function formatChatbotIssues(data) {
  const title = 'Latest issue updates';
  if (!data.disputes.length) return { title, reply: "I couldn't find any issue reports for your account." };
  const status = { OPEN: 'Submitted', IN_REVIEW_GUARD: 'In Review', ESCALATED: 'In Review', IN_REVIEW_ADMIN: 'In Review', RESOLVED: 'Closed' };
  const items = [...data.disputes].sort((a, b) => Number(Boolean(b.has_unread_staff_reply)) - Number(Boolean(a.has_unread_staff_reply))).map(issue => {
    const category = DISPUTE_ISSUE_TYPES.find(type => type.value === issue.issue_type)?.label;
    const reply = issue.has_unread_staff_reply ? 'New staff reply' : issue.latest_update?.kind === 'STAFF_REPLY' ? 'Staff replied' : '';
    return {
      id: issue.dispute_id,
      label: inlineText(issue.dispute_reference) || 'Reported issue',
      detail: [category, status[issue.status]].filter(Boolean).join(' · '),
      status: reply
    };
  });
  return recordReply(title, items, 'issues', data.pagination);
}

function recordReply(title, items, action, pagination, summary = '') {
  const page = Number(pagination?.page) || 1;
  const total = Math.max(items.length, Number(pagination?.total) || 0);
  const hasMore = Number(pagination?.total_pages) > page;
  const reply = [title, hasMore ? `Showing ${items.length} of ${total}.` : summary, ...items.map(item => `- ${[item.label, item.detail, item.status].filter(Boolean).join(' · ')}`)]
    .filter(Boolean).join('\n');
  return { reply, title, items, summary, action, page, total, hasMore };
}

// Mirrors the existing Step 16A input contract; displayed replies remain unabridged.
export const CHATBOT_LIMITS = Object.freeze({
  message: 2000,
  historyTurns: 8,
  historyMessage: 1000,
  historyCharacters: 6000,
  replyCharacters: 6000,
  requestBytes: 16384,
  displayedMessages: 80,
  requestTimeoutMs: 45000
});

function contextText(content) {
  return content.trim().slice(0, CHATBOT_LIMITS.historyMessage).replace(/[\uD800-\uDBFF]$/, "");
}

export function buildChatbotHistory(messages, currentMessage = "") {
  const pairs = [];
  for (let index = 0; index < messages.length - 1; index += 1) {
    const question = messages[index];
    const reply = messages[index + 1];
    if (question.role !== "user" || question.status !== "answered"
      || reply.role !== "assistant" || reply.status !== "received") continue;
    const userContent = contextText(question.content);
    const assistantContent = contextText(reply.content);
    if (userContent && assistantContent) {
      pairs.push([{ role: "user", content: userContent }, { role: "assistant", content: assistantContent }]);
    }
  }
  const history = [];
  let characters = 0;
  for (const pair of pairs.reverse()) {
    const length = pair.reduce((sum, turn) => sum + turn.content.length, 0);
    if (history.length + 2 > CHATBOT_LIMITS.historyTurns || characters + length > CHATBOT_LIMITS.historyCharacters) break;
    history.unshift(...pair);
    characters += length;
  }
  // Character limits alone can exceed the JSON body limit with non-ASCII text.
  while (history.length && new TextEncoder().encode(JSON.stringify({ message: currentMessage, history })).length > CHATBOT_LIMITS.requestBytes) {
    history.splice(0, 2);
  }
  return history;
}

export function readChatbotReply(data) {
  if (typeof data?.reply !== "string" || !data.reply.trim() || data.reply.length > CHATBOT_LIMITS.replyCharacters) {
    const error = new Error("The assistant returned an unreadable response. Please try again.");
    error.code = "CHATBOT_INVALID_RESPONSE";
    error.status = 502;
    throw error;
  }
  return data.reply.trim();
}

export function retryAfterSeconds(header, now = Date.now()) {
  if (typeof header !== "string" || !header.trim()) return 10;
  const value = header.trim();
  if (/^\d+$/.test(value)) return Number.isFinite(Number(value)) ? Math.max(1, Number(value)) : 10;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(1, Math.ceil((date - now) / 1000)) : 10;
}

export function chatbotErrorState(error) {
  const status = Number(error?.status);
  if (status === 401) return { message: "Your session has expired. Please sign in again.", retryable: false };
  if (status === 403) return { message: "Your account does not have access to Parcy.", retryable: false, denied: true };
  if (status === 429) return {
    message: "Too many requests. Please wait a moment before trying again.",
    retryable: true, retryAfter: retryAfterSeconds(error.retryAfter)
  };
  if (error?.code === "CHATBOT_INVALID_RESPONSE") return {
    message: "The assistant returned an unreadable response. Please try again.", retryable: true
  };
  if (status === 400 || status === 413) return {
    message: error.code === "INVALID_CHATBOT_INPUT" && typeof error.message === "string" && error.message.length <= 500
      ? error.message : "Please send a shorter message of up to 2000 characters.",
    retryable: false
  };
  if (status === 504) return { message: "The assistant took too long to respond. Please try again.", retryable: true };
  if (status >= 500) return {
    message: "Parcy is temporarily unavailable. Please try again later.", retryable: true
  };
  return { message: "Unable to connect. Please check your connection and try again.", retryable: true };
}
