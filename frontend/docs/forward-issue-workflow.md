# Forward-only issue workflow

Confirmed 26 October 2026. This supersedes the equal-handler invitation workflow and its older test fixtures.

## Stages and permissions

| Current stage | Next action | Who can act |
| --- | --- | --- |
| New | Start review | Active guard (self) or admin (self or an active guard) |
| In review | Escalate Issue | Current guard handler or active admin |
| Escalated | Start investigation | Active admin; becomes the responsible admin |
| Investigation (admin) | Close Issue | Active admin; mandatory resolution note |
| Closed | None | Terminal; no reopening |

All status changes require a confirmation dialog. Stages cannot be skipped or reversed. In particular, this fixed flow does not offer early closure during guard review. Board dragging is disabled. Internal status codes remain unchanged for existing data and integrations.

## Handling team

- Starting review and assigning its reviewer happen in the same transaction.
- The initial reviewer is recorded as `primary_handler_user_id`; their avatar is first. Added handlers follow their join order. The UI does not label people primary or secondary.
- Starting investigation records `investigation_admin_user_id`, adds that admin as a handler, and displays a separate Responsible admin group in the detail footer. Original review ownership is preserved.
- Only current handlers may add people. Secondary handlers have this permission too. Non-handler admins cannot bypass it.
- Guards may add guards; admins may add guards or admins. This retains the existing role boundary between assistance and admin intervention.
- Additions take effect immediately after confirmation and send a bell notification. No invitation, accept, decline, pending state, or dashboard invitation card remains in the active UI.
- The existing five-handler limit remains, including the investigating admin. If all slots are occupied, an existing handler must leave before a new admin can join.
- Staff can leave only themselves while the issue is open. Leaving preserves the workflow stage and review-origin record; it does not promote another handler or reopen an issue. Closed teams are read-only.
- Internal Notes and mentions remain communication only, not assignments. Reads do not reset inactivity.

## Resident privacy

Residents continue to see Submitted, In Review, and Closed. Handler identity, internal notes, team history, and responsible-admin fields are omitted from resident responses. Public staff messages use the generic Staff identity. Staff status notifications to residents do not identify the reviewer or internal staff stage.

## Migration and compatibility

Apply `backend/src/db/migrations/032_forward_issue_workflow.sql` after migration 031. Existing review ownership is backfilled from history and existing handlers. Active pending invitations become accepted handler assignments, once, without changing the workflow stage. Their staff notifications are updated accordingly. Existing closed issues stay closed.

The existing collaborators POST endpoint now adds immediately. Old accept/decline/cancel endpoints return 410; the old invitations listing returns an empty list. The database also rejects backward or skipped status updates.

## Verification

- `backend/tests/forward-issue-workflow.test.js`: transition matrix and isolated HTTP/PostgreSQL checks, including concurrent review claims, five-slot races, role restrictions, anonymous resident responses, and migration repeatability. Integration requires `FORWARD_ISSUES_INTEGRATION=true` and a disposable database named `parcel_nexus_issues_codex_forward_*`.
- `frontend/tests/forward-issue-workflow.browser.mjs`: guard/admin at desktop/mobile sizes and light/dark themes. Covers confirmation cancellation, admin reviewer choice, immediate additions, responsible admin, mandatory resolution, disabled dragging, and terminal closure.
- `frontend/tests/admin-disputes.test.js`: client/server transition parity, handler order, and existing card/date behavior.

Older `final-issue-handlers` suites describe the superseded invitation/equal-handler workflow and are historical rather than the acceptance suite for this change.
