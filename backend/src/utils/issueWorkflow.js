export const ISSUE_WORKFLOW = Object.freeze({
  GUARD: { OPEN: ['IN_REVIEW_GUARD'], IN_REVIEW_GUARD: ['ESCALATED', 'RESOLVED'] },
  ADMIN: { OPEN: ['IN_REVIEW_GUARD'], IN_REVIEW_GUARD: ['ESCALATED'],
    ESCALATED: ['IN_REVIEW_ADMIN'], IN_REVIEW_ADMIN: ['RESOLVED'] }
});

export function canTransitionIssue(role, current, target) {
  return ISSUE_WORKFLOW[role]?.[current]?.includes(target) === true;
}
import { residentIssueStatusLabel } from '../../shared/issueLabels.mjs';


export function residentIssueStatusNotice(current, target) {
  const status = residentIssueStatusLabel(target);
  if (status === residentIssueStatusLabel(current)) return null;
  if (target === 'RESOLVED') return { title: 'Issue closed', message: 'Your issue has been closed.' };
  return { title: 'Issue status changed', message: `Your issue is now ${status}.` };
}
