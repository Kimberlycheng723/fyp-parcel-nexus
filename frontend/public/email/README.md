# Email illustrations

The five `account-*.jpg` images are the supplied account artwork. The six
`notice-*.jpg` images are the approved parcel, reminder, collection, record,
issue, and security illustrations with pale blue backdrops.

The shared email template displays the images at their natural aspect ratio.
The backend embeds the matching JPEG from `backend/assets/email` as an inline
image so recipients do not have to load it from the website. Keep both copies
in sync when changing the artwork. A public HTTPS `EMAIL_ASSET_BASE_URL` (or
`FRONTEND_URL`) can serve `/email/` as a fallback if the backend asset is missing.
Email buttons still use `FRONTEND_URL`.
