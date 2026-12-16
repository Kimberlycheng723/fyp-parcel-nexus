import { issueOpenAge } from './adminDisputes.js';
import { disputeIssueLabel, disputeStatusLabel, issueHandlers } from './disputes.js';
import { csvCell, csvMalaysiaDateTime as date } from './csv.js';
import { issueParcelStatusLabel } from './parcelStatusCopy.js';

export function issuesCsv(issues, now = Date.now()) {
  const rows = [['Issue ID', 'Issue category', 'Tracking number', 'Courier', 'Parcel room', 'Unit', 'Parcel status',
    'Reported', 'Last activity', 'Closed', 'Time open', 'Issue status', 'Handlers']];
  for (const issue of issues) {
    const tracking = issue.parcel?.tracking_number;
    const courier = issue.parcel?.courier_name;
    const category = disputeIssueLabel(issue.issue_type);
    const summary = issue.issue_type === 'OTHER' && issue.summary?.trim();
    const notRegistered = issue.issue_type === 'PARCEL_NOT_IN_SYSTEM' && !issue.parcel?.parcel_id;
    rows.push([
      issue.dispute_reference,
      summary ? `${category}: ${summary}` : category,
      tracking && tracking !== 'Not provided' ? tracking : issue.reported_tracking_number,
      courier && courier !== 'Not provided' ? courier : issue.reported_courier_name,
      notRegistered ? '' : issue.parcel?.parcel_room_name?.trim(),
      issue.resident?.unit_full_code || issue.parcel?.unit_full_code || 'No unit',
      notRegistered ? 'Not registered' : issueParcelStatusLabel(issue.parcel, now),
      date(issue.created_at),
      date(issue.latest_activity_at || issue.updated_at),
      issue.status === 'RESOLVED' ? date(issue.resolved_at) : '',
      issueOpenAge(issue, now, { includeClosed: true })?.label,
      disputeStatusLabel(issue.status),
      issueHandlers(issue).map(person => person.name).filter(Boolean).join(', ') || 'Unassigned'
    ]);
  }
  return '\uFEFF' + rows.map(row => row.map(value => csvCell(value, { quote: true })).join(',')).join('\r\n');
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
