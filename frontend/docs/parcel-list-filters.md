# Parcel List Filters

Admin and Guard share the same parcel filters and dashboard links.

| Status | Default sort |
| --- | --- |
| All | Newest registered |
| Awaiting Collection (including overdue) | Oldest registered |
| Overdue | Earliest collection deadline |
| Collected | Most recently collected |

Changing Status resets the sort to its default and clears dashboard date constraints, while retaining search and room. Sorting happens on the server before pagination. CSV exports use the same filters and sort.

The status dropdown contains only All, Awaiting Collection, Overdue and Collected. Room choices are All and the configured parcel rooms (currently Parcel Room A and Parcel Room B), with no extra unassigned option. Older Pending Collection links map to the inclusive Awaiting Collection filter.

Columns appear in this order: Tracking number, Unit, Courier, Parcel room, Register, Collected, Status, Actions. Parcel photo thumbnails are not displayed or fetched by the list; photos remain available in parcel details and editing. Courier shows its badge and full name, wrapping long names rather than truncating. Badge sizing matches guard registration: 30px with 11px courier codes. Register and Collected display datetime on one line, without relative-age text. Uncollected parcels show a dash for Collected. Both date headers have sorting arrows; clicking again reverses direction. Inactive sortable columns show a two-way arrow, and the selected column exposes its direction with `aria-sort`. Mobile cards use the same two date controls above the records. There is no separate Sort dropdown. Missing collection dates stay last in either direction.

Search, filter and Export controls share `toolbar-controls.css`: 40px on desktop and 44px on mobile. Clickable rows follow the shared neutral keyboard-focus policy in `field-focus.css`, without a blue outline on mouse clicks.

The table uses compact 8px cell gutters and proportional columns with a 1120px minimum, fitting 1440px and 1470px desktop windows with either sidebar state without horizontal scrolling. Courier names remain visible beside their badges, without a redundant badge tooltip. Long tracking numbers truncate with their complete value on hover.

`Clear filters` appears when search, status, room, sorting or a dashboard date constraint differs from the unfiltered page. It restores All, All Rooms, empty search, newest registered, no dates, and page one. Page size is retained.

Dashboard summary cards carry the room currently represented by their displayed counts. Awaiting Collection includes overdue uncollected parcels. Registered Today uses registration dates; Collected Today uses collection dates. Day boundaries are Malaysia time. A small date indicator makes dashboard date constraints visible even though the old date-range dropdown is gone.

Filters are stored in the URL, including manual sort overrides. Reload and browser Back/Forward restore them. Unknown statuses and sorts fall back to page defaults; the API independently validates sort columns and directions.

Checks: `parcel-list-filters.test.js`, `parcel-list-sorting.test.js`, `parcel-filter-navigation.browser.mjs`, and `parcel-list-controls.browser.mjs`. Browser tests intercept API calls and do not modify live records.

## Parcel Detail Panels

Staff view and edit use a right-attached panel with the tracking number as its title. Linked issue references appear below the title. Registration and confirmed-collection photos appear side by side and can be enlarged. Courier is text only here; delivery contact remains visible and editable. Collection verification is the only way to mark a parcel Collected. Staff may correct Collected to Awaiting Collection with a mandatory reason (up to 500 characters); other manual status changes are rejected. Corrections use a parcel row lock and atomic transaction, clear the current collection timestamp, and preserve the old collection details and private photo under Previous collection in Activity History. Completed verification sessions and evidence are never rewritten. Archived photos remain staff-only and scoped to the exact parcel and correction event; a later collection uses its own new photo. The collection deadline is unchanged, so overdue waiting parcels still display Overdue. Delete remains Admin-only in the table and API; it is not shown inside parcel details.

The confirmed parcel panel is a right-attached, one-column layout, capped at 542px on desktop and full-width at 700px and below. The desktop width fits two 240px photo previews, their 14px gap and equal 24px side margins. The comparison toggle and two-column variant are removed. Its header shows tracking number and status. Bordered Parcel Details come first, followed by compact photos with captions below, then Activity Log. Photo previews are capped at 240 by 180px, preserve the full image, and open a borderless full-size viewer. The collection photo card is shown only for Collected parcels, in both view and edit mode. Edit aligns right beside the Parcel Details heading; Cancel and Save occupy that same section heading row during editing. Collection deadline remains read-only and shows a relative overdue indicator for uncollected parcels past the deadline.

Clicking Edit inside parcel details switches the existing native panel into edit mode. Its container and overlay stay mounted; Cancel discards the draft and Save refreshes the details and Activity Log in that same panel. Escape/outside clicks close the panel, except while a save or photo upload is in progress. The table's direct pencil/menu Edit action still opens straight into editing.

View and edit share the Profile-style form layout: icon-free medium-weight labels, a consistent label/value grid, subtle desktop row dividers and 44px edit controls. Mobile rows stack labels above their values without dividers. Registered by remains read-only in edit mode. Tracking number remains editable as an additional row unless the parcel is Collected. Activity uses the issue page's date-grouped initials-avatar timeline, with the actor above the action and its timestamp below.

Registration photos have a centred Replace photo control while editing (Upload photo inside the preview when empty), rather than buttons below the image. Empty registration cards omit the redundant No photo uploaded text. Saving a photo change stores the exact old and new photo references in the edit audit; registration records store their original photo reference. Activity Log provides authenticated links to open those versions in the borderless photo viewer. Files are retained when replaced or removed. Legacy registration entries use the current photo only if there have been no photo edits, or the earliest recorded pre-edit snapshot when available; older versions that were never recorded are not invented.

Courier, delivery contact and parcel room remain editable. Registered by and all parcel timestamps (including the collection deadline) are display-only in the form and rejected by the edit API. Collection timestamps can still change through the controlled collection/correction workflows, never through a manually supplied date.

Tracking number is locked while the parcel is Collected, enforced in both the form and API. Choosing Awaiting Collection in an unsaved draft does not unlock it; save the reason-required status correction first. Once the parcel is waiting again, its tracking number can be edited and the change is recorded in history.

Unit changes are allowed for both staff roles, including collected parcels, with a separate mandatory reason (up to 500 characters). Active collection-verification reservations block reassignment until that session ends. The existing ownership trigger captures the new unit's active/pending resident account; destinations without one are rejected. Unit before/after values, reason and actor are audited. The same transaction persists one PARCEL_UNIT_CHANGED notification for each affected eligible resident account, deduplicated by the edit audit ID. Email/push delivery follows channel preferences after commit. The old recipient is the parcel's recorded resident, never a later occupant of the old unit; deactivated accounts follow the existing non-delivery policy. Old-unit notices have no parcel link because that account no longer has access. New-unit notices link to the reassigned parcel. Resident collection-photo access also checks the original collection's resident identity, not only its unit number.

The Activity Log uses `GET /parcels/:parcelId/history`, with newest-first pages of 15 parcel milestones only: registration, collection, information edits, overdue, overdue reminders and removal. Filtering happens before counting/pagination. Barcode verification, photo uploads, resident collection confirmation, issue and investigation events remain in the full Audit Trail but are not repeated here. Photo replacements remain information edits with before/after changes. Existing registration/collection timestamps supply fallback entries when older audit records are absent. Overdue is derived from the stored collection deadline only when it has passed before collection or removal; automatic overdue notifications supply reminder events, while manual reminders use their existing audit entry. Deleted parcels remain subject to the existing access rules. Collection photos use an authenticated, staff-only endpoint for this exact parcel's included evidence from a completed, used collection; incomplete or excluded evidence is not displayed as a collection photo. Resident detail views are unchanged and do not request staff history.

Each entry displays a short action, actor and datetime. Generic audit descriptions repeating the tracking number, unit or action are omitted in this panel; the full descriptions remain in the Audit Trail. Information edits retain their field-by-field before/after changes, including tracking number or unit changes when those values were actually edited. Actor labels avoid duplicates such as "Resident · Resident".

Additional checks: `parcel-details-panel.browser.mjs`, `parcel-table-layout.browser.mjs`, and `backend/tests/parcel-history.test.js` (set `PARCEL_HISTORY_INTEGRATION=true` for isolated database checks).
