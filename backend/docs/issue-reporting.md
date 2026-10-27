# Issue reporting

## Resident workflow

### Staff reporting on behalf

Admins and Guards have **Report for resident** on their Issues pages. `/issues/new` reuses the resident reporting form, with a required **Who is this issue for?** search above Issue Type. Search accepts a unit number or resident email and requires explicit selection of an active resident with a unit. Options show the existing initials-based profile avatar, unit as the main text and email underneath; uploaded profile photos are not currently supported by Parcel Nexus. All directory pages are loaded through the limited staff-only `/api/issues/report-recipients` endpoint; only resident identification fields are returned, and Guards gain no account-management permissions. Staff accounts, including the signed-in user, cannot be selected or submitted as recipients. Changing residents clears any selected parcel but retains the description and uploaded photos. Staff drafts and their photos are auto-saved under the acting staff user's ID, never the selected resident's ID, through the separate `/api/issues/on-behalf/draft` endpoints. Continue/Start New uses the existing restore/discard interface and affects only that staff user's draft. The first staff field matches the resident form's top inset.

`POST /api/issues/on-behalf` is JWT/Admin/Guard-only and requires a valid `resident_user_id`. It locks the acting staff account/draft and active resident/unit, validates any linked parcel against that unit, reuses normal issue/evidence validation and duplicate-tracking protection, and creates the issue as `OPEN` (New for staff, Submitted for residents). The owner is the selected resident; initial history and audit actor are the actual Admin or Guard, with the correct role in the creation note. Audit metadata includes `reported_on_behalf` and `resident_user_id`. The transaction preserves resident draft content, photos and version while atomically clearing only the acting staff user's draft. Optional `draft_version` checks that staff user's own version; stale versions return a conflict and retain progress. The resident receives one preference-aware, deduplicated submission notification only after submission, not while a staff draft is being written; normal guard/community notification rules remain unchanged. The resident can see their submitted issue and evidence through the usual owner-scoped endpoints; other residents cannot.

`GET /api/issues/on-behalf/eligible-parcels?resident_user_id=...` is Admin/Guard-only and uses the selected active resident's current unit. `/api/issues/couriers` and `/api/issues/tracking-check` allow Resident/Admin/Guard for this form. Resident versions of the parcel lookup and submission endpoints remain Resident-only. Staff parcel-photo previews use the existing staff parcel-details/photo permission path. No schema migration is needed because existing owner, history-actor and audit-actor fields preserve attribution separately.

Manual check: open Admin or Guard Issues, choose **Report for resident**, then search by unit number or resident email in the first field and select a resident. Confirm the avatar, unit-first/email-second display and matching top spacing. Typing without selection must keep submission disabled; searching your staff email must not offer your account. Report a linked issue (only that unit's parcels appear), or choose Other/Parcel Not In System and complete the corresponding fields. Change residents and confirm the old parcel clears while text/photos remain. Leave and reopen: only the same staff account can restore its recipient, text and photos, or discard its own draft after confirmation. Sign in as the resident and verify their own draft is unchanged and no premature notification appears. Submit and confirm the real Issue ID, staff creation event and resident notification; only the staff draft should clear. A resident/Super Admin cannot use the on-behalf endpoints, and no staff account can be the report recipient.

The resident issue list uses **All / Submitted / In Review / Closed** tabs. Stored statuses stay unchanged: `OPEN` displays as Submitted; `IN_REVIEW_GUARD`, `ESCALATED` and `IN_REVIEW_ADMIN` display as In Review; `RESOLVED` displays as Closed. Admin and Guard stages display as **New / Guard Reviewing / Escalated / Admin Reviewing / Closed**. Resident details/history use resident-facing labels; staff boards, filters, drawers, timelines and dashboard labels use staff wording across all design variants. New resident notifications use In Review or Closed. Previous history/audit/notification records are not rewritten. The Close Issue action still performs the existing `RESOLVED` transition, preserving closure permissions, timestamps and read-only conversations.

List search covers Issue/Report ID (including legacy references), registered or reported tracking number, the displayed issue-type name and short summary. Search is case-insensitive and treats `%`, `_` and backslashes literally. Filtering and sorting happen before pagination on the server and remain scoped to `resident_user_id`. Tab counts reflect the active search. Sort options are Newest (default), Oldest, Recently Updated and Oldest Updated; updated sorts use the issue's `updated_at`, while creation sorts use `created_at`, with a stable ID tie-breaker. Staff defaults/search and latest-activity sorting are unchanged. Only resident requests accept the grouped `status=IN_REVIEW` and the new `RECENTLY_UPDATED` / `OLDEST_UPDATED` sorts. Search, status and sort changes reset pagination; cancelled/stale requests cannot replace newer results.

The interface now uses **Issue / Issues**, **Issue ID**, **Report an issue** and **Priority issues** across navigation, resident/staff screens, dashboard alerts, notification preferences, notification display, chatbot guidance and report labels. Issue PDF download filenames also use `issues`.

Residents create reports through `POST /api/issues` (the existing `/api/disputes` alias also works). Parcel selection depends on the issue type:

The resident form at `/issues/new` starts with only the issue-type selector. Each option shows its title and description. After selection, the form reveals the relevant fields:

- The first three types require an explicit choice from an own-unit parcel dropdown. Typing a tracking number searches the existing paginated API; typed text by itself is not a selection. Courier, registration date, parcel room and status autofill as read-only values.
- Parcel Not In System requires tracking, a courier selected from the existing registration list or **Other**, and a valid delivery date. Other turns the same courier dropdown into a required editable name control; there is no extra field. Its arrow still opens the configured choices. The name is recorded only on the issue and never creates a courier company. Courier and date share a row on desktop and stack on mobile. A courier-app screenshot is suggested, but photos remain optional.
- Other defaults to **Yes** for **Is this issue related to a specific parcel?**, using two equal-width Yes/No segmented radio options. Yes reveals the existing own-unit parcel search and preview. No has no tracking/courier/date fields. Saved drafts preserve the resident's choice rather than resetting it. A short summary (1-60 characters after trimming) is required in both cases.
- **Can't find your parcel?** switches to Parcel Not In System and carries the entered tracking text across. Description and selected evidence are retained when the issue type changes.
- Description remains required and photos optional. Search supports keyboard selection, loading, retry, empty results and additional pages; changing search text invalidates the selected parcel until another explicit selection is made.

| Type | Registered parcel | Reported tracking number |
| --- | --- | --- |
| `MISSING_PARCEL` | Required | Ignored; actual parcel data is used |
| `INCORRECT_COLLECTION_STATUS` | Required | Ignored; actual parcel data is used |
| `INCORRECT_PARCEL_DETAILS` | Required | Ignored; actual parcel data is used |
| `PARCEL_NOT_IN_SYSTEM` | Must not be linked | Required |
| `OTHER` | Optional, Yes/No choice | Not collected; manual parcel metadata is ignored |

An explicit `parcel_id` must identify a non-deleted parcel belonging to the active resident's current unit. Both `PENDING_COLLECTION` and `COLLECTED` are eligible for every linked type; there are no additional type-specific status restrictions. Tracking numbers never automatically select a parcel.

Required:
- Issue type.
- Description, required and non-blank, up to 1,000 characters after trimming for Other, and 4,000 for other types. No minimum character count beyond non-blank. Migration `023_issue_description_required.sql` removes the former 10-character database minimum without changing existing reports.
- For Other: `summary`, up to 60 characters, stored independently and shown in resident/staff details.
- For Parcel Not In System: `reported_tracking_number`, `reported_courier_id` (an active configured courier UUID or `OTHER`), and `reported_delivery_date`. `OTHER` also requires `reported_courier_name` (1-120 characters after trimming).

Optional:
- Up to three JPG/JPEG/PNG photos, 5 MB each.

Parcel Not In System reports send `reported_tracking_number` (trimmed, nonblank, up to 120 characters), `reported_courier_id`, and a valid `YYYY-MM-DD` delivery date. For configured UUIDs, the server resolves and snapshots the name from the active courier record, never trusting a client-written name. For courier ID `OTHER`, it stores the validated typed name solely in `disputes.reported_courier_name`; courier management is never called. Other issue-type reports clear all reported parcel metadata. Text metadata cannot contain control characters.

After a successful submission, the resident sees a themed confirmation using the existing auth-success dialog, with a softly bouncing lavender circle, a progressively drawn tick, a single expanding/fading ring, and the server-returned human-readable Issue ID. There is no automatic redirect. **View issue** opens its details; **Back to issues** or Escape returns to the issue list. Motion is disabled under reduced-motion preferences, leaving the completed tick visible. The draft has already been cleared transactionally before the confirmation opens; failed submissions never show success or discard the draft.

Duplicate matching uses an exact, case-insensitive tracking match against non-deleted parcels in any unit. `GET /api/issues/tracking-check?tracking_number=...` is Resident-only, validates bounded input and the active resident identity, and returns only `{registered: boolean}` with no parcel, unit, status or account details. A match shows the requested warning and **Change Issue Type**, which opens the issue selector without choosing a type or parcel automatically. All lower inputs/uploads and submission are disabled; tracking and issue type remain editable. Entered fields/photos remain in the draft. Changing tracking rechecks eligibility and re-enables the fields only when the existing match no longer applies. Submission rechecks all units in the transaction and returns HTTP 409 with code `PARCEL_ALREADY_REGISTERED` without consuming the saved draft. The ordinary eligible-parcel dropdown remains strictly scoped to the resident's unit.

Linked reports clear all three `reported_*` fields on creation, even when the client supplies values. The response joins the actual tracking number, courier, room, status and registration time from the parcel. No client-supplied reported metadata is persisted for a linked submission.

The unit is read from the authenticated active resident's database record, rechecked by the service for parcel lookup and locked during creation. The associated unit must still exist. Residents do not enter their name, email, unit, parcel status or staff assignment. Submitted tracking numbers are reported information, not proof of ownership: they never automatically attach or disclose another unit's parcel.

The five types match the supplied reference. Each has its resident-facing description and a tailored description prompt:

| Type | Resident meaning | Photos |
| --- | --- | --- |
| Missing Parcel | Registered parcel cannot be found in the parcel room | Optional |
| Unrecognized Collection | My parcel is marked as collected, but I haven't collected it. | Optional |
| Wrong Parcel | A parcel that doesn't belong to me was assigned to my unit. | Optional |
| Parcel Not In System | Courier claims delivery, but no parcel appears in the system | Optional |
| Other | I have another issue that isn't listed above. | Optional |

These adaptive rules apply to new reports only. Open reports can still be edited or deleted under existing permissions; this change does not rework edit or staff workflows. Review locks, conversation rules, evidence access, Guard review, escalation and Admin resolution remain in place. Unlinked reports are not falsely shown as Pending and do not display invented registration dates or parcel-room assignments.

## Compatibility and migration

Database table names, UUID relationships, notification type `DISPUTE_UPDATED`, realtime event names and existing response keys are intentionally retained for compatibility. The frontend uses `/issues`, and `/api/issues` aliases the existing secured issue router. Older `/disputes` page URLs redirect to their matching `/issues` URL, preserving query parameters. Old API URLs remain supported.

`issue_id` and `issue_reference` aliases are included in issue DTOs alongside the existing keys. Human-readable references use `ISS-`; legacy `DSP-` references remain searchable.

Existing additive migrations provide the required schema:

1. `019_issue_reporting.sql`: allows an issue without `parcel_id`, adds optional reported parcel metadata and reporter-unit snapshot columns, stores original categories/references, converts old references to `ISS-`, and enforces the new five-type taxonomy.
2. `020_issue_unit_context.sql`: adds unit-context provenance and reconstructs legacy unit context from historical parcel audits, falling back to linked parcel context rather than a resident's potentially changed current account unit.
3. `021_issue_post_event_unit_context.sql`: interprets the unit **after** an audit event, preferring explicit updated-unit metadata when audit entries share a timestamp.
4. `024_issue_summary.sql`: adds nullable `summary` with a 1-60-character constraint. Historical reports are unchanged; new Other reports require it in server validation.

All previous categories outside the new list become **Other**. The local database contained nine such records: two Missing Item and seven Damaged. Original values remain in `legacy_issue_type`, and original references remain in `legacy_dispute_reference`. UUIDs, descriptions, status/assignment, activity timestamps, evidence files, messages, status history and original audit logs are not deleted or rewritten by this taxonomy migration.

Where historical audit evidence is unavailable, the legacy unit source is explicitly marked `PARCEL_CONTEXT_MIGRATION`. That is recorded parcel context, not a claim that historical ownership can be independently proven. Existing stored audit action values are retained so historical role-based audit access and filters continue to work; display labels and exports use Issue terminology.

## Backend behavior

- Unlinked issues remain visible in resident/staff lists, board/list views, dashboard queues and unfiltered analytics. Room-filtered analytics do not incorrectly assign an unregistered parcel to a room.
- Search includes reported tracking/courier/unit details and legacy references.
- Creating a report is Resident-only. Existing owner-scoped read/edit/evidence/message permissions remain enforced. Staff review permissions are unchanged.
- `GET /api/issues/eligible-parcels` retains resident scoping, `search`, `page` and `limit` (default 20, maximum 100), and accepts `tracking_number` for exact matching. Each parcel includes `parcel_room_name` for autofill along with tracking/courier, unit, status, registration time, collection deadline and collection time. Missing room information stays null.
- `GET /api/issues/couriers` is Resident-only and read-only. It reuses active courier records but returns only ID, name, code and badge color, not staff/contact details. Existing courier management permissions remain unchanged.
- Create errors return HTTP 400 with specific messages for a required parcel selection (`PARCEL_ID_REQUIRED`), forbidden linking (`PARCEL_LINK_NOT_ALLOWED`), invalid UUID (`INVALID_PARCEL_ID`), missing unlinked tracking (`REPORTED_TRACKING_REQUIRED`), invalid metadata/type/description, or excess evidence. Foreign, deleted, nonexistent and ineligible parcels return the same scoped HTTP 404 (`PARCEL_NOT_FOUND`), without disclosing ownership. Existing response bodies expose `message`, not the internal error key.
- The existing transaction, audit and notification pipeline is reused. Guards receive new-report notifications and residents receive updates according to existing rules/preferences.
- New Missing Parcel reports must be linked. Unlinked Parcel Not In System and Other reports do not broadcast speculative community alerts. Existing community alerts remain restricted to eligible linked Missing Parcel reports.
- Delivery dates are serialized as `YYYY-MM-DD` in SQL, preventing timezone shifts or date corruption when editing.

## Verification

Run the database-free helper tests from the repository root:

```sh
node --test backend/tests/issue-reporting.test.js
```

Adaptive reporting backend verification: **5 unit tests and all 12 PostgreSQL/HTTP integration subtests passed** (18 TAP tests including the integration wrapper), using `parcel_nexus_issues_codex_20261020_adaptive` in the existing Docker backend/PostgreSQL environment. SMTP and Gemini access were disabled for the run. Only the prepared disposable database was mutated; no application records were touched.

The disposable database was removed after verification. The focused frontend regression suites passed **35 tests**; the production build passed with the existing OpenCV browser-externalization and chunk-size warnings.

The mocked browser suite covers resident report/details/edit flows at 1440, 834 and 390 px in light/dark themes, explicit linking and autofill for each required-link type, both Other paths, keyboard selection, search error/retry, pagination, no-match fallback, invalidation of typed-but-unselected tracking, submission payloads and existing Admin/Guard unlinked details. All API requests are intercepted; these browser checks do not write application records.

For integration, prepare a fresh, dedicated PostgreSQL database named `parcel_nexus_issues_codex_<suffix>`, with a role allowed to apply the existing migrations (including `pgcrypto`). Never point this suite at an application database. It inserts synthetic fixtures, alters constraints and reruns existing migration SQL; drop the disposable database afterward. The database name is checked before opening the pool. An isolated environment with no real SMTP/push credentials is recommended; fixture notification preferences disable external channels before reports are created.

Example commands from the repository root, after creating the disposable database and replacing the connection placeholder:

```sh
export DATABASE_URL='postgresql://USER:PASSWORD@127.0.0.1:5432/parcel_nexus_issues_codex_adaptive'
DOTENV_CONFIG_PATH=/dev/null node backend/src/db/migrate.js
NODE_ENV=test JWT_ACCESS_SECRET=disposable-issue-test-secret ISSUE_REPORTING_INTEGRATION=true node --test backend/tests/issue-reporting.test.js
```

The revised integration suite covers the complete type/linking matrix, both eligible statuses for every linked type, owned/foreign/deleted/cancelled parcels, actual metadata versus spoofed reported fields, optional courier/date values, room autofill and paginated search, current-unit changes, deactivation and stale roles. Existing edit/evidence/messages/review/resolution, notifications, queues/analytics, compatibility and historical migration regressions remain covered. `git diff --check` and controller/service syntax checks also passed.

The repository ignores test directories by its existing `.gitignore` policy; `backend/tests/issue-reporting.test.js` remains present locally and needs explicit inclusion if committing it.

## Manual checks

In the resident interface:

1. Open **Issues > Report an issue**. Before choosing a type, only the issue-type field is shown.
2. Choose **Missing Parcel**, **Unrecognized Collection**, or **Wrong Parcel**. Open the parcel dropdown or type a tracking number, then select a result. Confirm courier, registration date, room and status are read-only. Add a description and optionally photos before submitting.
3. Type a tracking number without selecting a result. Submission must stay disabled. Try a nonmatching search and **Can't find your parcel?**; the manual form should retain that tracking text.
4. Choose **Parcel Not In System**. Enter tracking, select a courier, choose the delivery date, and add a description. Photos remain optional. A registered number must block every lower input and submission. Test **Change Issue Type** and editing tracking to a new number; existing entered values must remain intact. Other courier names are entered directly in the dropdown, not an additional field.
5. Choose **Other**. Verify Yes is selected initially, the 60-character summary is required, and description is limited to 1,000 characters. Test Yes with an explicit parcel selection. Switching to No must not submit a previously selected parcel by accident. Restored drafts retain either saved choice.
6. Repeat on mobile and in both themes. Check search retry, automatic loading of every result page and keyboard selection. The dropdown filters locally once loaded, has no Load more button, and contains the only **Can't find your parcel?** action.

API/security checks:

1. Using synthetic resident accounts, verify that the three required-link types reject missing parcel IDs, even with a tracking number. Confirm both Pending and Collected own-unit parcels are accepted.
2. Verify Parcel Not In System rejects a parcel link and requires tracking, an active courier ID and a valid delivery date. Other accepts either linked or unlinked context without manual parcel metadata and requires a short summary. Neither requires photos.
3. Check eligible-parcel pagination/search and room names; another unit's parcels, cancelled parcels and deleted parcels must not appear or be linkable.
4. Submit spoofed reported tracking/courier/date alongside an owned parcel ID. Confirm the database reported fields are null and the response displays actual parcel metadata.
5. Verify existing report reads, evidence permissions, edit locks, Guard escalation and Admin resolution continue to work. New summaries are visible in resident/staff details and editable on open reports; legacy reports keep their existing text.

## Collection Photo Preview

The selected-parcel summary shows only the registration photo, with an enlarge control and a two-by-two icon layout for courier, registration date, parcel room and current status. Enlargement shows the complete photo without a white frame, heading or zoom slider; clicking outside, Escape or the close button dismisses it and restores focus. Investigation photo viewers retain their zoom tools. Collection photos are not downloaded or displayed by the reporting form; existing collection evidence and its secured API remain intact. Missing registration photos have a clear fallback and failed downloads can be retried. The registration preview is not uploaded as new report evidence. Parcel dropdown options show the courier badge, tracking number, registration date and status; courier names remain searchable but courier and room text are omitted from the dropdown. The courier selection also shows configured name/code badges and supports keyboard navigation. All form fields, including Photos, use a consistent 30px section gap and 12px label-to-control gap.

`GET /api/resident/parcels/:parcelId/collection-photo` uses the current authenticated resident's database unit, not a client-supplied unit. It serves only the latest USED collection with COMPLETED verification matching the parcel's current unit. Returned cycles, parcels awaiting unit review, pending/deleted parcels, and previous-unit photos are unavailable. It never falls back to an older photo if a newer collection lacks one. Private filenames and collector account details are not exposed. Responses use private/no-store caching and nosniff. No database migration is required.

Run `node --test backend/tests/resident-collection-photo.test.js backend/tests/resident-dashboard.test.js` for service tests. For the HTTP/PostgreSQL tests, set `RESIDENT_PHOTO_INTEGRATION=true` and `DATABASE_URL` to a migrated disposable database named `parcel_nexus_photos_codex_<suffix>`, never an application database. Tests create synthetic data and temporary uniquely named photos, remove their photo files afterward, and leave the disposable database for explicit cleanup.
