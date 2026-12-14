# Campus Lost-and-Found Tracker with Claim Verification

One place for found items on campus, where owners prove an item is theirs before staff release it.

**Live URL:** https://YOUR-APP.onrender.com (replace after deploying) · **Architecture:** `/architecture` · **AI slop comparison:** `/compare`

ELEC3 Node.js Case Study (CS-02) · Pangasinan State University · BSIT IV · SY 2026-2027

---

## 2. Problem statement, objectives and users

**Problem.** Lost items are posted in scattered Facebook groups, and anyone can claim them without proof of ownership.

**Objectives**

1. Give the campus one searchable list of found items, filtered by category, location and date.
2. Hide identifying details from the public so only the true owner can describe them.
3. Have reporters and claimants answer the same category-specific ownership questions, then let staff compare their answers and decide.
4. Release items only against a one-time claim code, and keep an audit log of every step.
5. Show staff which items have waited longest (aging report) so old items can be donated.

**Intended users**

| Role | What they do |
|---|---|
| Student | Browse and search, report found items, claim items, withdraw claims, get claim code and QR |
| Faculty | Same as students |
| Security/office staff | Log items into custody, record private answers and notes, review and decide claims, release items, manage items, run the aging report |

## 3. Features

| Feature | Screenshot |
|---|---|
| Found items with search and filters (category, location, date range), paging | ![Found items](docs/screenshots/found-items.png) |
| Reporters record private answers to category questions; claimants see the same questions without those answers | ![Claim form](docs/screenshots/claim-form.png) |
| My Activities: claim status, rejection reason, claim code, QR code, and reported items | ![My Activities](docs/screenshots/my-claims.png) |
| Staff claims dashboard with counts and release-by-code | ![Staff claims](docs/screenshots/staff-claims.png) |
| Claim review: reporter and claimant answers side by side, matched words highlighted, advisory score | ![Claim review](docs/screenshots/claim-review.png) |
| Items management: status changes, edit, delete, activity log | ![Items](docs/screenshots/staff-items.png) |
| Unclaimed-item aging report with CSV export | ![Aging report](docs/screenshots/aging-report.png) |
| Works on phones | ![Phone](docs/screenshots/phone-found-items.png) |

Other rules the system enforces: one active claim per user per item, at most 3 pending claims per user, finders cannot claim items they reported, approving one claim closes the other pending claims, and claimants never see the match score.

All roles can update their own name, email and ID number, and change their password from the Profile page. Role changes are not available through self-service.

## 4. Tech stack

| Part | Choice |
|---|---|
| Language and runtime | JavaScript (ES Modules), Node.js 22 LTS (22.13 or newer) |
| Framework | Express 5 |
| Database | PostgreSQL (free Neon database) on Render; built-in `node:sqlite` locally and in tests |
| Frontend | HTML pages with vanilla JavaScript modules; Tailwind CSS 4 (built to `public/css/app.css`) |
| npm packages | express, helmet, cors, cookie-parser, jsonwebtoken, bcryptjs, multer, pg; dev: tailwindcss, @tailwindcss/cli |
| Testing | Node.js built-in test runner (`node:test`, `node:assert`) |
| Hosting | Render free web service |

## 5. System architecture

The architecture page is inside the app at **`/architecture`** and in this repository at **`docs/architecture.html`**.

```
Users (student, faculty, staff)
   │  HTTPS · browser
Render (npm start) ── GitHub
   │  HTML · CSS · JS
Frontend: public/*.html + public/js/*.js (Tailwind)
   │  fetch · JSON · httpOnly JWT cookie
Backend: Express app → middleware → routes → controllers → services → models
   │  SQL
Data: users, items, claims, item_activity, categories, locations
   │  HTTPS (server only, 5 s timeout)
External APIs: goQR · Cloudinary · Brevo
```

Folder structure:

```
src/
  server.js            starts the app (loads .env, database, auto-seed)
  app.js               Express app, middleware order, routes, error handler
  config.js            settings from environment variables
  routes/              authRoutes, itemRoutes, claimRoutes, reportRoutes, lookupRoutes
  controllers/         authController, itemController, claimController, reportController, lookupController
  services/            validation, claimMatching, itemStatus, aging, claimCode, qr, photoStorage, email, events
  middleware/          logger, auth (requireAuth, requireRole), upload (multer), errorHandler
  models/              userModel, itemModel, claimModel, activityModel, lookupModel
  db/                  index.js (pg + sqlite drivers), schema.js, seed.js
  utils/               httpError, text, csv, dates
  styles/input.css     Tailwind source
public/                pages, js/, css/app.css, uploads/
test/                  *.test.js
docs/                  architecture.html, test-results.txt, screenshots/
ai-slop/               unreviewed AI version (see section 14)
```

## 6. Course topics map

| Syllabus topic | File and function |
|---|---|
| Variables, constants, data types, operators, conditionals, loops, arrays, objects | `src/services/aging.js` `buildAgingReport()`; `src/db/seed.js` `seedDatabase()` (for loop, status pattern); `src/services/validation.js` `validateItemInput()` |
| Functions, parameters, return values, arrow functions, built-in methods | `src/utils/text.js` `normalize()` (`toLowerCase`, `replace`, `trim`), `keywords()` (`split`, `filter`, `map`, `Set`); `src/controllers/helpers.js` `withoutKeys()` (`Object.entries`, `Object.fromEntries`) |
| Arrays and array methods (case study focus) | `src/services/claimMatching.js` `scoreClaim()` (`flatMap`, `filter`); `aging.js` (`map`, `sort`, `reduce`, `forEach`, `find`); `itemStatus.js` `canTransition()` (`includes`) |
| String methods (case study focus) | `src/utils/text.js`; `src/services/claimCode.js` `isClaimCodeFormat()`; `public/js/claim-review.js` `highlight()` |
| Callback functions | `src/middleware/logger.js` `fs.appendFile(path, data, callback)`; `src/services/events.js` `claimEvents.on('claim:approved', listener)`; `src/middleware/upload.js` `fileFilter(req, file, cb)`; array callbacks everywhere |
| Sync vs. async, blocking vs. non-blocking | Async: every database call (`src/db/index.js` `query()`), `getQrPng()`, `savePhoto()`. Sync on purpose: `agingBucket()` (pure calculation) and `fs.mkdirSync` in `server.js` (runs once before requests). The logger uses non-blocking `fs.appendFile` so requests never wait for the disk |
| Promises `.then/.catch/.finally` | `src/services/events.js` `notify()` |
| async/await | All controllers, e.g. `claimController.js` `createClaim()`; `src/services/qr.js` `getQrPng()` |
| Error handling: throw, try...catch...finally, async errors | `src/utils/httpError.js` `HttpError`; `qr.js` try/catch around `fetch`; `public/js/login.js` try/catch/finally; `src/middleware/errorHandler.js` `errorHandler()` (one JSON format) |
| Modules (ES Modules, CommonJS awareness) | `"type": "module"` in `package.json`; every file uses `import`/`export`. CommonJS packages (`jsonwebtoken`, `cors`) are imported with ES syntax |
| npm and package.json | `package.json`: dependencies, devDependencies, scripts `prestart`, `start`, `dev`, `test`, `seed`, `build:css` |
| Built-in modules | `fs`, `path` (`reportController.js` CSV export, `photoStorage.js` uploads, `logger.js`); `crypto` (`claimCode.js` `randomBytes`, `photoStorage.js` `randomUUID`, `createHash`); `events` (`events.js`); `url` (`config.js` `fileURLToPath`); `node:sqlite` |
| Web server, HTTP methods, REST, JSON | `src/app.js`, `src/routes/*` (GET, POST, PUT, PATCH, DELETE under `/api`) |
| Middleware: built-in, custom, third-party, error-handling | Built-in `express.json()`, `express.static()`; custom `requestLogger`, `requireAuth`, `requireRole`; third-party `helmet`, `cors`, `cookie-parser`, `multer`; error-handling `errorHandler` (all in `src/app.js`) |
| Git and GitHub | This repository: feature branches, pull requests, commits from every member |

## 7. RESTful API

All endpoints return JSON. Errors always look like `{ "error": "message" }` (plus `details` when several fields are wrong). Log in first; the API reads the `lf_token` cookie, or `Authorization: Bearer <token>` (Postman: copy `token` from the login response).

| Method | Path | Description | Request body | Sample response | Role |
|---|---|---|---|---|---|
| POST | `/api/auth/register` | Create a student/faculty account | `{ "name", "email", "password", "role": "student", "idNumber" }` | `201 { "user": {...}, "token": "..." }` | Public |
| POST | `/api/auth/login` | Log in | `{ "email", "password" }` | `200 { "user": {...}, "token": "..." }` | Public |
| POST | `/api/auth/logout` | Log out | none | `204` | Any |
| GET | `/api/auth/me` | Current user | none | `200 { "user": { "id": 1, "role": "student" } }` | Logged in |
| PATCH | `/api/auth/profile` | Update your own name, email and ID number | `{ "name", "email", "idNumber" }` | `200 { "user": {...} }` | Logged in |
| PATCH | `/api/auth/password` | Change password after verifying the current password | `{ "currentPassword", "newPassword" }` | `200 { "message": "Password updated successfully." }` | Logged in |
| GET | `/api/items` | List/search items. Query: `q`, `category`, `location`, `status`, `from`, `to`, `page`, `limit` | none | `200 { "items": [...], "page": 1, "total": 20, "pages": 2 }` | Logged in (students/faculty see only claimable items) |
| GET | `/api/items/mine` | Items I reported | none | `200 { "items": [...] }` | Logged in |
| GET | `/api/items/:id` | Item details and category questions; staff also get private answers, notes, claims, activity | none | `200 { "item": {...}, "questions": [...], "can_claim": true }` | Logged in |
| POST | `/api/items` | Report/log a found item (multipart; optional `photo`) | `title, description, categoryId, locationId, dateFound, privateDetails`; `locationDetails` is required when `locationId` is Other / not listed | `201 { "item": {...} }` | Logged in |
| PUT | `/api/items/:id` | Edit an item | same as POST | `200 { "item": {...} }` | Staff |
| PATCH | `/api/items/:id/status` | Change status by hand (receive, donate, dispose) | `{ "status": "in_custody" }` | `200 { "item": {...} }` | Staff |
| DELETE | `/api/items/:id` | Delete item and its claims | none | `204` | Staff |
| POST | `/api/items/:id/claims` | Submit a claim | `{ "answers": ["...", "...", "..."], "lostDetails": "..." }` | `201 { "claim": { "id": 26, "status": "pending" } }` | Student, faculty |
| GET | `/api/claims` | My Activities (staff: all claims). Query: `status` | none | `200 { "claims": [...] }` | Logged in |
| GET | `/api/claims/:id` | Claim; staff also get item private answers, notes, and match | none | `200 { "claim": {...}, "item": {...}, "match": { "score": 82 } }` | Owner, staff |
| PATCH | `/api/claims/:id/decision` | Approve or reject | `{ "decision": "approve" }` or `{ "decision": "reject", "notes": "..." }` | `200 { "claim": { "status": "approved", "claim_code": "LF-1A2B3C4D" } }` | Staff |
| POST | `/api/claims/release` | Release item by claim code | `{ "claimCode": "LF-1A2B3C4D" }` | `200 { "claim": { "status": "completed" } }` | Staff |
| GET | `/api/claims/:id/qr` | QR image of the claim code (PNG) | none | `200 image/png` | Owner, staff |
| DELETE | `/api/claims/:id` | Withdraw a pending claim | none | `204` | Claim owner |
| GET | `/api/reports/aging` | Aging report (`?format=csv` downloads CSV) | none | `200 { "total": 24, "buckets": {...}, "items": [...] }` | Staff |
| GET | `/api/reports/summary` | Counts by status and role | none | `200 { "items": {...}, "claims": {...}, "users": {...} }` | Staff |
| GET | `/api/categories` | Categories with ownership questions | none | `200 { "categories": [...] }` | Public |
| GET | `/api/locations` | Campus locations | none | `200 { "locations": [...] }` | Public |
| GET | `/api/statuses` | Item statuses and labels | none | `200 { "statuses": [...] }` | Public |
| GET | `/api/status` | Health check and integration status | none | `200 { "status": "ok", "database": "PostgreSQL" }` | Public |

Status codes used: 200, 201, 204, 400 (validation), 401 (not logged in), 403 (wrong role), 404, 409 (duplicate claim, claim limit, invalid status change, already decided), 500, 502 (external API down).

## 8. External APIs

| API | Link | Used for | Key needed | Status |
|---|---|---|---|---|
| goQR | https://goqr.me/api/ | QR image of the claim code in My Activities | No | Live |
| Cloudinary (free tier) | https://cloudinary.com/documentation/image_upload_api_reference | Storing item photos | Yes (`CLOUDINARY_*`) | Inactive until keys are added; photos are saved to `public/uploads` instead |
| Brevo (free tier) | https://developers.brevo.com/reference/send-transac-email | Email when a claim is approved or rejected | Yes (`BREVO_API_KEY`, with a verified `EMAIL_FROM`) | Simulated (written to `logs/emails.log`) until a key is added |

All calls are made from the server with a 5-second (photos: 15-second) timeout. Failures return a friendly message and never crash the app; if goQR is down, My Activities shows the text code instead. QR images are cached in memory. **Payments:** none; this system does not collect money.

## 9. Installation and run

Requirements: Node.js 22.13 or newer (`node -v`), Git.

```bash
git clone https://github.com/YOUR-ORG/campus-lost-and-found.git
cd campus-lost-and-found
cp .env.example .env        # Windows PowerShell: copy .env.example .env
npm start                   # installs everything (prestart), then starts on http://localhost:3000
npm run dev                 # development: restarts on save, reads .env
npm test                    # runs all tests
npm run seed                # wipe and reload the sample data
npm run build:css           # rebuild Tailwind after changing classes (watch:css to keep rebuilding)
```

The first start creates `data/lostfound.db` and loads sample data automatically. Node prints `ExperimentalWarning: SQLite is an experimental feature`; that is expected for the built-in SQLite module and does not affect the app.

## 10. Environment variables

| Variable | Required | Example | Purpose |
|---|---|---|---|
| `PORT` | No | `3000` | Port (Render sets its own) |
| `NODE_ENV` | On Render | `production` | Turns on secure cookies |
| `APP_URL` | On Render | `https://your-app.onrender.com` | Links in emails, CORS origin |
| `JWT_SECRET` | Yes | long random text | Signs login tokens |
| `DATABASE_URL` | On Render | `postgresql://user:pass@host/db?sslmode=require` | PostgreSQL; empty = SQLite |
| `SQLITE_FILE` | No | `data/lostfound.db` | Custom SQLite path |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | No | | Photo uploads to Cloudinary |
| `BREVO_API_KEY` | No | | Real emails through Brevo |
| `EMAIL_FROM` | When Brevo is enabled | `Lost and Found <verified@example.com>` | Sender address verified in Brevo |

## 11. Database setup and sample data

Tables (see `src/db/schema.js`):

```
users (id, name, email UNIQUE, password_hash, role, id_number, created_at)
categories (id, name, questions JSON)              1 ── * items
locations (id, name, building)                     1 ── * items
items (id, title, description, category_id, location_id, location_details, date_found, photo_url,
       private_details, private_answers JSON, status, reported_by → users, released_at, created_at, updated_at)
claims (id, item_id → items, claimant_id → users, answers JSON, lost_details, match_score,
        status, claim_code UNIQUE, decided_by → users, decided_at, decision_notes, created_at, updated_at)
item_activity (id, item_id → items, actor_id → users, action, details, created_at)
```

Categories include `Other / not listed` for items that do not fit an existing category. Locations also include `Other / not listed`; its typed-in detail is saved only on that item and is not automatically added to the shared choices. Item statuses: `reported → in_custody → claim_pending → awaiting_pickup → released`, plus `donated` and `disposed`. Claim statuses: `pending → approved → completed`, or `rejected` / `withdrawn`.

Seed command: `npm run seed` (the server also seeds automatically when the database is empty). All names and emails are made up; every password is stored as a bcrypt hash.

| Role / table | Sample records |
|---|---|
| Students | 20 |
| Faculty | 20 |
| Security staff | 20 |
| Items | 36 (15 in custody, 6 claim pending, 3 awaiting pickup, 6 released, 3 reported, 3 donated) |
| Claims | 24 (pending, approved, completed, rejected) |
| Item activity | 90+ |
| Categories / locations (lookup tables) | 10 / 20 |

Test accounts (password for all: `Password123`):

| Role | Email |
|---|---|
| Student | student@example.com |
| Faculty | faculty@example.com |
| Staff | staff@example.com |

## 12. Testing

Command: `npm test` (Node.js built-in test runner, 80 tests). Results: `docs/test-results.txt`.

| File | Covers |
|---|---|
| `test/text.test.js` | String helpers, CSV, dates (positive, negative, boundary) |
| `test/claimMatching.test.js` | Match score and labels |
| `test/itemStatus.test.js` | Allowed status changes |
| `test/aging.test.js` | Age groups at 30/31, 60/61, 90/91 days; report totals |
| `test/validation.test.js` | Register, item, claim and decision validation; claim codes |
| `test/externalApis.test.js` | goQR and Brevo integrations: QR caching, request payloads, and API error handling |
| `test/api.test.js` | Real app on a test port with in-memory SQLite: 200/201/204/400/401/403/404/409 responses, full claim → approve → QR → release flow |

Add a screenshot of a passing run here: `docs/screenshots/test-results.png`.

## 13. Deployment (Render + Neon)

1. Create a free PostgreSQL database at https://neon.tech and copy its connection string.
2. Push this repository to GitHub.
3. On https://render.com: **New → Blueprint** and pick the repository (uses `render.yaml`), or **New → Web Service** with start command `npm start`.
4. Add environment variables: `DATABASE_URL` (Neon string), `NODE_ENV=production`, `APP_URL` (your Render URL), `JWT_SECRET`, and optional Cloudinary/Brevo keys plus a verified `EMAIL_FROM` sender.
5. Deploy. The first start creates the tables and loads the sample data.
6. Test the main workflow, the QR code and the aging report on the live URL.

Free-tier notes: Render's free service sleeps after 15 minutes without traffic and takes about a minute to wake, so open the URL a few minutes before presenting. The free plan has no permanent disk, which is why the live site uses Neon instead of the SQLite file; uploaded photos also need Cloudinary to survive restarts.

## 14. Product review

See `/compare` in the app for the login screen's archived-before/current-after comparison, workflow screenshots, and design decisions. The `ai-slop/` folder contains instructions only; the original prototype was not preserved, so the page does not present unrelated archived screenshots as prototype evidence.

| User need | Current implementation | Why it matters |
|---|---|---|
| Find an item | Search and filter by category, location, and date | People can narrow a growing inventory instead of scanning every item |
| Protect ownership details | Reporters add private details; claimants answer matching questions without seeing them | Claimants need to demonstrate ownership without being shown the answers |
| Review claims | Staff compare both sets of answers; the match score is advisory | Automated matching supports, but does not replace, a human decision |
| Release property | Approval issues a one-time claim code; staff release against the code | A clear handoff reduces the chance of releasing an item to the wrong person |
| Control access | Server-side authentication and role checks protect staff actions and private details | Hiding a control in the interface is not a substitute for protecting the API |
| Use on phones | Layouts adapt to small screens and wide tables scroll within their container | Students and staff can use the system while moving around campus |

## 15. AI usage disclosure

| Tool | Used for |
|---|---|
| Claude (Anthropic) | Project plan, first version of the code and documentation, which the group reviewed, tested and changed |
| (add others) | |

## 16. Contributors

| Name | GitHub username | Role |
|---|---|---|
| Member 1 | @username | Backend and data: database, seed, auth, items API, deployment |
| Member 2 | @username | Claims and business logic: claim flow, match score, aging report, external APIs, tests |
| Member 3 | @username | Frontend and docs: pages, UI/UX, AI slop comparison, architecture page, README |
