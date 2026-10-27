# Account Status Emails

Successful deactivation and reactivation through `PATCH /api/users/:userId/status`
send an email to the account's current registered email address. A pending email
change is not used until verified. This applies to guards, residents, and admins
managed by a super admin.

These account-access notices bypass general notification preferences and active
recipient filtering, so a deactivated user can still receive their notice.
Deactivation explains that access is disabled and records are retained;
reactivation provides the normal sign-in link. Both direct questions to condo
management. Neither email includes passwords, activation links, or other users' data.

Only a changed status sends an email: unchanged and concurrent duplicate requests
do not send duplicate notices. Validation and unit occupancy restrictions remain
in force. Deactivation revokes existing sessions before sending the email.

SMTP must be configured. Delivery failure does not undo the status change or
session revocation. The response includes `statusEmail` (`sent`, `skipped`,
`failed`, and an optional `reason`) and unsuccessful delivery is logged. This
synchronous flow does not automatically retry failed delivery.

Tests use a mocked mail transport; they do not email real users.
