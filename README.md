# Campus Lost-and-Found Tracker with Claim Verification

Pangasinan State University lost-and-found management for reporting, finding, verifying, and releasing campus items.

**Repository:** https://github.com/Jashie-01/campus-lost-and-found<br>
**Live URL:** https://campus-lost-and-found-vyy6.onrender.com<br>
**Architecture:** [`/architecture`](https://github.com/Jashie-01/campus-lost-and-found/blob/main/docs/architecture.html) · **AI comparison:** [`/compare`](public/compare.html)

ELEC3 Node.js Case Study (CS-02) · Pangasinan State University · BSIT · SY 2026-2027

---

## 1. Project title and description

**Campus Lost-and-Found Tracker with Claim Verification** is a full-stack web system that replaces scattered campus lost-and-found posts with one searchable record of found items.

The system lets students and faculty report and claim items, protects hidden ownership details, gives security staff tools to review claims and release items, and tracks every custody or claim action. Local development uses SQLite; hosted deployment uses PostgreSQL.

## 2. Problem statement, objectives and intended users

### Problem statement

Lost items are often reported through informal social-media posts. Public descriptions can be incomplete, and a claimant may not need to prove ownership before an item is handed over.

### Objectives

1. Provide one searchable list of campus found items with category, location, date, and status filters.
2. Keep ownership answers private while allowing claimants to answer the same category-specific prompts.
3. Give staff an evidence-based claim review and prevent unauthorized users from deciding claims or releasing items.
4. Issue a one-time claim code and QR code for approved claims, then record the final release.
5. Track item custody, aging, claims, and activity in an auditable workflow.
6. Support local SQLite and hosted PostgreSQL databases from the same application code.

### Intended users

| Role | Intended use |
|---|---|
| Student | Register, browse items, report found items, submit and withdraw claims, and view claim codes or QR codes |
| Faculty | Perform the same item-browsing and claim activities as students |
| Staff | Log items into custody, manage items and statuses, review claims, approve or reject claims, release items, and view reports |

## 3. Features

| Feature | Screenshot |
|---|---|
| Found-items search and filters for category, location, date range, and status | ![Found items](docs/screenshots/found-items.png) |
| Claimant's category-specific claim form | ![Category-specific claim form](docs/screenshots/claim-form.png) |
| Student and faculty “My Activities” view for claims and reported items | ![My Activities](docs/screenshots/my-claims.png) |
| Staff claim queue and release-by-code interface | ![Staff claims](docs/screenshots/staff-claims.png) |
| Side-by-side claim-review comparison | ![Claim review](docs/screenshots/claim-review.png) |
| Staff item management and status actions | ![Staff items](docs/screenshots/staff-items.png) |
| Unclaimed-item aging report with CSV export | ![Aging report](docs/screenshots/aging-report.png) |
| Login and account access | ![Login](docs/screenshots/login.png) |
| Staff can track an external forensic examination referral for an exact top-score tie | Seeded Allen and Mark tumbler case |

The images shown here were captured from the engineered blue/yellow interface. The old green-theme captures are not embedded.

Additional enforced behavior includes:

- One active claim per student or faculty member per item.
- A maximum of three pending claims per claimant.
- A finder cannot claim an item that they reported.
- Staff can approve or reject claims and approve one claim closes competing pending claims.
- Claimants cannot view the staff-only match score.
- Passwords are bcrypt hashes and authentication uses signed JWTs stored in an HTTP-only cookie.
- Private item answers are hidden from students and faculty.
- An exact top-score tie or unresolved concerns in other evidence can prompt staff to create an external examination referral. When at least two claims are pending, staff can request a review regardless of score differences; all pending claimants are included and staff document the reason.
- Staff track the appointment, item handoff, one examiner/lab reference, and the examiner finding; ownership decisions remain with staff.
- The app does not collect fingerprints, store biometric data, or perform forensic analysis. External examiners work outside the app; there is no examiner account role.

### External forensic referral workflow

When two or more pending claims tie for the highest answer score, staff review the claim details and other available evidence. Staff may also request an external examination when they remain uncertain for other reasons, even when there is no score tie. A second-review request is available whenever at least two claims are pending, regardless of score differences, and includes all pending claimants; staff document the reason. Staff manage the item-wide referral, appointment, handoff, and examiner finding from the item details page; each claim review links to that shared section while keeping its own comparison and decision controls. The staff-only **Referral Cases** page provides a list of active and previous cases. The **Appointments** page embeds the configured Google Calendar and provides a table with appointment and sync status. The embedded calendar is restricted by Google Calendar sharing permissions; staff must sign in to a Google account that has access. When configured, appointment, examiner/lab reference, and handoff-recipient updates sync automatically; staff can also use **Sync calendar** to update all app-managed referral events and remove events for closed or cancelled cases, or open the configured Google Calendar directly. This does not change unrelated events in that calendar. Calendar event descriptions include the item title, claimant names, examiner/lab name, and one examiner/lab reference. They do not include claimant contact details, private answers, examiner findings, or biometric data; claimants are not added as Calendar attendees. Claimant emails remain separate. Appointment emails show a readable Philippine-time date, direct claimants to the PSU Lost and Found Office at Pangasinan State University - Lingayen Campus, provide staff contact details, and link to My Activities. Staff must contact the examiner and arrange the examination outside the app; neither the website nor Calendar integration books a lab appointment. A qualified examiner performs any actual examination outside the app. Staff record the examiner's authorized finding and make the final ownership decision; a finding is not automatic proof of ownership.

The seeded **Blue tumbler - ownership review case** provides two fictional claimants with matching 100% answer scores so the referral workflow can be tried locally. It contains no simulated fingerprints or fabricated examiner report. The app stores no fingerprint images, templates, or biometric identifiers.

## 4. Tech stack

| Part | Technology |
|---|---|
| Language | JavaScript, ES modules |
| Runtime | Node.js 22.13 or newer |
| Backend framework | Express 5 |
| Database | SQLite through `node:sqlite` locally and in tests; PostgreSQL through `pg` with `DATABASE_URL` on Render |
| Frontend | HTML, vanilla JavaScript modules, Tailwind CSS 4 |
| Authentication | bcryptjs and JSON Web Tokens |
| Upload handling | Multer |
| Security middleware | Helmet and CORS |
| Testing | Node.js built-in `node:test` and `node:assert` |
| Hosting | Render Blueprint or Web Service |
| npm packages | Express, bcryptjs, cookie-parser, cors, helmet, jsonwebtoken, multer, pg |

## 5. System architecture

The architecture page is available at [`public/architecture.html`](public/architecture.html) and [`docs/architecture.html`](docs/architecture.html).

```text
Browser
  |
  | HTTPS / HTML / CSS / JavaScript
  v
Express 5 application
  | helmet -> CORS -> cookies -> JSON middleware -> logger -> authentication
  v
Routes -> Controllers -> Services -> Models
  |
  v
SQLite locally/tests OR PostgreSQL on Render

Server-side integrations:
  goQR -> PNG QR codes
  Cloudinary -> item photo storage when configured
  Brevo -> claim notifications when configured
```

Main folders:

```text
src/
  server.js             application entry point
  app.js                middleware, routes, static pages, and error handling
  config.js             environment and directory configuration
  routes/               REST endpoint definitions
  controllers/          HTTP request and response handlers
  models/               database operations
  services/             claim matching, status rules, aging, QR, email, and validation
  middleware/           authentication, upload, logging, and errors
  db/                   SQLite/PostgreSQL driver, schema, and seed data
  utils/                shared formatting and HTTP helpers
public/                 HTML pages, browser JavaScript, CSS, images, and uploads
test/                   Node.js test files
docs/                   architecture document, test evidence, and screenshots
ai-slop/                AI comparison area
```

## 6. Course topics map

| Syllabus topic | Where it is used |
|---|---|
| Variables, constants, types, operators, conditions, and loops | `seedDatabase()` and `buildUsers()` in [`src/db/seed.js`](src/db/seed.js); `validateItemInput()` in [`src/services/validation.js`](src/services/validation.js) |
| Functions and parameters | `normalize()` and `keywords()` in [`src/utils/text.js`](src/utils/text.js); `parseId()` and `withoutKeys()` in [`src/controllers/helpers.js`](src/controllers/helpers.js) |
| Arrays, objects, and array methods | `scoreClaim()` in [`src/services/claimMatching.js`](src/services/claimMatching.js); `buildAgingReport()` and `agingBucket()` in [`src/services/aging.js`](src/services/aging.js); `manualNextStatuses()` in [`src/services/itemStatus.js`](src/services/itemStatus.js) |
| String methods | `normalize()` and `keywords()` in [`src/utils/text.js`](src/utils/text.js); `generateClaimCode()` in [`src/services/claimCode.js`](src/services/claimCode.js); [`public/js/claim-review.js`](public/js/claim-review.js) uses string formatting in the browser |
| Callbacks | `requestLogger()` passes a callback to `fs.appendFile()` in [`src/middleware/logger.js`](src/middleware/logger.js); upload callbacks are in [`src/middleware/upload.js`](src/middleware/upload.js); `map()`, `filter()`, and event listeners appear throughout the project |
| Synchronous and asynchronous JavaScript | `agingBucket()` is synchronous and pure in [`src/services/aging.js`](src/services/aging.js); database controllers use `async`/`await`; `requestLogger()` writes asynchronously; startup directory setup uses `mkdirSync()` in [`src/server.js`](src/server.js) |
| Promises and async/await | `getQrPng()` in [`src/services/qr.js`](src/services/qr.js); `notify()` uses `.then()`, `.catch()`, and `.finally()` in [`src/services/events.js`](src/services/events.js); controllers use `async`/`await` |
| Error handling | `HttpError`, `badRequest()`, and related helpers in [`src/utils/httpError.js`](src/utils/httpError.js); `errorHandler()` in [`src/middleware/errorHandler.js`](src/middleware/errorHandler.js) |
| ES Modules and CommonJS awareness | The project uses ES Modules: `"type": "module"` in [`package.json`](package.json), with `import`/`export` in source. It does not use CommonJS `require()` or `module.exports`; these are the alternative Node.js module syntax taught in the course. |
| npm | [`package.json`](package.json) defines dependencies and the `start`, `dev`, `test`, `seed`, and CSS scripts |
| Built-in modules | `node:sqlite`, `node:fs`, `node:path`, `node:crypto`, `node:events`, and `node:url` |
| Web server and REST | [`src/app.js`](src/app.js) mounts the routers; endpoint handlers are registered in [`src/routes/`](src/routes/) |
| Middleware | `requestLogger()` in [`src/middleware/logger.js`](src/middleware/logger.js), authentication in [`src/middleware/auth.js`](src/middleware/auth.js), photo upload in [`src/middleware/upload.js`](src/middleware/upload.js), and `errorHandler()` in [`src/middleware/errorHandler.js`](src/middleware/errorHandler.js) |
| Git and GitHub | Repository branches, merges, and pull requests in the GitHub project |

## 7. RESTful API

The API returns JSON unless it is an image or CSV download. The standard error shape is `{ "error": "message" }`, with optional `details` for multiple validation failures. Authentication accepts the `lf_token` HTTP-only cookie or `Authorization: Bearer <token>`.

| Method | Path | Purpose | Body or query | Response | Access |
|---|---|---|---|---|---|
| POST | `/api/auth/register` | Create a student or faculty account | `name`, `email`, `password`, `role`, `idNumber` | `201 user`, `token` | Public |
| POST | `/api/auth/login` | Authenticate | `email`, `password` | `200 user`, `token` | Public |
| POST | `/api/auth/logout` | Clear login cookie | None | `204` | Public |
| GET | `/api/auth/me` | Current session | None | `200 user` | Logged in |
| PATCH | `/api/auth/profile` | Update current profile | `name`, `email`, `idNumber` | `200 user` | Logged in |
| PATCH | `/api/auth/password` | Change password | `currentPassword`, `newPassword` | `200 message` | Logged in |
| GET | `/api/items` | Search and list items | `q`, `category`, `location`, `status`, `from`, `to`, `page`, `limit` | `200 items`, pagination | Logged in |
| GET | `/api/items/mine` | List items reported by the current user | None | `200 items` | Logged in |
| GET | `/api/items/:id` | Item details and category questions | None | `200 item`, `questions`, claim state | Logged in |
| POST | `/api/items` | Report or log a found item | Multipart fields plus optional `photo` | `201 item` | Logged in |
| PUT | `/api/items/:id` | Edit an item | Same item fields | `200 item` | Staff |
| PATCH | `/api/items/:id/status` | Change item status | `status` | `200 item` | Staff |
| DELETE | `/api/items/:id` | Delete an item and related claims | None | `204` | Staff |
| POST | `/api/items/:id/claims` | Submit a claim | `answers`, `lostDetails` | `201 claim` | Student, faculty |
| GET | `/api/claims` | List the current user's claims or all claims for staff | Optional `status` | `200 claims` | Logged in |
| GET | `/api/claims/:id` | Claim detail; staff receive private verification data | None | `200 claim`, `item`, `match` | Claim owner or staff |
| PATCH | `/api/claims/:id/decision` | Approve or reject a claim | `decision`, `notes` required after an examiner finding or when rejecting | `200 claim` | Staff |
| POST | `/api/claims/release` | Complete release with a claim code | `claimCode` | `200 claim` | Staff |
| GET | `/api/claims/:id/qr` | Return a claim-code QR image | None | `200 image/png` | Claim owner or staff |
| DELETE | `/api/claims/:id` | Withdraw a pending claim | None | `204` | Claim owner |
| GET | `/api/items/:id/forensics` | Exact top-score tie and external referral history | None | `200 overview` | Staff |
| POST | `/api/items/:id/forensics/referrals` | Create a referral for an exact tie or staff-discretionary review | `reason`, optional `externalCaseId` (examiner/lab case or report reference); includes all pending claims | `201 referral`; `409` if fewer than two claims are pending or an active referral exists | Staff |
| PATCH | `/api/items/:id/forensics/referrals/:referralId` | Track the examiner/lab reference, appointment, item handoff, examiner finding, or cancellation | `externalCaseId`, `appointmentAt`, `itemHandoff` + `handoffRecipient`, `finding`, `findingClaimId`, `examinerNotes`, or `cancel` fields | `200 referral`; `400` invalid input; `409` invalid workflow step | Staff |
| GET | `/api/forensics/calendar-status` | Calendar configuration and direct Google Calendar link | None | `200 calendar` | Staff |
| GET | `/api/forensics/referrals` | List referral appointments and sync status | None | `200 referrals` | Staff |
| POST | `/api/forensics/calendar-sync` | Sync all app-managed referral appointments and clean up closed/cancelled events | None | `200 calendarSync` summary | Staff |
| POST | `/api/forensics/referrals/:referralId/calendar-sync` | Sync one referral event | None | `200 calendarSync` | Staff |
| GET | `/api/reports/aging` | Aging report or CSV | Optional `format=csv` | `200 report` or CSV | Staff |
| GET | `/api/reports/summary` | Item, claim, and user counts | None | `200 summary` | Staff |
| GET | `/api/categories` | Categories and ownership questions | None | `200 categories` | Public |
| GET | `/api/locations` | Campus location choices | None | `200 locations` | Public |
| GET | `/api/statuses` | Item statuses | None | `200 statuses` | Public |
| GET | `/api/status` | Health and database status | None | `200 status` | Public |

Status codes include `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `500`, and `502`. Validation and duplicate/limit errors use `409` or `400` as appropriate.

### Example JSON responses

Successful login:

```json
{
  "user": {
    "id": 21,
    "name": "Juan Dela Cruz",
    "email": "student@example.com",
    "role": "student",
    "id_number": "21-UR-1000"
  },
  "token": "<signed JWT>"
}
```

Found-item search:

```json
{
  "items": [
    {
      "id": 14,
      "title": "Blue tumbler",
      "category": "Bottles and Tumblers",
      "status": "in_custody"
    }
  ],
  "page": 1,
  "limit": 12,
  "total": 1,
  "pages": 1
}
```

Submitted claim:

```json
{
  "claim": {
    "id": 32,
    "item_id": 14,
    "status": "pending",
    "answers": [
      { "question": "What brand and color is it?", "answer": "Aquaflask, blue" },
      { "question": "Describe any stickers, dents or engravings.", "answer": "A dent near the bottom and a mountain sticker" },
      { "question": "What size is it?", "answer": "32 oz" }
    ]
  }
}
```

Validation error:

```json
{
  "error": "Title must be 3 to 100 characters.",
  "details": [
    "Title must be 3 to 100 characters.",
    "Description must be 10 to 1000 characters."
  ]
}
```

### Importable Postman collection

Import [`docs/campus-lost-and-found.postman_collection.json`](docs/campus-lost-and-found.postman_collection.json) into Postman. Its `baseUrl` collection variable is set to the live URL above; change it to `http://localhost:3000` for local testing. The collection includes public lookup requests, authentication, item and claim workflows, and staff reports. The sample login variables use the seeded demo accounts and `Password123`.

To try the full claim flow, run **List categories** and **List locations**, log in as staff, create a test item, log in as student, submit a claim, then log in as staff again to approve it, view its QR, and release it by claim code. Requests that create, update, approve, release, or delete records are manual—run them only when you intend to change the selected database. Do not run **Set test item status to donated** before the claim workflow.

## 8. External APIs

| API | Link | Purpose | Key required | Actual status |
|---|---|---|---|---|
| goQR | https://goqr.me/api/ | Generate claim-code PNG QR codes | No | Live call, with in-memory cache |
| Cloudinary | https://cloudinary.com/documentation/image_upload_api_reference | Store uploaded item photos | Yes | Configured in code; falls back to `public/uploads` without keys |
| Brevo | https://developers.brevo.com/reference/send-transac-email | Send claim and external-review notifications | Yes | Real sending requires `BREVO_API_KEY` and a verified `EMAIL_FROM`; otherwise email is reported as misconfigured |
| Google Calendar | https://developers.google.com/calendar/api/guides/overview | Sync referral appointments to a staff calendar | Service-account credentials | Optional; appointment list works without credentials, sync is enabled when configured |

Google Calendar needs a service account, not a public API key. Enable the Calendar API in Google Cloud, create a service-account key, and share the target staff calendar with the service-account email with **Make changes to events** permission. Set the service account email, private key, and calendar ID below in local `.env` or your hosting provider's environment settings. Do not commit the private key. The app uses the Asia/Manila time zone, creates one-hour events, and does not add claimants as attendees. If Google sync fails, the appointment remains saved in the app; staff can review errors in Appointments and use the bulk sync action to retry app-managed events.

Server API calls use a five-second timeout for general HTTP calls and fifteen seconds for photos. Integration failures return friendly errors and do not stop the rest of the application.

**Payment provider:** none. The system does not collect payments.

## 9. Installation and run

Requirements:

- Node.js 22.13 or newer
- Git
- PostgreSQL only when deploying with a hosted database; local development and tests use SQLite

```bash
git clone https://github.com/Jashie-01/campus-lost-and-found.git
cd campus-lost-and-found
copy .env.example .env
npm start
```

For macOS or Linux, copy the environment file with `cp .env.example .env`.

| Command | Purpose |
|---|---|
| `npm start` | Installs through `prestart`, then starts the server at `http://localhost:3000` |
| `npm run dev` | Runs with Node watch mode and loads `.env` |
| `npm test` | Runs the Node.js test suite |
| `npm run seed` | Drops and recreates the database tables, then loads sample data |
| `npm run build:css` | Builds and minifies Tailwind CSS |
| `npm run watch:css` | Rebuilds CSS on stylesheet changes |

The first server start creates the SQLite file and loads sample data if the database is empty. Node may print an SQLite experimental warning during startup; this is not an application startup failure.

## 10. Environment variables

Copy `.env.example` to `.env` and do not commit `.env`.

| Variable | Required | Example | Purpose |
|---|---|---:|---|
| `PORT` | No | `3000` | Local server port |
| `NODE_ENV` | Production | `production` | Enables production cookie behavior |
| `APP_URL` | Production | `https://campus-lost-and-found-vyy6.onrender.com` | CORS origin and email links |
| `JWT_SECRET` | Yes | Long random secret | Signs authentication JWTs |
| `DATABASE_URL` | Production | `postgresql://user:password@host/database?sslmode=require` | Uses PostgreSQL instead of SQLite |
| `SQLITE_FILE` | No | `data/lostfound.db` | Custom local SQLite path |
| `CLOUDINARY_CLOUD_NAME` | No | Cloudinary cloud name | Cloud photo storage |
| `CLOUDINARY_API_KEY` | No | Cloudinary API key | Cloud photo storage |
| `CLOUDINARY_API_SECRET` | No | Cloudinary API secret | Cloud photo storage |
| `BREVO_API_KEY` | When email is enabled | Brevo API key | Real transactional email |
| `EMAIL_FROM` | When Brevo is enabled | `Lost and Found <campuslostnfound10@gmail.com>` | Verified Brevo sender |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | When Calendar sync is enabled | Service account `client_email` | Identifies the Google service account |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | When Calendar sync is enabled | Service account `private_key` | Signs server-side Calendar API requests; preserve PEM newlines or use `\n` |
| `GOOGLE_CALENDAR_ID` | When Calendar sync is enabled | Target calendar ID | Calendar shared with the service account |

## 11. Database setup and sample data

Database implementation: [`src/db/schema.js`](src/db/schema.js), [`src/db/index.js`](src/db/index.js), and [`src/db/seed.js`](src/db/seed.js).

```text
users
  id, name, email, password_hash, role, id_number, created_at

categories
  id, name, questions

locations
  id, name, building

items
  id, title, description, category_id, location_id, location_details,
  date_found, photo_url, private_details, private_answers, status,
  reported_by, released_at, created_at, updated_at

claims
  id, item_id, claimant_id, answers, lost_details, match_score,
  status, claim_code,
  decided_by, decided_at, decision_notes,
  created_at, updated_at
forensic_referrals
  id, item_id, claim_ids, reason, external_case_id, appointment_at,
  item_handoff_at, handoff_recipient, item_handoff_by, finding,
  finding_claim_id, examiner_notes,
  google_calendar_event_id, calendar_sync_status,
  calendar_sync_error, calendar_synced_at, status, cancel_reason, requested_by, updated_by,
  created_at, updated_at
item_activity
  id, item_id, actor_id, action, details, created_at
```

The legacy `report_reference` column is retained for existing records. New referrals use `external_case_id` for the single examiner/lab reference.

Referral records contain workflow metadata and a staff-entered finding only; do not enter biometric data or upload examination evidence.

Run `npm run seed` to reset and seed the database. The server also runs `seedIfEmpty()` at startup.

Every sample password is `Password123` and is stored as a bcrypt hash.

| Table or role | Sample count |
|---|---:|
| Students | 20 |
| Faculty | 20 |
| Staff | 20 |
| Items | 37, including the seeded tied-claim case |
| Claims | At least 26 generated through the sample workflow |
| Item activity | At least 90 generated through the sample workflow |
| Categories | 11 |
| Locations | 15 |

| Role | Login email |
|---|---|
| Student | `student@example.com` |
| Faculty | `faculty@example.com` |
| Staff | `staff@example.com` |

## 12. Testing

Run:

```bash
npm test
```

The latest local test count and result are recorded in [`docs/test-results.txt`](docs/test-results.txt).

![Earlier historical test run showing 92 tests passed](docs/screenshots/test-results.png)

The `ai-slop` branch's existing suite also passed **70 tests across 22 suites**, with zero failures or cancellations. This is branch test evidence, not a test of a separately saved raw AI-generated implementation.

![AI-slop branch npm test output showing 70 tests passed, zero failures, and zero cancellations](docs/screenshots/ai-slop-test-results.png)

If a configured proxy intercepts requests to the local test server, exclude loopback before running tests in PowerShell:

```powershell
$env:NO_PROXY = 'localhost,127.0.0.1'
npm test
```

| Test file | Coverage |
|---|---|
| [`test/aging.test.js`](test/aging.test.js) | Aging buckets and report calculations |
| [`test/api.test.js`](test/api.test.js) | HTTP endpoints, authentication, authorization, claim workflow, and release flow |
| [`test/claimMatching.test.js`](test/claimMatching.test.js) | Match-score calculation and labels |
| [`test/dbMigration.test.js`](test/dbMigration.test.js) | SQLite schema migration behavior |
| [`test/externalApis.test.js`](test/externalApis.test.js) | goQR and Brevo request and error handling |
| [`test/forensics.test.js`](test/forensics.test.js) | Exact top-score tie detection |
| [`test/forensicsApi.test.js`](test/forensicsApi.test.js) | Staff-only referral creation, workflow stages, findings, and claim decisions |
| [`test/itemStatus.test.js`](test/itemStatus.test.js) | Item status transitions |
| [`test/text.test.js`](test/text.test.js) | Text, CSV, and date helpers |
| [`test/validation.test.js`](test/validation.test.js) | Registration, profile, item, claim, decision, and claim-code validation |

### Trying the external referral workflow

Use a disposable local SQLite database. With `DATABASE_URL` unset, run `npm run seed` (it drops and recreates the configured database). Sign in as staff, open either pending claim for **Blue tumbler - ownership review case**, and create an external referral with a reason. Then record an appointment, confirm the physical item handoff, enter the examiner/lab reference, and record the examiner finding. No real examiner is connected; the sample records only demonstrate the administrative tracking flow. The seeded accounts use `Password123`.

## 13. Deployment

### Render with Neon or another PostgreSQL provider

1. Create a PostgreSQL database and copy its connection string.
2. Push the repository to GitHub.
3. In Render, select **New > Blueprint** and use [`render.yaml`](render.yaml), or create a Web Service manually. The project URL supplied by the team is https://campus-lost-and-found-vyy6.onrender.com.
4. Set `NODE_ENV=production`, `APP_URL`, `JWT_SECRET`, `DATABASE_URL`, and optional Cloudinary/Brevo variables.
5. Use `npm install` as the build command and `npm start` as the start command.
6. Open the Render URL and test login, reporting, claiming, claim approval, QR generation, and release.

Render's free service can sleep after inactivity. PostgreSQL is required for durable hosted data because the free web service does not guarantee a permanent SQLite file. Cloudinary is recommended for durable photo uploads.

## 14. AI slop vs engineered comparison

The comparison page is implemented at [`public/compare.html`](public/compare.html), but the repository's comparison evidence is incomplete:

- The `ai-slop` branch is an earlier ancestor of `main`, not a separate unreviewed AI output. Its [`ai-slop/README.md`](ai-slop/README.md) contains instructions to save that output, but the folder has no generated implementation.
- Older green-theme feature captures are omitted from the feature list until they can be replaced with screenshots from the engineered blue/yellow UI. Their provenance as raw AI-generated output remains unconfirmed.
- A test run on the `ai-slop` branch passed **70 tests across 22 suites** with zero failures or cancellations; see [`docs/screenshots/ai-slop-test-results.png`](docs/screenshots/ai-slop-test-results.png). This records the branch's existing test suite, not a separately saved raw AI-generated implementation.
- No confirmed paired AI-slop/engineered desktop and phone screenshots have been recorded.

| Area | AI-slop / earlier branch | Engineered implementation |
|---|---|---|
| Code structure | Earlier branch exists; raw AI provenance is unconfirmed | Express routes, controllers, models, services, middleware, and data modules |
| Readability | Compare only after preserving the unedited generated output | Named helpers such as `scoreClaim()`, `canTransition()`, and `agingBucket()` |
| Validation and error handling | Capture the same invalid-input cases for comparison | Shared server validation, browser checks, and central JSON error handling |
| Security | Do not assume the earlier branch has the same protections | bcrypt passwords, JWT cookies, role checks, private answers, and environment-only secrets |
| Accessibility and responsiveness | Compare matching desktop and phone tasks | Form labels, keyboard focus, readable status text, touch targets, responsive layouts, and contained tables |
| Performance | No comparable measurements recorded | Paged item lists, QR caching, and background notification handling |
| Tests | `ai-slop` branch: 70 passed, 0 failed across 22 suites; not a separate raw AI output test | Current implementation: 98 passed, 0 failed across 30 suites |
| Documentation | AI-slop folder has instructions, not a saved generated implementation | README, API examples, test evidence, and architecture page |

For a fair comparison, first confirm that the `ai-slop` branch is the raw, unedited AI output. If it is, capture the same states from that branch and `main` at **1280 × 800 desktop** and **390 × 844 phone** sizes. If not, save the actual unedited AI output first:

1. Login page, including its initial loading/validation state.
2. Found-items page with search/filter controls and visible item cards.
3. Report-item form with required fields left blank and the resulting validation feedback.
4. Claim form and its required-field feedback.
5. Staff claim review, showing the same claim details and decision controls.

Use the same sample data and task in each version. Save clearly labeled pairs such as `ai-slop-login-desktop.png` and `engineered-login-desktop.png` under `public/images/compare/`. Do not describe the current green screenshots as AI-slop evidence.

## 15. AI usage disclosure

| Tool | Disclosure |
|---|---|
| GitHub Copilot | Used as a development assistant for code and UI iterations, debugging, and documentation. Team members are responsible for reviewing, testing, and accepting any suggestions used in the project. |

Record any other AI tools and implementation-time uses here as well, based on the project team's actual work.

## 16. Contributors

Contributors below are taken from the GitHub contributors and local Git author records.

| Name | GitHub username | Role or contribution |
|---|---|---|
| Yasmien | [@Asmir2004](https://github.com/Asmir2004) | UI and frontend updates; status, styling, profile, and password-related changes |
| Jashie | [@Jashie-01](https://github.com/Jashie-01) | Repository, project structure, README, UI, and integration work |
| verde | [@a-little-verde-told-me](https://github.com/a-little-verde-told-me) | Backend and verification features, location/category updates, database logic, and external email integration |
