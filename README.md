# SentinelX

SentinelX is a React and Express application for documenting digital fraud incidents, managing investigations, and providing preliminary AI supported triage. User accounts can submit reports, attach evidence, and follow case updates. Administrators can review all cases, add investigation notes, assign cases, update statuses, manage user accounts, review evidence, and run cached Gemini assessments.

AI assessments are advisory. They are not proof of a crime, a legal determination, or a substitute for an official investigation.

## Project layout

```text
backend/       Express API, MongoDB models, auth, evidence, Gemini service
frontend/      React/Vite client and role specific workspaces
render.yaml    Render backend deployment blueprint
```

## Requirements

- Node.js 20 or newer
- MongoDB (local or MongoDB Atlas)
- A Gemini API key for AI assessments; other app features work without it

The server uses the official `@google/genai` package. Gemini receives only a trimmed incident category, a redacted narrative, payment method, reported loss, and a flag that a transaction reference exists. Direct account identifiers, evidence files, and transaction references are omitted. The current JavaScript SDK and structured JSON output documentation are available in the [Google Gen AI SDK guide](https://googleapis.github.io/js-genai/) and [Gemini structured output guide](https://ai.google.dev/gemini-api/docs/structured-output).

## Local setup

1. Install dependencies:

   ```sh
   cd backend && npm ci
   cd ../frontend && npm ci
   ```

2. Copy the project-root `.env.example` to project-root `.env`. Set `MONGODB_URI` and a long random `JWT_SECRET`. Add `GEMINI_API_KEY` to enable AI assessments. Keep real secrets out of Git.

3. Frontend and backend read the same project-root `.env`. Vite exposes only variables prefixed with `VITE_`; backend secrets remain server-side. The default `VITE_API_URL=/api` uses the Vite proxy to reach the local backend.

4. Start the API and client in separate terminals:

   ```sh
   cd backend && npm run dev
   cd frontend && npm run dev
   ```

5. Create an administrator through the trusted seed command. Set `ADMIN_NAME`, `ADMIN_EMAIL`, and a unique `ADMIN_PASSWORD` (at least 12 characters) in the backend environment, then run:

   ```sh
   cd backend && npm run seed:admin
   ```

   Public registration always creates a standard user. The seed script will not promote or overwrite an existing account.

## Environment variables

### Backend

| Name | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string. |
| `JWT_SECRET` | Private signing key for one day access tokens. Use a long random value. |
| `GEMINI_API_KEY` | Optional Gemini API key, used only by the backend. |
| `GEMINI_MODEL` | Optional model name; defaults to `gemini-3.5-flash-lite`. |
| `PORT` | API port; defaults to `5000`. |
| `CLIENT_URL` | Allowed client origin(s), comma separated. Local default is `http://localhost:5173`. |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Seed command inputs. Set only while running the one-time seed command; not required by the API server. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Optional outbound SMTP for registration, incident confirmation, status updates and consented acknowledgement PDF delivery. |
| `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM` | Preferred Gmail service authentication. `EMAIL_PASS` is a Gmail App Password, with optional copied spaces removed automatically. |
| `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIREBASE_SERVICE_ACCOUNT_BASE64`, or `GOOGLE_APPLICATION_CREDENTIALS` | Optional Firebase Admin service-account JSON string, its Base64-encoded form, or path to a private local key file (relative to the project root). Keep credentials private and never put them in Vite variables. |

### Frontend

| Name | Purpose |
| --- | --- |
| `VITE_API_URL` | API base URL including `/api`. For example `https://api.example.com/api`. |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | Public Firebase web-app configuration for optional Google popup sign-in. Leave blank to keep Google sign-in gracefully disabled. |

The JWT is stored in an `HttpOnly`, `SameSite` cookie and is never returned to frontend JavaScript. The client persists only the account display data in local storage and revalidates it with `/api/auth/profile` on page load. Browser cookie writes also validate the configured client origin. Existing bearer tokens from the earlier app version remain accepted until they expire. Use HTTPS in production.

## Optional Google sign-in

Create a Firebase project, enable Google as an Authentication provider, register the web client, and add the frontend domain to Authorized domains. Put the Firebase web config values (`VITE_FIREBASE_*`) in the project-root `.env` (or Vercel environment settings). For the backend, use `GOOGLE_APPLICATION_CREDENTIALS=backend/firebase-service-account.json`, `FIREBASE_SERVICE_ACCOUNT_JSON`, or `FIREBASE_SERVICE_ACCOUNT_BASE64`; store credentials in an ignored file or backend secret store, never Vite variables. Google-authenticated accounts are always standard users. Existing email accounts are not auto-linked; users must authenticate with the existing method. If either side is unconfigured, the normal email/password flow remains available.

## Complaint acknowledgement PDFs and email

After MongoDB stores a complaint, the backend creates an informational PDF under the private `backend/uploads/.reports` directory on the existing evidence volume. It includes the reference, submitted details, masked contact fields, evidence filenames, status, Indian reporting resources, and a clear non-government-document disclaimer. Users download it from the submission confirmation or My Complaints; authorized admins can access it from case details. After an AI assessment, an administrator can create and download a versioned updated PDF. Reports contain no internal administrator notes. Mount persistent private storage for `backend/uploads` in production.

SMTP is optional. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` in the project-root `.env`. `SMTP_USER` and `SMTP_FROM` must be the same Gmail mailbox unless the From address is a configured Gmail alias. For Gmail, use `smtp.gmail.com`, port `587`, `SMTP_SECURE=false`, and a 16-character Google App Password (not the normal Gmail password); spaces copied from Google are removed automatically. Google requires 2-Step Verification before an App Password can be created. In Administrator Settings, **Verify email connection** tests server access and authentication without sending a message. After it passes, submit a test report to an inbox you control to verify delivery. Emails are generated when: a user registers (registration email); a user submits an incident without requesting the acknowledgement PDF by email (incident confirmation); a user consents to the acknowledgement PDF email (PDF attachment); an administrator changes a case status (status update); or an administrator adds an investigation note (investigation update). API responses distinguish mail-server acceptance, unavailable SMTP, and failed sending; SMTP acceptance does not guarantee inbox delivery. Email failures do not undo stored account or case changes. SMTP sending is best effort within the running API process; use a durable queue before relying on delivery guarantees at high volume. Password reset emails and password reset routes are not currently implemented.

Administrator case status changes and investigation notes are recorded in the `AuditLog` collection with the administrator reference, previous/new values where applicable, case reference, and timestamp. Case status history remains on the incident for the user timeline.

## API outline

- `POST /api/auth/register`, `POST /api/auth/login`, `GET/PATCH /api/auth/profile`
- `POST /api/incidents`, `GET /api/incidents/my`, `GET /api/incidents/:caseId`
- `POST /api/incidents/:caseId/evidence`, `GET /api/incidents/:caseId/evidence/:storageName`
- Administrator only: `GET /api/incidents`, `PATCH /api/incidents/:caseId/status`
- Administrator only: `/api/admin/dashboard`, `/api/admin/analytics`, `/api/admin/activity`, `/api/admin/users`, `/api/admin/evidence`, assignment, notes, Gemini assessment, versioned updated-PDF routes, and `GET /api/admin/incidents/export` (optional `caseId`, `status`, `incidentType`, `severity`, `fromDate`, `toDate`, and `search` filters)
- User scoped: `GET /api/notifications`, `PATCH /api/notifications/:id/read`, and `PATCH /api/notifications/read-all`
- User scoped: `GET /api/incidents/my/summary` uses MongoDB aggregation for complete per-user status totals and returns recent complaints/notifications; `GET /api/incidents/:caseId/acknowledgement` verifies complaint ownership before download.
- Optional Google sign-in: `POST /api/auth/firebase` verifies the Firebase ID token server-side, creates only standard-user accounts, and issues the same HttpOnly JWT cookie.
- Administrator only: `POST /api/admin/incidents/:caseId/acknowledgement` creates a new versioned acknowledgement after an AI assessment.
- `GET /api/health`

Evidence is not served as a static directory. Uploads are limited to PDF, JPG, PNG, and plain text, at 10 MB per file and five files per request. Evidence metadata references each owning incident; download authorization checks the incident owner or admin role. For production, mount durable private storage at `backend/uploads` or move the evidence adapter to private object storage before deploying to an ephemeral filesystem.

## Checks

```sh
cd frontend && npm run lint && npm run build
cd backend && npm test
```

The backend smoke checks do not require MongoDB. They verify health response shape, unauthenticated access denial for protected APIs, role-guard behavior, AI missing-key handling and redaction, and JSON 404 behavior. Full registration, login, record isolation, status, evidence, and dashboard aggregation checks require a reachable MongoDB instance and valid test accounts; Gemini calls also require a valid API key and enabled model. PDF generation itself does not require MongoDB or Gemini.

## Deploying

### Backend on Render

The included `render.yaml` defines the API service, build/start commands, `/api/health` check, and a persistent evidence disk. Configure `MONGODB_URI`, `JWT_SECRET`, `CLIENT_URL`, and optionally `GEMINI_API_KEY` and `GEMINI_MODEL` in the Render service environment. Set `CLIENT_URL` to the deployed Vercel origin, with no trailing slash. Render provides `PORT` automatically. Add the admin seed variables only when running the one time seed command; do not leave the admin password set as an ongoing runtime secret.

The evidence disk requires a Render plan that supports persistent disks. Store generated reports on a persistent private disk as well (or use private durable object storage); local container storage can be lost on redeploy. Add SMTP/Firebase/Gemini values in Render's environment dashboard as applicable, never in source control. For Vercel, configure `VITE_API_URL` and the four public `VITE_FIREBASE_*` values in Project Settings. Keep the Firebase Admin JSON and SMTP credentials exclusively in Render backend secrets.

### Frontend on Vercel

Create a Vercel project with the `frontend` directory as the root, build command `npm run build`, and output directory `dist`. Set `VITE_API_URL=/api`. `frontend/vercel.json` proxies API requests through the same Vercel origin to the Render API; update its destination if you rename the Render service. The same-origin proxy keeps the secure session cookie first-party. The final rewrite sends client routes to the SPA entry point.

### MongoDB Atlas

Create a database user with access limited to the application database, configure network access for the backend host, and copy the Atlas connection string into `MONGODB_URI`. Do not expose that URI in frontend variables or commit it.
