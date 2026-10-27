# Resident Move-Out and Move-In

## Admin Workflow

1. Deactivate the outgoing resident account. Keep its unit and historical records.
2. Create a separate resident account for the incoming household, using the same unit.
3. The incoming household completes the usual email activation flow.

Only one active or pending-activation resident account can occupy a unit. Deactivated accounts do not reserve it. Reactivating an old account is blocked while another account occupies the unit. Deactivation blocks login and existing authenticated requests and revokes sessions.

## Parcel Privacy

Every newly registered parcel captures its resident account in `parcels.resident_user_id`. The unit remains available for staff reporting, but a unit match alone never grants resident access. Lists, summaries, photos, collection sessions, issue parcel selection, chatbot lookups and reminders use the captured account identity.

The new household cannot inherit parcels or collection sessions from the previous account, including outstanding parcels. Staff can still view historical records; Parcel Trace includes the original resident account identity. Arrival and overdue notifications cannot be redirected to a replacement household merely because it occupies the same unit.

Routine parcel edits preserve ownership. An explicit correction to a different unit captures that unit's current resident. Parcels registered without a resident stay unowned and staff-only; creating a resident later does not automatically expose earlier parcels.

## Database Update

Migration `036_resident_parcel_ownership.sql` links existing parcels to the existing resident account before allowing multiple historical accounts per unit. It replaces the unit uniqueness index with an active/pending-only index, adds the ownership foreign key and index, and captures ownership at registration with database triggers. Per-unit locks coordinate registration with occupancy changes.

For an existing installation, apply migration 036 directly. For a new database, apply the ordered migrations. The historical ownership backfill runs only when the ownership column is first added; repeating the migration never adopts unowned parcels into a later account. Existing installations have one historical resident account per unit under the previous unique index. Any imported data that bypassed that restriction requires an ownership audit before migration.

## Verification

`RESIDENT_TURNOVER_INTEGRATION=true node --test tests/resident-turnover.test.js` creates and removes a separate temporary database and mocks outgoing email. It covers 50 historical parcels, deactivation and stale-session rejection, replacement account activation, duplicate occupancy and concurrent creation, parcel/photo/collection/issue/chatbot isolation, notification ownership, staff history, new registrations and migration reruns.
