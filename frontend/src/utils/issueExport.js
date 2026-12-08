import { adminIssueCardTitle, issueOpenAge } from './adminDisputes.js';
import { disputeStatusLabel, formatMalaysiaDate, issueHandlers } from './disputes.js';

function csvCell(value) {
  let text = String(value ?? '');
  // Treat user-entered values as text, never spreadsheet formulas.
  if (/^\s*[=+\-@]|^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function issuesCsv(issues, now = Date.now()) {
  const rows = [['Issue ID', 'Issue category', 'Status', 'Parcel room', 'Unit', 'Reported', 'Open for', 'Handler', 'Resident messages', 'Staff mentions']];
  for (const issue of issues) {
    rows.push([
      issue.dispute_reference,
      adminIssueCardTitle(issue),
      disputeStatusLabel(issue.status),
      issue.parcel?.parcel_room_name?.trim() || '\u2014',
      issue.resident?.unit_full_code || issue.parcel?.unit_full_code || 'No unit',
      formatMalaysiaDate(issue.created_at, { hour: '2-digit', minute: '2-digit', hour12: false }),
      issueOpenAge(issue, now)?.label || '\u2014',
      issueHandlers(issue).map(person => person.name).filter(Boolean).join(' / ') || 'Unassigned',
      issue.message_counts?.resident || 0,
      issue.staff_mention_count || 0
    ]);
  }
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n');
}

export async function loadIssueExport(filters, statuses, getPage, signal) {
  const issues = [], seen = new Set();
  for (const status of statuses) {
    let page = 1, totalPages = 1;
    do {
      signal.throwIfAborted();
      const data = await getPage({ ...filters, status, page, limit: 100 }, { signal });
      for (const issue of data.disputes || []) {
        if (!seen.has(issue.dispute_id)) { seen.add(issue.dispute_id); issues.push(issue); }
      }
      totalPages = data.pagination?.total_pages || 0;
      page += 1;
    } while (page <= totalPages);
  }
  signal.throwIfAborted();
  return issues;
}
