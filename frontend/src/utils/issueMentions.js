const wordCharacter = /[\p{L}\p{M}\p{N}_@]/u;

// Only explicitly selected recipients are mentions; ordinary @text stays literal.
export function splitIssueMentions(text, mentions = []) {
  const names = mentions.filter(person => person.name).map(person => ({
    name: `@${person.name}`, userId: person.user_id,
  })).sort((a, b) => b.name.length - a.name.length);
  const parts = [];
  let start = 0;
  for (let index = 0; index < text.length; index++) {
    if (text[index] !== '@' || (index && wordCharacter.test(text[index - 1]))) continue;
    const match = names.find(person => text.startsWith(person.name, index)
      && !wordCharacter.test(text[index + person.name.length] || ''));
    if (!match) continue;
    if (index > start) parts.push({ text: text.slice(start, index) });
    parts.push({ text: match.name, userId: match.userId });
    index += match.name.length - 1;
    start = index + 1;
  }
  if (start < text.length) parts.push({ text: text.slice(start) });
  return parts;
}

export function getIssueMentionSearch(text, cursor, mentions = []) {
  const beforeCursor = text.slice(0, cursor);
  const match = beforeCursor.match(/(?:^|\s)@([^@\n]{0,60})$/);
  if (!match) return null;
  const start = cursor - match[1].length - 1;
  let offset = 0;
  for (const part of splitIssueMentions(beforeCursor, mentions)) {
    if (offset === start && part.userId) return null;
    offset += part.text.length;
  }
  return { query: match[1], start, end: cursor };
}

export function issueStaffInitials(person) {
  return (person.name || person.role || '?').trim().split(/\s+/).slice(0, 2)
    .map(part => [...part][0]).join('').toUpperCase();
}
