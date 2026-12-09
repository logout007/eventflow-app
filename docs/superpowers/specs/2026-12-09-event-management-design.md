# Event Management App — Design (v3, after correctness review and lean review)

Date: 2026-12-09
Context: Take-home assignment for Appening, Full-Stack Engineer role (brief: `docs/assignment-brief.md`). Due ~2026-12-12 02:36 UTC.
Shared doc: https://claude.ai/artifact/SVRsMdpJuJ5ZHvLvQi6kzk

## 1. Intent

Deliver a small but complete event product: organizers create and manage events, attendees discover them and register. Graders look at a working end-to-end journey, correctness under concurrency, backend-enforced access control, meaningful tests, and clarity. It must run locally with one command and no pre-installed database.

### Goals
- Every core requirement in the brief works end-to-end (§8 checklist).
- Capacity is never exceeded, even with simultaneous requests for the last place — proven by an automated, repeated race test with zero 500s.
- Role and ownership rules enforced on the server; UI hiding is cosmetic only.
- `npm install && npm run dev` starts everything, already seeded; `npm test` runs the suite. No native modules, so install can't fail on a clean Windows machine.

### Non-goals
Signup (seeded accounts only, as the brief allows), payments, ticket types, waitlists, emails, recurring events, images, deployment, admin role, password reset, OAuth, unpublishing, search, pagination, frontend component tests.

### Anti-goals
- Overbooking, or the counter drifting from actual registrations.
- Any cross-organizer data access via direct API calls; any password hash in a response.
- Wrong wall-clock time for an event (time zone bugs).
- Setup that fails on a reviewer's clean machine.

## 2. Constraints
- MongoDB (user's choice); React frontend, Node backend, TypeScript throughout.
- Windows, Node 24, npm, git; no Docker/MongoDB installed. Repo lives under OneDrive.
- 72-hour window including README, decisions doc and a demo video the user records.

## 3. Approaches considered

| Decision | Options | Chosen | Why |
|---|---|---|---|
| Where MongoDB runs | mongodb-memory-server; native install; Atlas | mongodb-memory-server, one-node replica set | No install; real `mongod`; transactions; same engine in tests |
| Dev data across restarts | persisted folder; fresh each start | fresh each start, auto-seeded | Persisted replica sets break on port change; OneDrive locks DB files. `MONGODB_URI` for persistence |
| Capacity check | count then insert; version + own retry; conditional `$inc` in a transaction | conditional `$inc` in `connection.transaction` | Count-then-insert races; driver retry is less code |
| Password hashing | bcrypt; bcryptjs; node:crypto scrypt | `node:crypto` scrypt + `timingSafeEqual` | No native build, no dependency |
| Validation sharing | `/shared` workspace; server only | server only (Zod) | Server is the trust boundary; saves ~1.5 h of workspace wiring |
| Date input | Mantine DateTimePicker; native `datetime-local` | native `datetime-local` | Value is already `YYYY-MM-DDTHH:mm`; no browser-zone conversion; two fewer packages |

## 4. Design

### 4.1 Repo layout (npm workspaces)
```
/server   Express 5 + Mongoose (≥ 8.4) + Zod + Luxon; Vitest + supertest
/client   React + Vite + React Router + TanStack Query + Mantine (core only)
/docs     brief, design, DECISIONS.md
```
Root scripts: `dev` (server + client via concurrently), `test`, `typecheck`.
Vite proxies `/api` to the server (`server.proxy`), so the browser sees one origin: no CORS package, no `credentials: 'include'`.

### 4.2 Embedded database
- Started inside the server process (one shutdown hook; no orphan `mongod` on Windows).
- `MongoMemoryReplSet`, 1 member, `ip: 127.0.0.1`, `storageEngine: wiredTiger`, pinned `MONGOMS_VERSION`, ephemeral dbPath in the OS temp dir (outside OneDrive).
- On start: `syncIndexes()` for every model, then seed if there are no users. Restarting is the reset.
- `MONGODB_URI` set → connect there instead (must be a replica set).
- README notes the one-time ~100 MB binary download. Verified on a clean clone outside OneDrive before submission.

### 4.3 Data model
**User** `{ name, email (unique, lowercased), passwordHash (select: false), role: 'organizer'|'attendee', createdAt }` — login uses `.select('+passwordHash')`; no other query can return it.

**Event** `{ organizerId, title, description, startAt: Date (UTC), timeZone: IANA, venue, capacity: int ≥ 1, status: 'draft'|'published'|'canceled', activeRegistrationCount: int ≥ 0, createdAt, updatedAt }`
Indexes: `{ status, startAt }`, `{ organizerId, startAt }`.
Event JSON also returns `startLocal` (Luxon, in the event's zone) so the edit form fills itself with no client-side zone math.

**Registration** `{ eventId, attendeeId, status: 'active'|'canceled', registeredAt, canceledAt? }`
Indexes: partial unique `{ eventId, attendeeId }` where `status: 'active'`; `{ attendeeId, status }`.
Canceled registrations are kept; re-registering creates a new document.

Invariant: `activeRegistrationCount == count(active registrations)`, checked by `assertCounterInvariant()` in tests.

### 4.4 Registration logic
Transactions use `mongoose.set('transactionAsyncLocalStorage', true)` + `mongoose.connection.transaction(fn)`: same retries as `withTransaction` (WriteConflict / unknown commit), and the session is passed to every query automatically, so no call can silently run outside it. The callback has no side effects outside the DB.

**Register** (attendee `A`, event `E`), one transaction:
1. Existing active registration for `(E, A)` → 409 `ALREADY_REGISTERED`.
2. `findOneAndUpdate({ _id: E, status: 'published', startAt: { $gt: now }, $expr: { $lt: ['$activeRegistrationCount', '$capacity'] } }, { $inc: { activeRegistrationCount: 1 } })`.
3. Null → read the event: missing or draft → 404 `NOT_FOUND`; canceled → 409 `EVENT_NOT_AVAILABLE`; started → 409 `EVENT_STARTED`; else 409 `EVENT_FULL`.
4. Insert Registration; E11000 → 409 `ALREADY_REGISTERED`.

**Cancel registration**, one transaction: filter `{ _id, attendeeId: A }`, not found → 404; already canceled → 200 (idempotent); event started → 409 `EVENT_STARTED`; else mark canceled + `$inc: -1` guarded by `activeRegistrationCount: { $gt: 0 }`.

**Capacity change** (PATCH): a single conditional `findOneAndUpdate({ _id, organizerId, status: { $ne: 'canceled' }, startAt: { $gt: now }, activeRegistrationCount: { $lte: newCapacity } })` — atomic on one document, so no transaction is needed. Null → read and map: `NOT_FOUND` / `EVENT_NOT_AVAILABLE` / `EVENT_STARTED` / `CAPACITY_BELOW_REGISTRATIONS`.

### 4.5 Time zones
- Form uses `<input type="datetime-local">` (Mantine `TextInput`); its value `YYYY-MM-DDTHH:mm` is sent as `startLocal` with `timeZone`, always together.
- Server converts with `DateTime.fromISO(startLocal, { zone })`; zone checked with Luxon `IANAZone.isValidZone` (accepts aliases like `Asia/Calcutta`), stored exactly as given.
- DST gap: format back and compare; mismatch → 400 `VALIDATION_ERROR` ("this time doesn't exist in that time zone"). Ambiguous fall-back times take Luxon's choice (documented).
- Changing only the zone keeps the wall-clock time and moves the instant (documented).
- Display: one line, in the event's zone, via `Intl.DateTimeFormat` with `timeZone` and `timeZoneName: 'shortOffset'` — e.g. "Fri 12 Dec 2026, 7:00 PM (GMT+5:30, Asia/Kolkata)". No Luxon on the client.
- Create/edit rejects a start in the past. "Upcoming" = `startAt > now`. No end time (brief asks only for a start).

### 4.6 Status rules
- Create accepts `draft` or `published`. PATCH may set `status` only to `published` (draft → published is one-way).
- Canceling goes only through `POST /events/:id/cancel`; `canceled` is terminal.
- Canceled or started events can't be edited.
- Canceled event: registrations stay active; attendees see an "Event canceled" badge; nobody can register.

### 4.7 Auth (documented shortcut)
- Seeded accounts only: 2 organizers, 3 attendees, passwords listed in README as demo-only. Login / logout / me.
- Passwords hashed with `node:crypto` `scrypt` + random salt, compared with `timingSafeEqual`.
- JWT HS256, 7-day, in an httpOnly SameSite=Lax cookie.
- Seed events: published, draft, canceled, past, nearly-full; registrations created through the register service so counts are right (the past event gets none).
- README "production hardening": real signup with email verification, roles assigned by an admin, short-lived access + refresh tokens, CSRF token, login rate-limiting, secret from a vault, HTTPS-only cookies.

### 4.8 API (`/api`, JSON)
| Method | Path | Who | Notes |
|---|---|---|---|
| POST | /auth/login, /auth/logout | public | |
| GET | /auth/me | signed in | |
| GET | /events | public | published + upcoming, soonest first, first 50 |
| GET | /events/:id | public, optional auth | drafts: 404 unless owner; canceled read-only; `placesRemaining`, `startLocal`; for a signed-in attendee `myRegistration: { id, status } \| null` |
| POST | /events | organizer | `organizerId` from the session |
| PATCH | /events/:id | owner | Zod `.strict()`: title, description, startLocal+timeZone, venue, capacity, status='published' |
| POST | /events/:id/cancel | owner | |
| GET | /organizer/events | organizer | own events, all statuses: capacity / active / available |
| GET | /organizer/events/:id/attendees | owner | active registrations: name, email, registeredAt; 404 if not owner |
| POST | /events/:id/registrations | attendee | §4.4 |
| DELETE | /registrations/:id | owning attendee | §4.4 |
| GET | /me/registrations | attendee | upcoming active registrations only (canceled omitted) |

Middleware: `optionalAuth`, `requireAuth`, `requireRole`. Ownership enforced in query filters; not-owner → 404.
Error shape `{ error: { code, message, fields? } }`; codes `VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `ALREADY_REGISTERED`, `EVENT_FULL`, `EVENT_STARTED`, `EVENT_NOT_AVAILABLE`, `CAPACITY_BELOW_REGISTRATIONS`. `message` is the friendly text the UI shows as is (e.g. "Sorry, this event is full."); the client shows `fields` next to inputs and keeps no message table.

### 4.9 Frontend pages
- `/` listing: title, date (event zone), venue, places left, "Full" badge.
- `/events/:id` detail: description, schedule, location, capacity, places remaining; Register / Cancel from `myRegistration`; sign-in prompt when logged out.
- `/login` with the seeded accounts listed as hints.
- `/organizer` dashboard table: title, status, start, capacity, active, available; Edit / Cancel / Attendees.
- `/organizer/events/new`, `/organizer/events/:id/edit`: form with `required`/`min` attributes plus server field errors; time-zone select defaulting to the browser zone.
- `/organizer/events/:id/attendees`: attendee table.
- `/me`: upcoming registrations with Cancel; "Event canceled" badge where it applies.
- One `<QueryState>` wrapper (Mantine `Loader`, `Alert` with Retry, empty text) used by every data view. Toasts for success/error.

### 4.10 Testing (Vitest + supertest)
Setup: one `MongoMemoryReplSet` in `globalSetup`, a database per test file, `syncIndexes()` first; JWTs minted directly; past events inserted directly (no fake timers).

- **Duplicates:** second register → 409 `ALREADY_REGISTERED`; direct duplicate active insert → E11000; register → cancel → register again works.
- **Capacity:** fill → next 409 `EVENT_FULL`; cancel frees a place; capacity below active → 409 `CAPACITY_BELOW_REGISTRATIONS`.
- **Race:** one listening server; 50 attendees at once on capacity 5 and 10 on capacity 1; exactly `capacity` 201s, every other response 409 `EVENT_FULL`, zero 500s, `assertCounterInvariant` holds; looped 5×.
- **Ownership / roles:** organizer B can't PATCH, cancel or list attendees of A's event (404); attendee can't create events (403) or cancel another's registration (404); PATCH with `organizerId` → 400, owner unchanged; no response contains `passwordHash`.
- **Rules and validation:** draft (404), canceled and started events each refuse with their own code; missing fields, capacity 0, bad zone, past start, DST-gap time and a correct local→UTC conversion.

## 5. Deliverables
README (setup, env vars, seeded accounts, tests, AI usage, production hardening), `docs/DECISIONS.md` (data model, decisions, assumptions, trade-offs, done / not done / next), and a demo-video outline for the user to record.

## 6. Reviews applied
- Correctness review (19 findings): retried transactions, failure-reason mapping, `startLocal` wire format, `myRegistration`, ephemeral in-process DB, seed through the service, pre-check, index sync, strict PATCH, single cancel path, cancel rules, zone aliases + DST gap, no past starts, per-file test DBs, auto-seed, Express 5, real concurrency in tests.
- Lean review (Ponytail-style): scrypt instead of bcrypt, Vite proxy, one-way publish, `select: false` on the hash, native `datetime-local`; cut signup, `/shared`, dual-zone display, canceled list and count, seed script, capacity-race test, per-view skeletons, separate time-zone test file, one index; added `transactionAsyncLocalStorage`.

## 7. Left to the builder
Component styling, exact seed content, file structure inside each workspace. Confirm the installed Mongoose is ≥ 8.4 for `transactionAsyncLocalStorage`; if not, fall back to `session.withTransaction` with explicit `{ session }`.

## 8. Requirement checklist
- [ ] Organizer create/edit: title, description, start + zone, venue, capacity, status
- [ ] Only owner edits/cancels; required fields; capacity > 0; capacity ≥ active registrations
- [ ] Public listing of published upcoming events; detail with places remaining
- [ ] Empty / loading / error states
- [ ] Draft and canceled never registrable
- [ ] Register / cancel own; no duplicates; not when full/canceled/started; cancel frees a place; race-safe; clear messages
- [ ] Organizer dashboard with counts; attendee list (name, email, time); no cross-organizer access
- [ ] Attendee dashboard: upcoming, details, cancel; canceled omitted
- [ ] Tests: duplicates, capacity, ownership, concurrency
- [ ] README, decisions doc, done/not done, AI usage, demo video
