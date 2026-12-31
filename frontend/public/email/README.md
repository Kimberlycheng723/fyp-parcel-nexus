# Email illustrations

The five `account-*.jpg` images are the supplied account artwork. The six
`notice-*.jpg` images are the approved parcel, reminder, collection, record,
issue, and security illustrations with pale blue backdrops.

The shared email template displays the images at their natural aspect ratio.
When `EMAIL_ASSET_BASE_URL` (or `FRONTEND_URL`) is public HTTPS, the email loads
the matching JPEG from `/email/` without an attachment. For local URLs the
backend embeds the matching JPEG from `backend/assets/email` instead. Keep
both copies in sync when changing the artwork.
Email buttons still use `FRONTEND_URL`.
