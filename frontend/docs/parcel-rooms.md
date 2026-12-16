# Step 17B: Parcel Room Frontend

## Scope

One Admin-only `/parcel-rooms` page uses the existing protected route, sidebar,
API client, typography, buttons, status badges, and toast styling. Guard,
Resident, Super Admin, and unauthenticated users cannot open the management page.
The backend remains authoritative on every API call.

The page supports room creation/editing, active/inactive status, confirmation
before deactivation, local room-name search and status filtering, list refresh,
loading, empty/no-match/error states, and backend permission failures. Native
dialogs provide modal focus behavior, Escape, disabled controls while saving,
inline validation, and duplicate-submit prevention. There is no Delete action.

Log New Parcel is a dedicated, full-viewport three-step flow without the sidebar,
workspace header, global search, notifications or profile navigation:

1. Guard selects an active parcel room, taps Continue and hands over the device.
2. Courier enters the existing company/contact details and taps Continue.
3. Courier enters parcel details, scans barcodes, optionally adds photos and
   finishes the registration batch using the existing confirmation.

The selected room applies to every parcel in that session and stays selected
between additions. The room is shown in the session summary instead of another
editable per-parcel selector. Going back to Guard setup and continuing with a
different room updates the staged batch without discarding photos or tracking/unit
data. Room loading/failure/no active rooms prevent handoff. Backend rejection
preserves the batch, refreshes room choices and returns to Guard setup if the room
is no longer active. Successful completion clears the session and returns to Guard
setup with no selected room. The normal app navigation returns when leaving this
flow. This is an interface handoff, not a separate courier login or locked kiosk;
the existing authenticated Guard session and server permissions remain unchanged.

## APIs

All requests reuse the existing `/api` client and Bearer token handling; no new
socket, authentication mechanism, backend route, environment variable, migration,
or dependency was introduced.

| Operation | Existing API | Contract |
| --- | --- | --- |
| Room list | GET `/api/parcel-rooms` | `parcel_rooms` array |
| Guard choices | GET `/api/parcel-rooms/active` | Active `parcel_rooms` array |
| Create | POST `/api/parcel-rooms` | `{ name, description }`; `parcel_room` response |
| Edit | PATCH `/api/parcel-rooms/:id` | `{ name, description }`; same room ID |
| Status | PATCH `/api/parcel-rooms/:id/status` | `{ is_active: boolean }` |
| Registration | POST `/api/parcel-registration/sessions` | Existing body plus `parcel_room_id` per parcel |

The list already contains all editable fields, so no redundant detail request is
needed to prepopulate the editor. Search/status filters stay client-side because
the current list API returns all rooms and supports neither parameter. Successful
writes update from the returned record and reload the list without clearing the
user's search/filter selections. Whitespace normalization and the 100/1000
character limits match the backend; blank descriptions are sent as null.

401 handling remains the shared session-expiry flow. A 403 read/write prevents
further management controls and displays the backend permission message. Other
request failures retain existing state and offer retry or correction.

## Files

New files under `frontend/`:

- `src/pages/ParcelRoomsPage.jsx`
- `src/components/ParcelRoomDialog.jsx`
- `src/styles/parcel-rooms.css`
- `src/utils/parcelRooms.js`
- `tests/parcel-rooms.test.js`
- `tests/parcel-rooms.browser.mjs`
- `docs/parcel-rooms.md`

Modified files under `frontend/`:

- `src/App.jsx`
- `src/components/ProtectedLayout.jsx`
- `src/services/api.js`
- `src/pages/ParcelRegistrationPage.jsx`
- `src/styles/parcel-registration.css`

All prior uncommitted work is preserved. No backend/database/environment file was
modified during Step 17B. Parcel Management, QR collection, notifications,
chatbot, disputes, and dashboards were not redesigned or edited.

## Validation Commands

```sh
node --test frontend/tests/parcel-rooms.test.js frontend/tests/audit.test.js frontend/tests/chatbot.test.js frontend/tests/auth-validation.test.js frontend/tests/password-strength.test.js frontend/tests/login.test.js
docker compose exec -T frontend npm run build --workspace frontend
git diff --check
```

For browser QA, use an existing Playwright installation, without installing a
production dependency:

```sh
PLAYWRIGHT_MODULE=<existing-playwright-module-path> node frontend/tests/parcel-rooms.browser.mjs
```

The browser suite intercepts all API writes and blocks socket connections. It
tests the real React UI with isolated fixture responses, not live mutations or
fake permanent database records. The Step 17A backend contract is unchanged.

Coverage includes Admin CRUD/status/duplicate errors, deactivation cancellation,
authentication headers, denied-role redirects, 401/403/500 states, empty/no-match
states, filtering, the full-screen three-step handoff, session-wide active-room IDs, photo upload,
room loading/retry, stale-room correction, native dialog keyboard behavior, and
maximum-length room names. Desktop/tablet retain the table; mobile uses stacked
labelled table rows. Captures cover 1440px, 834px, and 390px with overflow checks.

The production build has the existing large-bundle warning. No unrelated bundle
refactor was performed. Live camera/scanner hardware, live email/push delivery,
and live database mutations are not exercised by frontend fixture tests.

Final executed results: 30/30 unit checks passed, the complete browser suite
passed at 1440px/834px/390px, the production build passed, and `git diff --check`
passed. Short 1440x500 and 834x500 dialog tests also confirmed that an enlarged
textarea can scroll to its footer actions. A shared Accounts CSS override found
in review was corrected with a room-dialog-specific selector; Accounts styles
were not changed. Initial browser fixture issues involved courier accessible
name matching and waiting for the native dialog to open before keyboard actions;
both were corrected and the full suite reran successfully.

## Manual Smoke Test

1. Sign in as Admin and open Parcel Rooms in the System sidebar group.
2. Create a real room with a name/optional description. Try a casing/spacing
   duplicate and confirm the error. Rename the room and clear its description.
3. Verify the confirmation shows the waiting parcel count. Cancel once, then confirm it. Verify the inactive status and
   status filter. Activate the room again and test search/no-match/reset states.
4. Sign in as Guard. Confirm Parcel Rooms is absent and direct `/parcel-rooms`
   redirects to the normal landing page. Open Log New Parcel.
5. As Guard, select an active room and Continue. As Courier, enter company/contact,
   then Continue to parcel details. Add two parcels and optionally a photo. Check
   both use the Guard-selected room, then finish once. Verify registration returns
   to Guard setup and the real parcel records show the submitted room ID.
6. Deactivate a selected room in another Admin session before submitting a Guard
   batch. Confirm the backend rejection preserves the batch, refreshes active
   choices, and allows selecting another active room before retry.
7. Repeat denied-page checks as Resident and Super Admin, and inspect the page
   and dialogs on tablet/mobile. Existing assignments must not be removed when
   rooms are unavailable (only possible with legacy data or a fresh setup). Verify that the last in-use room cannot be deactivated.

Create rooms only as genuine configuration for manual testing; the automated
suite does not seed sample rooms. An Admin must create at least one active room
before new Guard registration can succeed.

## Step 17C

Remaining room integration can cover room display, active-room reassignment, and
room filters in the existing staff/resident parcel views. Those unrelated parcel
management/view changes are intentionally not included in Step 17B. No Step 17C
feature has been started.

## Registration Exit And Resume

- The full-screen header contains Back, Log New Parcel, and Exit Registration.
  It inherits the account's theme without displaying residence branding, theme
  controls, Help, breadcrumbs, or a staff profile. Progress appears directly below.
  Back moves to the previous step; on step one it uses the exit confirmation.
- Exit Registration returns to the page from which registration was opened
  (or Parcels when opened directly). Unfinished work opens a confirmation with
  Cancel, Exit Without Saving, and Save & Exit. Browser Back uses the same check;
  browser refresh/close uses the browser's native unsaved-work warning.
- Save & Exit explicitly saves one draft per Guard account on the server. It
  preserves the current step, room, courier/contact, partial parcel fields,
  staged parcels, and uploaded photo paths. Reopening registration restores it.
  Saving does not register parcels or send resident notifications.
- Discard clears the saved draft. Finish clears it atomically with successful
  registration. Failed saves keep the form and confirmation open for retry;
  stale tabs cannot overwrite a newer draft or repeat a completed registration.
- Progress-step buttons allow returning to each step without clearing entries.
  Required room and courier details still gate forward navigation. Inactive
  rooms must be replaced before completing a restored registration.
- One to five active rooms use selectable radio cards in two columns, stacking
  below 600px. Exactly two rooms always stack vertically. More than five use a searchable, keyboard-accessible combobox
  with a themed listbox (white in light mode), rather than the native OS menu.
  Room icons use the supplied reference bitmap rather than a redrawn illustration.
  Step titles are centred; the session summary orders Parcel room, Courier,
  Contact with separators between the fields (stacked separators on mobile).
- Each step places Continue directly below its form; courier actions remain
  inside the form panel. Courier
  validation uses the login form's inline field errors and invalid borders,
  focuses the first missing field, and clears each error when that field changes.
- Drafts contain at most 200 staged parcels. Inputs and batch size are bounded
  consistently with draft validation. Save waits for in-flight photo uploads.

Run `frontend/tests/registration-exit.browser.mjs` with the same Playwright module
configuration as above for fixture-only save/resume/discard, navigation, error,
theme, and responsive checks. No live parcel data is used by these browser tests.

### Courier Badge Preview

The add/edit courier form previews its company name, uppercase short code, and
selected badge colour while typing. Twelve colours appear in three rows of four:
Red, Orange, Yellow, Green; Blue, Teal, Purple, Pink; Brown, Charcoal, Grey, Indigo.
Courier codes use white text, except on yellow where dark text is retained.
The shared courier-badge helper applies this consistently, including
registration, parcel management, dashboards, and issue parcel pickers.

Apply migration `030_courier_badge_palette.sql` before using the new colours.
It expands the existing constraint without changing saved couriers or their
colours. The service allowlist matches the database palette. Browser tests use
sample names and never create a real courier.
