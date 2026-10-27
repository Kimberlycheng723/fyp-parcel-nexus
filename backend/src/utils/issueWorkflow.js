export const ISSUE_WORKFLOW = Object.freeze({
  GUARD: { OPEN: ['IN_REVIEW_GUARD'], IN_REVIEW_GUARD: ['ESCALATED'] },
  ADMIN: { OPEN: ['IN_REVIEW_GUARD'], IN_REVIEW_GUARD: ['ESCALATED'],
    ESCALATED: ['IN_REVIEW_ADMIN'], IN_REVIEW_ADMIN: ['RESOLVED'] }
});

export function canTransitionIssue(role, current, target) {
  return ISSUE_WORKFLOW[role]?.[current]?.includes(target) === true;
}
