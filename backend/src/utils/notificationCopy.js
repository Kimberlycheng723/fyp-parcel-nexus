const pushCopy = {
  PARCEL_ARRIVAL: ['Parcel ready for collection', 'Open Parcels for pickup details.'],
  PARCEL_OVERDUE: ['Parcel overdue', 'Please collect your parcel as soon as possible.'],
  LATER_OVERDUE: ['Parcel still awaiting collection', 'Your parcel is still waiting for pickup.'],
  PARCEL_UNIT_CHANGED: ['Parcel assigned to your unit', 'Open Parcels for pickup details.'],
  PREVIOUS_UNIT: ['Parcel reassigned', 'A parcel is no longer assigned to your unit.'],
  PARCEL_ROOM_CHANGED: ['Parcel moved', 'Open Parcels to see the new pickup location.'],
  PARCEL_COLLECTED: ['Parcel collected', 'Open your collection history to see what was collected.'],
  PARCELS_COLLECTED: ['Parcels collected', 'Open your collection history to see what was collected.'],
  COLLECTION_REVERSED: ['Parcel back in your collection list', 'A parcel is pending collection again.'],
  PARCEL_REMOVED: ['Parcel removed', 'A parcel was removed from your unit’s records.'],
  DISPUTE_UPDATED: ['Issue updated', 'Open Issues to see the update.'],
  ISSUE_REPORTED: ['New issue to review', 'Open Issues to review the report.'],
  ISSUE_ON_BEHALF: ['Issue submitted on your behalf', 'Open Issues to see the report.'],
  ISSUE_ASSIGNED: ['Issue assigned to you', 'Open Issues to review your assignment.'],
  ISSUE_HANDLER: ['Added as an issue handler', 'Open Issues to see the assignment.'],
  ISSUE_HANDOVER: ['Investigation handed over to you', 'Open Issues to see the investigation.'],
  ISSUE_TEAM_HANDOVER: ['Issue handed over to you', 'Open Issues to see the assignment.'],
  ISSUE_ESCALATED: ['Issue escalated to Admin', 'Open Issues to review the escalation.'],
  ISSUE_STAFF_REPLY: ['New reply on your issue', 'Open Issues to read the reply.'],
  ISSUE_RESIDENT_REPLY: ['New resident reply', 'Open Issues to read the reply.'],
  ISSUE_MENTION: ['You were mentioned', 'Open Issues to see the mention.'],
  ISSUE_REVIEW: ['Issue in review', 'Your issue is now being reviewed.'],
  ISSUE_CLOSED: ['Issue closed', 'Open Issues to read the resolution.'],
  NEW_DEVICE_SIGN_IN: ['New sign-in to your account', 'If this wasn’t you, review your active sessions.'],
  PASSWORD_CHANGED: ['Your password was changed', 'If this wasn’t you, reset your password.'],
  PASSWORD_RESET_COMPLETED: ['Password reset completed', 'If you didn’t request this, contact management.'],
  ACCOUNT_EMAIL_CHANGED: ['Account email changed', 'If you didn’t make this change, contact management.']
};

export function browserNotificationCopy(type, variant) {
  const [title, body] = (variant && Object.hasOwn(pushCopy, variant) && pushCopy[variant])
    || (Object.hasOwn(pushCopy, type) && pushCopy[type])
    || ['Parcel Nexus', 'You have a new notification.'];
  return { title, body };
}

export function mytDate(value) {
  if (!value || Number.isNaN(new Date(value).getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', year: 'numeric'
  }).format(new Date(value));
}

export function mytTime(value) {
  if (!value || Number.isNaN(new Date(value).getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kuala_Lumpur', hour: 'numeric', minute: '2-digit', hour12: true
  }).format(new Date(value)).replace(/\s+/g, ' ');
}

export function parcelDescription(courier, trackingNumber) {
  return courier ? `parcel from ${courier} (${trackingNumber})` : `parcel (${trackingNumber})`;
}

export function pickupDeadline(value) {
  const date = mytDate(value);
  return date ? ` Please collect it by ${date}.` : '';
}

export function residentIssueReplyMessage(issueReference) {
  return `The management team replied to your issue ${issueReference}.`;
}

export function residentNotificationMessage({ type, title, message }, role) {
  if (role !== 'RESIDENT' || type !== 'DISPUTE_UPDATED') return message;
  const issueReference = /^New reply on (ISS-\d+)$/i.exec(title)?.[1];
  return issueReference ? residentIssueReplyMessage(issueReference) : message;
}
