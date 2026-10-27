# Shared Collection Workflow

This is the current collection design. It supersedes the earlier resident-only
barcode flow and the experimental no-selection / implicit partial-collection flow.

## Responsibilities

- Residents select parcels on My Parcels and generate a two-minute QR.
- The initiating guard scans the QR, opening a 15-minute shared session.
- The guard scans tracking numbers in any order. Residents see authoritative
  matches and upload one collection photo per selected parcel.
- The resident's current photo remains selected while other barcodes arrive.
- All included parcels need matched barcodes and uploaded photos before resident
  confirmation. Pending additions and local photo previews block confirmation.
- Only the resident confirms collection. Guard scanning, photographs, viewing,
  minimising and navigation never mark a parcel collected or extend the deadline.

## Guard Workspace

`GuardCollectionsProvider` owns sessions above the route boundary. Each session has
one pill with unit, scanned count and photo count. Only one panel can be expanded.
Navigation minimises the panel immediately and releases scan ownership. The
scanner listener exists only for that panel, checks an immediate owner reference,
and does not consume input in another page's text fields. QR scanning and parcel
scanning cannot own input at the same time: restoring a pill from the QR page
leaves that page and releases its camera/keyboard listener.

The guard can scan all selected parcels, minimise, register other parcels, and
start a second resident's session. Progress polls independently of page routing.
Completion changes only the relevant pill and shows a non-blocking notification.
Completed/cancelled/expired pills can be dismissed. Browser session storage keeps
guard-scoped session identifiers only, never QR tokens or photo data. Reload
restores pills minimised, without taking scan ownership.

Private Socket.IO `collection:updated` and `collection:completed` events trigger
authorized reads for the owning resident and initiating guard. Guard discovery
uses three-second polling while active (15 seconds idle), with single-flight
reads, focus/reconnect recovery, hidden-tab pause and cleanup. Network failures
show a retry warning while keeping known progress. Terminal sessions stop polling.

## Selection Changes

- Unknown barcode: "This parcel isn't in this collection."
- Eligible same-unit parcels may be proposed by the initiating guard. No other
  unit's parcel is returned as a candidate.
- The resident accepts or declines the proposal. Until acceptance it does not
  change membership. Acceptance revalidates current unit, status, tracking,
  and reservations inside the transaction.
- Accepted additions retain the guard's original scan attribution and immediately
  unlock the resident photo step. Duplicate tracking codes are disambiguated by
  choosing the courier/parcel from this session's candidates.
- The resident may explicitly remove a parcel after confirmation. Its reservation
  and collection-item association are released; its evidence snapshot and audit
  history are retained with `included = false`. Removing the final parcel is
  refused; cancel the session instead. Removed parcels remain pending collection.

## Server Contract

Existing authorized detail/photo/confirm/cancel endpoints remain in use.

| Method | Path | Permission / Purpose |
| --- | --- | --- |
| POST | `/api/resident/collections` | Resident, `{ parcel_ids: [...] }` |
| GET | `/api/guard/collection-verifications/active` | Guard, own active sessions only |
| POST | `/api/collection-verifications/:id/scan` | Initiating guard; `{ scanned_tracking_number, parcel_id? }` |
| POST | `/api/collection-verifications/:id/additions` | Initiating guard; `{ parcel_id, tracking_number }` |
| POST | `/api/collection-verifications/:id/additions/:requestId` | Owning resident; `{ decision: 'ACCEPT' or 'DECLINE' }` |
| DELETE | `/api/collection-verifications/:id/parcels/:parcelId` | Owning resident; explicit removal |

Migration `031_shared_collection_sessions.sql` adds included membership and parcel
addition requests. Changes use the existing cross-process transaction lock,
parcel locks, reservations and append-only audit trail. Confirmation is atomic
and idempotent. Socket delivery occurs after commit and cannot undo a collection.
The old resident barcode API and all-waiting QR API remain available for older
clients, but the current interface uses explicit selection and guard scans.

## Validation

- `node --test frontend/tests/collection-verification.test.js frontend/tests/guard-collection-verification.test.js frontend/tests/typography.test.js`
- `PLAYWRIGHT_MODULE=<path> node frontend/tests/shared-collection.browser.mjs`
- Inside backend service: `COLLECTION_VERIFICATION_INTEGRATION=true node --test tests/collection-verification.test.js`

Browser checks use separate guard/resident contexts with shared API fixtures and
synthetic camera streams at desktop and phone sizes. Backend integration uses
real PostgreSQL transactions and two authenticated Socket.IO connections, plus an
unrelated guard connection that must not receive collection events. Fixture rows
are rolled back. Physical scanners, real shipping labels and phone cameras still
need device testing. Older browser files document superseded layouts; the shared
collection browser entry above is the current workflow test.
