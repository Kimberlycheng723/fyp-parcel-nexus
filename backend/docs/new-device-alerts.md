# New-Device Sign-In Alerts

## Delivery and Preferences

`NEW_DEVICE_SIGN_IN` is available for Residents, Guards, Admins and Super Admins. It defaults to required in-app delivery plus enabled email and browser push. Email and push can be changed independently under Settings > Notifications > New Device Sign-ins. In-app delivery cannot be disabled, including through direct API requests or database writes.

The alert identifies the browser/OS and Malaysia login time, with a Review active sessions link. Email goes to the currently registered address, never a pending email change. Live in-app delivery excludes the newly created session; the account still retains the alert in its notification history. Push targets a snapshot of previously active subscriptions, scoped to the same account, rather than subscriptions added after this sign-in. The link opens Security's Active devices section on desktop and mobile, and survives sign-in when the recipient is signed out. No location or IP claim is made.

Email needs configured SMTP. Browser push needs configured VAPID keys, an existing subscription and browser permission. Tests use stream/mock transports and do not deliver real messages.

## Recognition and Deduplication

After successful password authentication, a 256-bit random `pn_browser` cookie recognises that browser. It is HttpOnly, host-only, SameSite=Lax, scoped to `/api`, Secure in production and renewed for 180 days after each successful sign-in. Only its SHA-256 hash is stored, separately for each account and browser/OS family. Browser version upgrades do not change the family; no fingerprint or user-supplied device name establishes trust. Clearing cookies, private browsing, a different browser family, expired recognition or remote revocation makes the browser unrecognised again. The cookie is recognition only, never authentication, and does not extend the one-hour access token or change Remember Me.

A brand-new account's first sign-in establishes the baseline without an alert because there are no previously registered sessions. Existing accounts with session history alert on their first unrecognised sign-in after rollout. Failed password attempts do not register recognition, set cookies or generate new-device alerts.

Recognition and in-app alert persistence share a transaction and an account row lock. Unique account/hash/family records plus a recognition version and notification deduplication key prevent duplicate events from concurrent/retried recognised logins. The session is checked again under the lock so concurrent remote revocation cannot re-trust a revoked sign-in. Email/push use the existing isolated channel adapters after commit; transport failure does not erase the in-app alert or fail a completed sign-in.

Normal logout and session expiry retain recognition for routine future logins. Targeted remote sign-out revokes the relevant browser recognition. Sign out of all other devices preserves only the current browser's recognition. Account-wide sign-out and password reset revoke all recognition. Renaming a device is cosmetic and does not change its recognition key.

## Database and Tests

Migration `035_new_device_sign_in_alerts.sql` adds `recognized_browsers`, the session association, notification constraints and preference triggers/defaults. For an existing installation apply this migration once; for a fresh database apply the full ordered migration set. The local workspace database has been updated without sending alerts or modifying existing account credentials.

`SECURITY_ALERTS_INTEGRATION=true node --test tests/new-device-alerts.test.js` creates and removes its own `parcel_nexus_security_codex_*` database. It tests real HTTP sign-in/cookies, baseline, routine/version-upgrade suppression, simultaneous sign-ins, changed browser family, all channels, independent opt-outs, mandatory in-app policy, remote revocation, trust expiry and defaults across roles. SMTP and web push are mocked.

Frontend checks: `frontend/tests/security-alerts.test.js` validates safe fixed destinations; `frontend/tests/security-alerts.browser.mjs` checks all roles, mobile/desktop preferences, mandatory in-app state, disabling push without requesting permission, notification navigation, same-page deep links and a signed-out-to-sign-in-to-Active-Sessions flow.
