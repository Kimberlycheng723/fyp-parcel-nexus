import { Check, Sparkle } from 'lucide-react';
import { AuthSuccessDialog } from '../auth/AuthSuccessDialog.jsx';

export function IssueSubmittedDialog({ issue, onView, onBack }) {
  return <AuthSuccessDialog open={Boolean(issue)} title="Issue Submitted!"
    message="Your report has been sent to the Guard team for review."
    reference={issue ? { label: 'Issue ID', value: issue.issue_reference || issue.dispute_reference } : undefined}
    continueLabel="View issue" onContinue={onView} onDismiss={onBack} secondaryLabel="Back to issues"
    className="issue-success-dialog workspace-theme-surface" lockScroll
    artwork={<><span className="issue-success-ring" />
      <span className="issue-success-check"><Check size={48} strokeWidth={3} /></span>
      <span className="issue-success-sparkles">{[0, 1, 2, 3].map(index => <Sparkle key={index} size={12} fill="currentColor" strokeWidth={1} />)}</span></>} />;
}
