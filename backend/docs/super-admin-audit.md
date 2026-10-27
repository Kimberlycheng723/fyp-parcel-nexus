# Super Admin Accounts and Audit Trail

Super Admin manages Admin accounts through the shared compact account table, sorting, filters, export and account forms. Creation remains limited to Admin accounts; it does not grant access to creating Guard or Resident accounts. The redundant role-description box is removed.

The avatar menu opens the shared personal Settings modal (My Profile, Security and Notifications). On mobile, Settings uses the same full-page menu and Back navigation as other roles. Legacy `/profile` and `/settings` URLs redirect Super Admin to personal Settings over Accounts, not the condo System Configuration page. The sidebar contains Accounts and Audit Trail without section headings.

## Audit Access

`GET /audit-logs` and `GET /audit-logs/export` permit Super Admin. Both apply the same server-side scope before search, date, action or role filters:

- Admin account creation, updates, activation and deactivation, including recorded Admin self-profile changes.
- The signed-in Super Admin's own profile, sign-in, sign-out, password and email-change events.
- No condo parcel or issue operations, Guard/Resident account management, or another user's sign-in/security history.

Admin/Guard audit views do not expose Super Admin actor records or Super Admin account metadata. Guards remain unable to export. Residents remain unable to access audit records. Sensitive audit metadata continues to be sanitized.

Migration `037_super_admin_audit.sql` extends the audit actor-role constraint. Super Admin actions were previously skipped by the audit writer; the new writer records them normally. Existing records are preserved, but previously skipped events cannot be reconstructed and are not backfilled.

Checks: `backend/tests/super-admin-audit.test.js` (set `SUPER_ADMIN_AUDIT_INTEGRATION=true` for isolated database coverage), `frontend/tests/super-admin-audit.browser.mjs`, `frontend/tests/accounts.browser.mjs`, and `frontend/tests/personal-settings-navigation.browser.mjs`.
