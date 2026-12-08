# Reporting demo data

`scripts/replaceReportingDemo.mjs` replaces the local development parcel/issue dataset with exactly 300 parcels and 30 issues, using deterministic, clearly marked sample data from 1 March 2026 through the last completed day in October 2026. It does not change the application or its configuration. Smaller date ranges may not meet the report's minimum sample size for every metric.

## Run

From the backend directory, with the local development database configured:

```sh
node scripts/replaceReportingDemo.mjs
node scripts/replaceReportingDemo.mjs --validate
node scripts/replaceReportingDemo.mjs --apply
```

The default command only previews the plan. `--validate` performs the full replacement and preservation checks in a transaction, then rolls it back. Only `--apply` commits the replacement.

## Scope and protection

- Requires `NODE_ENV=development` and a local database host.
- Replaces parcels, issues, their messages/handlers/history, collections, verification records, investigations, operational drafts, operational notifications and operational audit logs.
- Keeps all users, account credentials, auth sessions/tokens, recognized browsers, push subscriptions, notification preferences, units, couriers, parcel rooms and configuration unchanged.
- Keeps account/authentication/configuration audit records and security notifications byte-for-byte unchanged. Unknown audit entity types stop the reset for review.
- Writes a restricted-permission recovery copy of the old operational records under `/tmp/parcel-nexus-before-demo-*/operational-data.json` before deletion. Backups are outside the repository; do not commit them.
- Locks affected tables and checks protected-table fingerprints before committing. Any error rolls back the transaction, including temporary changes to append-only operational guards.
- Does not send emails, browser push, or socket notifications. Generated in-app notifications are marked `[Demo]`; audit metadata identifies the dataset. Tracking numbers use fictional courier-style formats: `SPXMY` for Shopee, `NVMY` for Ninja Van, `GRB` for Grab, and numeric codes for DHL/Flash Express.
- The five user-supplied sample parcel photos are copied without image editing into the upload folders. `scripts/attachReportingDemoPhotos.mjs --prepare <photo paths>` prepares these files; running that script without arguments attaches them to the existing 300 sample parcels and their historical collection/photo links. Each parcel uses the same image for registration and collection. The reset tool also uses the local prepared-photo manifest when available. Account profile photos and unrelated uploads are untouched.

## Coverage

All generated activity occurs between 08:00 and 20:59 Malaysia time. Registration and collection volume varies by day/month, with weighted couriers, both active rooms, multiple existing resident units and guards. Waiting times cover same-day, 1-day, 2-3-day, 4-7-day and later collections. There are current awaiting/overdue parcels, removed duplicate registrations, courier/room/unit corrections, collection reversals, reminders, and five issue categories/statuses with resident chat, internal notes, mentions and handler collaboration.

Records are demo backfill associated with the existing accounts. March/April sample events may predate account creation; account creation dates and original account audit history are intentionally preserved, not rewritten to pretend these were real historical transactions.
