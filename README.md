# Parcel Nexus

Parcel Nexus is a web app for condominium parcel operations. It replaces the
manual logbook with a record of each delivery, pickup and reported issue.

## Tech Stack

- React + Vite frontend
- Express.js backend
- PostgreSQL database
- Socket.IO for live notifications and collection updates
- Docker Compose for local development and Caddy for production HTTPS
- JWT authentication
- SMTP for system emails and standards-based Web Push for browser alerts
- Optional Python vision worker for Parcel Lens and Google Gemini for Parcy

## Where to Start in the Code

| Path | Purpose |
| --- | --- |
| `frontend/src/App.jsx` | Browser routes and the roles allowed to open each page |
| `frontend/src/pages/` | One file per screen (a route in `App.jsx`) |
| `frontend/src/components/` | Pieces of the screens, grouped by feature: `account`, `auth`, `chatbot`, `collection`, `common`, `dashboard`, `issues`, `landing`, `layout`, `parcels`, `settings` |
| `frontend/src/styles/` | CSS files, one per screen or feature, loaded by `styles.css` and the pages |
| `frontend/src/utils/` | Small formatting and helper functions used by the UI |
| `frontend/src/context/`, `hooks/`, `services/` | Shared UI state, reusable logic and API calls |
| `backend/src/server.js`, `app.js` | Server startup, scheduled jobs and route mounting |
| `backend/src/routes/`, `middleware/`, `controllers/`, `services/` | HTTP endpoints, access checks, request handling and business rules |
| `backend/src/utils/`, `templates/`, `realtime/` | Shared helpers, email templates and the Socket.IO server |
| `backend/src/db/migrations/` | Ordered PostgreSQL schema and data changes |
| `backend/src/config/paths.js` | Upload directories resolved from the backend, independent of where Node is started |
| `backend/shared/` | Labels, date formatting and other rules imported by both apps |
| `backend/vision/` | Optional image search worker, evaluation script and unit tests |
| `frontend/scripts/`, `backend/scripts/` | Local HTTPS, Web Push setup and demo-data tools; not run on startup |
| `frontend/docs/` | Short UI design notes (tables, modals, typography, filters) |

Request path on the backend: `routes/*.routes.js` (URL, sign-in and role check)
→ `controllers/*.controller.js` (reads the request, sends the response)
→ `services/*.service.js` (business rules and SQL; a few small controllers
query the database directly). The code says "dispute"
where the screens say "Issue", because the database tables are named `disputes`.

## Current Implemented Scope

The project currently includes:

- Accounts for Super Admin, Admin, Guard and Resident, with email activation, password reset and active devices
- Parcel registration by guards, with parcel rooms, courier details, barcode scanning and photos
- Parcel list, parcel details and admin-only CSV export
- QR collection: the resident selects parcels from one room, the guard verifies the labels, and the resident uploads photos and confirms. Extra parcels need a separate collection.
- Issue reporting and handling, with chat, photos and handler teams
- In-app, email and browser push notifications
- Dashboards, analytics and PDF reports
- Audit Trail with CSV export
- System Configuration: property details, parcel rooms, collection policy and AI Assistant
- Parcel Lens photo search (uses the optional vision service in `docker-compose.vision.yml`)
- Resident AI Assistant (Google Gemini)
- Landing, Help & Contact, Privacy Notice and Terms of Use pages

Super Admin manages admin accounts and the corresponding audit records. Admins
manage condominium operations and exports. Guards register, verify and handle
day-to-day issues without export controls. Residents see and act on their own
parcel and issue records. Access is also checked on the backend.

## Environment Setup

Create your local environment file from the example:

```bash
cp .env.example .env
```

Then update `.env` with your own local development values, such as database credentials, JWT secrets, seed user values, and Gmail SMTP values.

## Running The Project

Build and start all services:

```bash
docker compose up --build
```

Start services after they have already been built:

```bash
docker compose up
```

Stop services:

```bash
docker compose down
```

Local URLs:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:5000`
- PostgreSQL: `localhost:5432`

On a fresh database, run the migration and seed commands below before signing in.

To include Parcel Lens, start the optional vision worker alongside the app:

```bash
docker compose -f docker-compose.yml -f docker-compose.vision.yml up --build
```

The first startup can take longer while the vision worker loads its models.

### Local HTTPS for iPad/mobile camera testing

Browser camera access requires a secure HTTPS origin when Parcel Nexus is opened
from another device on the local network. HTTP remains the default development
mode. To enable trusted local HTTPS on macOS:

1. Install mkcert: `brew install mkcert`
2. Generate the local certificate: `./frontend/scripts/setup-local-https.sh`
3. Start the HTTPS override:

   ```bash
   docker compose -f docker-compose.yml -f docker-compose.https.yml up -d --force-recreate frontend
   ```

4. Open the LAN HTTPS URL printed by the setup script.

The certificate includes localhost, the Mac `.local` hostname, and the current
Wi-Fi IP without storing an IP address in source control. The frontend continues
to proxy `/api` and `/uploads` to the backend container.

For iPad trust, transfer only `frontend/.cert/rootCA.pem` to the iPad. Install the
downloaded profile in **Settings > General > VPN & Device Management**, then enable
full trust in **Settings > General > About > Certificate Trust Settings**. Never
transfer the mkcert `rootCA-key.pem` private key.

Return to normal HTTP mode with:

```bash
docker compose -f docker-compose.yml up -d --force-recreate frontend
```

## Database Setup

Run the database migrations:

```bash
docker compose exec backend npm run db:migrate
```

The runner records completed migrations and skips them on later runs. For an existing database without a migration history, take a backup and verify the last migration in the **consecutive set** already applied (including any data changes). Record that verified baseline before running pending migrations:

```bash
docker compose exec backend npm run db:migrate -- --baseline-through <verified-migration-filename>
docker compose exec backend npm run db:migrate
```

Use the full SQL filename. The baseline command records history only; it does not run migrations or repair a partially applied schema.

Check that the tables exist:

```bash
docker compose exec postgres psql -U parcel_nexus_user -d parcel_nexus -c "\dt"
```

## Development Seed

Create one development `SUPER_ADMIN` account:

```bash
docker compose exec backend npm run db:seed:superadmin
```

The seed script uses values from your local `.env`. Real credentials are not hardcoded in the source code.


## Email Sending

Parcel Nexus uses Gmail SMTP with a Google App Password for system emails such as password reset and account activation.

SMTP credentials must be stored only in the local `.env` file. They should not be committed, written into README examples, or uploaded to GitHub.

## Native Web Push

Parcel Nexus uses standards-based Web Push with a service worker and VAPID. It
does not use Firebase. Generate one stable VAPID key pair for each environment:

```bash
docker compose exec backend npm run webpush:generate-vapid
```

Store `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`, and `VAPID_PRIVATE_KEY` in the local
environment only, then recreate the backend container. Never commit the private
key and never generate a new key pair on every server start, because existing
browser subscriptions are bound to the original public key.


## Resident AI Assistant

`POST /api/chatbot/message` reuses JWT authentication and allows Residents only.
The official Google Gen AI SDK uses configurable `GEMINI_MODEL` (default
`gemini-3.5-flash-lite`) and backend-only `GEMINI_API_KEY`. Configure the key
privately in your environment and recreate the backend; no `.env` files are
automatically changed. Missing Gemini configuration does not stop other modules.

Personalized answers use bounded, read-only tools scoped to the authenticated
Resident's own parcels. The assistant cannot change records or generate collection QR
tokens. Admins can turn it on or off in System Configuration. Requests/history, tool calls, tokens, timeouts and request rates
are bounded; conversations are not persisted. Existing HTTP/HTTPS `/api`
proxying, notifications and business workflows are unchanged.

Keep `GEMINI_API_KEY` server-side; never use a `VITE_` variable for it. With
Docker Compose, apply changes with
`docker compose up -d --no-deps --force-recreate backend`.
Review the provider's data terms before using real parcel data in a free-tier
evaluation.

## Production Deployment

Development uses `docker-compose.yml`. A Linux server (Ubuntu VPS with Docker) uses `docker-compose.prod.yml`, which:

- builds the frontend once and serves it with Caddy, which obtains and renews the HTTPS certificate automatically
- runs the backend in production mode without auto-reload
- keeps the backend and PostgreSQL off the public internet (only ports 80 and 443 are open)
- stops with a clear message if a required setting is missing

1. Point your domain's DNS record to the server, and allow ports 80 and 443 in its firewall.
2. Copy the project and create `.env` on the server. Production also needs:

   ```bash
   SITE_ADDRESS=parcels.example.com
   FRONTEND_URL=https://parcels.example.com
   POSTGRES_PASSWORD=<openssl rand -hex 24>
   JWT_ACCESS_SECRET=<openssl rand -hex 48>
   ```

   Use a hex password for PostgreSQL so it is safe inside the database URL.

3. Start the stack. The backend applies pending migrations before accepting requests, and Caddy waits for the backend's database health check. On a new database, seed Super Admin after supplying the `SEED_SUPER_ADMIN_*` values in `.env`:

   ```bash
   docker compose -f docker-compose.prod.yml up -d --build --wait
   docker compose -f docker-compose.prod.yml exec backend npm run db:seed:superadmin
   ```

   Add `-f docker-compose.vision.yml` after the production file to include Parcel Lens.

   Deploy a committed release that includes the production Dockerfiles, Caddyfile,
   Compose files, lockfiles, source files and migrations. A Git checkout does not
   include untracked local files.

Uploaded photos and the database are kept in Docker volumes, so rebuilding or restarting keeps them. Some providers block outgoing email port 587; use an SMTP service that offers port 2525 in that case.

Before upgrading a live deployment, back up PostgreSQL and both upload volumes. Test restoring them together in a separate environment. Before inviting residents, verify activation and reset email delivery, browser push over public HTTPS, and a physical QR handover. Test Parcy and Parcel Lens on the target server if you enable them.

## Verification

Run `npm ci` at the repository root, then `npm run build --workspace frontend`.
For the vision unit tests, use Python with Pillow, NumPy and OpenCV installed.
The tests use sample images and mocks; they do not start the model worker:

```bash
python -m unittest discover -s backend/vision
```

Before a demo, check sign-in with each role, parcel registration and collection,
issue handling, and admin-only exports using demo accounts and parcels.

## Local Data

- Do not commit `.env`.
- Do not commit real uploaded files.
- Do not commit `node_modules`.
- Do not use `docker compose down -v` unless you intentionally want to delete local PostgreSQL data.
