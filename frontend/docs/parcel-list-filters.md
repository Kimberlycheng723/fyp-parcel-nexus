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

Staff view and edit use a right-attached panel with the tracking number as its title. Linked issue references appear below the title. Registration and confirmed-collection photos appear side by side and can be enlarged. Courier is text only here; delivery contact remains visible and editable. Collection status remains controlled by verification, and collected parcels cannot be reassigned to another unit. Delete is restricted to Admin in both the UI and API. Cancelling an edit or delete opened from details returns to that detail panel.

Clicking Edit inside parcel details switches the existing native panel into edit mode. Its container and overlay stay mounted; Cancel discards the draft and Save refreshes the details and Activity Log in that same panel. Escape/outside clicks close the panel, except while a save or photo upload is in progress. The table's direct pencil/menu Edit action still opens straight into editing.

The Activity Log uses `GET /parcels/:parcelId/history`, with newest-first pages of 15 events. It includes parcel, related collection, linked issue and investigation audit actions, their actors/timestamps, and before/after changes for edits. Existing registration/collection timestamps supply fallback entries when older audit records are absent. Photo replacements are now explicitly audited. Collection photos use an authenticated, staff-only endpoint for this exact parcel's included evidence from a completed, used collection; incomplete or excluded evidence is not displayed as a collection photo. Resident detail views are unchanged and do not request staff history.

Additional checks: `parcel-details-panel.browser.mjs`, `parcel-table-layout.browser.mjs`, and `backend/tests/parcel-history.test.js` (set `PARCEL_HISTORY_INTEGRATION=true` for isolated database checks).
