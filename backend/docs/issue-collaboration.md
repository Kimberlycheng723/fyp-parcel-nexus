# Issue Handlers, Status And Communication

> Superseded on 26 October 2026 by [Forward-only issue workflow](../../frontend/docs/forward-issue-workflow.md). The equal-handler invitations and backward/reopen rules below are historical. Current additions are immediate, review ownership is recorded, and the five-stage flow is forward-only.

## Equal Handlers

An issue has at most five current slots, shared by accepted handlers and pending
invitations. Only active Guards and Admins are eligible. Accepted handlers have
equal responsibility and are displayed in join order. There is no primary or
supporting handler.

Any active staff member may assign themselves on a nonclosed issue, regardless
of stage, without changing its status. Guards may invite Guards; Admins may
invite Guards or Admins. Inviting someone else requires confirmation. Nobody,
including an Admin, may remove another handler. Each handler may leave themselves
with an optional reason. The final departure makes the issue Unassigned without
changing its workflow status.

Only the sender may cancel an invitation, including when the actor is an Admin.
Recipients may accept or decline; decline reasons are optional. Invitations never
expire with time. Closing an issue or deactivating an invited account invalidates
pending invitations permanently. Reopening/reactivation does not restore them.
Pending invitations appear in bell notifications and separate dashboard cards.

## Workflow Permissions

Status changes and assignment are independent. Accepted Guards may use the
Guard transitions below. Active Admins may use Admin transitions without joining.
The mutation rechecks and locks the actor's active account and current role
before saving, rather than relying only on the earlier authentication check.

| Current status | Guard targets | Admin targets |
| --- | --- | --- |
| New | Guard Reviewing, Closed | Guard Reviewing, Closed |
| Guard Reviewing | New, Escalated, Closed | New, Escalated, Closed |
| Escalated | None | Guard Reviewing, Admin Reviewing |
| Admin Reviewing | None | Escalated, Closed |
| Closed | None | New (Reopen Issue) |

Escalated issues cannot close directly. They must enter Admin Reviewing first.
Only Admins reopen issues. The shared server/frontend workflow matrices are
checked for parity in automated tests. Board dragging uses the same permissions.

Close Issue opens a confirmation dialog with a mandatory resolution note
(1–2000 trimmed characters). Cancel discards the note; there is no independent
resolution drafting feature. Status, resolver attribution, the public marked
resolution message and Activity History are committed atomically. Reopening and
closing again creates a separate resolution cycle. The latest final response is
displayed in issue details and the resident conversation.

## APIs

All routes require authenticated active staff unless stated otherwise. Existing
/api/disputes aliases remain available.

- GET /api/issues/collaboration-staff: paginated active staff directory, without
  unrelated account details. Both roles can mention either staff role.
- GET /api/issues/invitations: the viewer's current pending invitations.
- POST /api/issues/:id/handlers/self: immediate self-assignment or acceptance of
  the viewer's own invitation.
- POST /api/issues/:id/collaborators with user_id: invite another eligible staff member.
- POST /api/issues/:id/collaborators/join: invited recipient accepts.
- POST /api/issues/:id/collaborators/decline with optional reason: recipient declines.
- POST /api/issues/:id/collaborators/:userId/cancel with optional reason: sender cancels.
- POST /api/issues/:id/handlers/leave with optional reason: accepted viewer leaves.
- POST /api/issues/:id/handlers/:userId/remove: retained compatibility endpoint,
  always forbidden; no role can remove another handler.
- PATCH /api/issues/:id/transition: permitted workflow action; closing also requires
  resolution_response.
- GET /api/issues/:id/messages?scope=staff: Internal Notes. The default scope is
  public Resident chat; resident accounts never receive internal notes.
- POST /api/issues/:id/messages: public message, or staff-only
  {message, internal: true, mention_user_ids: [UUID, ...]}. At most ten active
  staff can be mentioned; mentions notify but never assign or invite.
- POST /api/issues/:id/messages/read: acknowledges 1–100 public resident message
  IDs for the authenticated viewer, without changing issue activity.

Message text is limited to 2000 characters. Closed conversations and Internal
Notes are read-only. Unassigned active staff can communicate without becoming
handlers. Untagged internal notes never notify handlers or residents. Resident
replies notify all current accepted handlers; notification content does not expose
private notes. Existing notification preferences and realtime delivery are reused.

Staff responses expose authoritative handlers, current collaborators (accepted
and pending), handler_limit and occupied_handler_slots. Resident responses omit
private membership and message indicator fields. The legacy assigned_handler /
assigned_staff_user_id identifies the earliest accepted member only for compatible
integrations; it is not a primary handler or an authorization source.

## Activity And Dashboards

Record self-assignment, sent/accepted/declined/cancelled invitations, departures,
account invalidations, status changes, escalations, closures and reopenings.
Entries include actor, action, timestamp, subject and optional reason. Account
invalidations are system actions.

My Issues includes all nonclosed stages where the viewer is an accepted handler.
Order by latest meaningful activity ascending. After seven full days without
meaningful activity, show Inactive · N days. There are no inactivity notifications.
Viewing an issue and acknowledging messages never reset inactivity.

## Storage

Deploy migrations 025–028 in order. Migration 028 adds ended membership fields,
structured history actions/reasons and per-closure resolution cycles. Historical
memberships remain recorded rather than deleted. Database triggers enforce the
five-slot limit and invalidate pending invitations on closure and inactive-account
changes. The issue row lock serializes concurrent capacity changes; mutation
services re-read membership after locking. Migration replay is supported.

## Verification

backend/tests/final-issue-handlers.test.js uses a disposable database with the
parcel_nexus_issues_codex_final_handlers_ prefix and FINAL_HANDLERS_INTEGRATION=true.
Never run fixtures against application data. It checks permissions, concurrent
last-slot requests, equal join order, reasons, invitation lifetime/invalidations,
status independence, reopen/reclose cycles, private notes, dashboard ordering
and migration replay.

frontend/tests/final-issue-handlers.browser.mjs mocks APIs and checks Admin/Guard
desktop/mobile light/dark flows, invitation actions, capacity, sender-only
cancellation, leaving, closing/reopening, dashboard invitations and chat composers.
