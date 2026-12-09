# Event Management App Implementation Plan (v2, after Ponytail plan review)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local, one-command event app where organizers manage events and attendees register, with race-safe capacity and server-enforced ownership.

**Architecture:** npm workspaces with `/server` (Express 5 + Mongoose on an in-process MongoDB replica set) and `/client` (React + Vite, proxying `/api`). Registration and cancel run in a Mongoose transaction around a conditional `$inc` on the event's `activeRegistrationCount`; a partial unique index backs up duplicate prevention.

**Tech Stack:** Node 24 (min 20.19), TypeScript, Express 5, Mongoose ≥ 8.4, mongodb-memory-server 12, Zod, Luxon, jsonwebtoken, cookie-parser, Vitest, supertest, concurrently; React (latest), Vite, React Router, TanStack Query, Mantine core + notifications.

**Spec:** `docs/superpowers/specs/2026-12-09-event-management-design.md` (v3). Brief: `docs/assignment-brief.md`.

## Global Constraints

- No native modules (no bcrypt). Passwords: `node:crypto` `scrypt` + `timingSafeEqual`.
- No `/shared` package, no signup, no unpublish, no search/pagination (listing returns first 50), no frontend component tests, no health endpoint.
- Server port `4000` (`PORT`), client `5173`; Vite `server.proxy: { '/api': 'http://localhost:4000' }`. No `cors` package.
- Auth cookie `token`: httpOnly, SameSite=Lax, 7 days, JWT HS256 with `JWT_SECRET` (dev default `dev-only-secret`, logged warning). `optionalAuth` loads the user from the DB on every request; a token for a user that no longer exists = logged out (the DB is reseeded on every server restart).
- DB: `MONGODB_URI` if set, else `MongoMemoryReplSet.create({ replSet: { count: 1 } })` (defaults already give 127.0.0.1, wiredTiger, temp dbPath — set nothing else). Version pinned in root `package.json`: `"config": { "mongodbMemoryServer": { "version": "7.0.14" } }`.
- `mongoose.set('transactionAsyncLocalStorage', true)` at the top of `server/src/db.ts`; transactions via `mongoose.connection.transaction(fn)`.
- `await mongoose.connection.syncIndexes()` before serving and in test setup.
- Error body `{ error: { code, message, fields? } }`. `message` is the friendly text the UI shows as is (e.g. "Sorry, this event is full."); the client keeps no message table. Codes exactly: `VALIDATION_ERROR` 400, `UNAUTHENTICATED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `ALREADY_REGISTERED` 409, `EVENT_FULL` 409, `EVENT_STARTED` 409, `EVENT_NOT_AVAILABLE` 409, `CAPACITY_BELOW_REGISTRATIONS` 409. `errorHandler` maps ZodError → 400 `VALIDATION_ERROR` (first message per field in `fields`), Mongoose `CastError` → 404, unknown → 500 `INTERNAL` (generic message, logged).
- `startLocal` format `YYYY-MM-DDTHH:mm`, always sent with `timeZone`. A valid zone is stored exactly as given (no normalizing).
- Seeded accounts (demo only), password `password123`: `organizer1@example.com`, `organizer2@example.com`, `attendee1@example.com`, `attendee2@example.com`, `attendee3@example.com` (attendee3 is seeded with no registrations, to show the empty state).

## Review Focus

1. Malformed ids in URLs (`/api/events/abc`, `/api/registrations/xyz`) → 404 `NOT_FOUND`, never 500. Tests in Task 3 and Task 4.
2. Garbled cookie, or a valid token for a user that no longer exists → public routes behave as logged out; protected routes 401, never 500. Tests in Task 2.
3. Organizer calling `POST /events/:id/registrations` → 403 `FORBIDDEN`; detail page shows no Register button for organizers. Test in Task 4.
4. Whitespace-only title/venue/description (`"   "`) → 400 `VALIDATION_ERROR` with `fields.title`. Test in Task 3.
5. Login email in a different case (`Attendee1@Example.com`) → succeeds. Test in Task 2.

---

## File Structure

```
package.json                      workspaces, scripts dev/test/typecheck, mongodbMemoryServer version, devDep concurrently
.env.example                      PORT, JWT_SECRET, MONGODB_URI (all optional)
server/
  package.json, tsconfig.json, vitest.config.ts
  src/index.ts                    startDb → connect → syncIndexes → seedIfEmpty → listen; shutdown hook
  src/app.ts                      createApp(): routes + errorHandler
  src/db.ts                       ALS flag, startDb(), stopDb()
  src/errors.ts                   AppError, errorHandler
  src/auth.ts                     hashPassword, verifyPassword, signToken, optionalAuth, requireAuth, requireRole
  src/models.ts                   User, Event, Registration schemas + indexes
  src/services/events.ts          toUtc/toLocal, schemas, event rules, toEventDTO
  src/services/registrations.ts   register / cancel / lists
  src/routes.ts                   all routers mounted under /api
  src/seed.ts                     seedIfEmpty()
  test/global-setup.ts            MongoMemoryReplSet, provide('mongoUri')
  test/setup.ts                   connect per-file db, syncIndexes, clean before each, disconnect after all
  test/helpers.ts                 server, makeUser, cookieFor, makeEvent, assertCounterInvariant
  test/db.test.ts, auth.test.ts, events.test.ts, registrations.test.ts, race.test.ts
client/
  package.json, tsconfig.json, vite.config.ts, index.html
  src/main.tsx                    providers
  src/App.tsx                     routes, header/nav, RequireRole
  src/api.ts                      apiFetch, ApiError, useMe, formatEventTime
  src/QueryState.tsx
  src/pages/Login.tsx, EventList.tsx, EventDetail.tsx, OrganizerDashboard.tsx, EventEditor.tsx, Attendees.tsx, MyRegistrations.tsx
README.md, docs/DECISIONS.md, docs/demo-outline.md
```

---

### Task 1: Repo scaffold, embedded DB, test harness

**Files:**
- Create: root `package.json`, `.gitignore`, `.env.example`, `server/package.json`, `server/tsconfig.json`, `server/vitest.config.ts`, `server/src/db.ts`, `server/src/errors.ts`, `server/src/app.ts`, `server/src/routes.ts`, `server/src/index.ts`, `server/test/global-setup.ts`, `server/test/setup.ts`, `server/test/helpers.ts`
- Test: `server/test/db.test.ts`

**Interfaces:**
- Produces: `startDb(): Promise<string>` (URI; `MONGODB_URI` if set), `stopDb(): Promise<void>`; `createApp(): Express`; `class AppError extends Error { constructor(status: number, code: ErrorCode, message: string, fields?: Record<string,string>) }`; `errorHandler` per Global Constraints; test helper `server` (one `http.Server` from `createApp().listen(0)` per file, used as `request(server)`).

- [ ] **Step 1:** `git init`. Root `package.json`: `"workspaces": ["server","client"]`, devDep `concurrently`, scripts `dev` (`concurrently -n server,client "npm -w server run dev" "npm -w client run dev"`), `test` (`npm -w server test`), `typecheck` (`npm -w server run typecheck && npm -w client run typecheck`), and the `mongodbMemoryServer` version config. `.gitignore`: `node_modules`, `dist`, `.env`. `.env.example` lists the three optional vars.
- [ ] **Step 2:** Server deps `express@5 mongoose@^8.4 mongodb-memory-server@12 zod luxon jsonwebtoken cookie-parser`; devDeps `typescript tsx vitest supertest @types/express@5 @types/cookie-parser @types/jsonwebtoken @types/luxon @types/supertest @types/node`. Scripts `dev: tsx watch src/index.ts`, `test: vitest run`, `typecheck: tsc`. `tsconfig.json`: `"module":"ESNext","moduleResolution":"bundler","target":"ES2022","strict":true,"noEmit":true,"esModuleInterop":true,"skipLibCheck":true`, include `src`, `test`.
- [ ] **Step 3: Write the failing test** `db.test.ts`: `await mongoose.connection.transaction(async () => {})` resolves (proves the single-node replica set works on this machine).
- [ ] **Step 4:** Run `npm test` → FAIL.
- [ ] **Step 5:** Implement. `global-setup.ts`: `export default async function (project: TestProject) { const rs = await MongoMemoryReplSet.create({ replSet: { count: 1 } }); project.provide('mongoUri', rs.getUri()); return () => rs.stop(); }` plus `declare module 'vitest' { interface ProvidedContext { mongoUri: string } }`. `setup.ts`: import `../src/db` (sets the ALS flag), `beforeAll` connect to `inject('mongoUri')` with `dbName: 'test_' + randomUUID()` then `syncIndexes()`; `beforeEach` delete all documents in every collection; `afterAll(() => mongoose.disconnect())`. `index.ts`: startDb → connect → syncIndexes → listen on `PORT||4000`; SIGINT/SIGTERM → close server, disconnect, stopDb.
- [ ] **Step 6:** Run `npm test` → PASS. Run `npm -w server run typecheck` → clean.
- [ ] **Step 7:** Commit `chore: scaffold server, embedded mongo, test harness`.

### Task 2: Users and auth

**Files:**
- Create: `server/src/models.ts` (User), `server/src/auth.ts`
- Modify: `server/src/routes.ts`, `server/src/app.ts` (`cookie-parser`, `optionalAuth` on all `/api`)
- Test: `server/test/auth.test.ts`

**Interfaces:**
- Produces: `User` `{ name, email (unique, lowercase, trim), passwordHash (select: false), role: 'organizer'|'attendee' }`; `hashPassword(pw: string): Promise<string>` (`"<saltHex>:<hashHex>"`, 16-byte salt, 64-byte key); `verifyPassword(pw: string, stored: string): Promise<boolean>`; `signToken(userId: string): string`; `req.user?: { id: string; role: Role; name: string; email: string }` loaded by `optionalAuth` via `User.findById` (bad/expired token or missing user → no user); `requireAuth` (401), `requireRole(role)` (403). Test helpers `makeUser(role, overrides?)`, `cookieFor(user): string`.
- Routes: `POST /api/auth/login {email,password}` → 200 user + cookie; wrong creds → 401 "Email or password is incorrect." `POST /api/auth/logout` → 204, cookie cleared. `GET /api/auth/me` → user or 401.

- [ ] **Step 1: Write failing tests:** login sets `token` and `JSON.stringify(body)` has no `passwordHash`; `Attendee1@Example.com` logs in (Review Focus 5); wrong password → 401; `/me` with cookie → user without `passwordHash`; `/me` with `token=garbage` → 401 (Review Focus 2); `/me` with a valid token for a deleted user → 401 (Review Focus 2); `/me` after logout → 401.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement; login uses `User.findOne({ email: email.toLowerCase().trim() }).select('+passwordHash')`. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: auth with scrypt passwords and jwt cookie`.

### Task 3: Events (time zones, CRUD, ownership)

**Files:**
- Create: `server/src/services/events.ts`
- Modify: `server/src/models.ts` (Event), `server/src/routes.ts`
- Test: `server/test/events.test.ts`

**Interfaces:**
- Produces, in `services/events.ts`: `toUtc(startLocal: string, timeZone: string): Date` — invalid zone (Luxon `IANAZone.isValidZone`) → `AppError(400,'VALIDATION_ERROR','Please fix the highlighted fields.', { timeZone: 'Unknown time zone.' })`; DST gap (formatting back to `yyyy-MM-dd'T'HH:mm` differs) → same error with `{ startLocal: "This time doesn't exist in that time zone." }`; `toLocal(d: Date, timeZone: string): string`.
- `Event` model per spec §4.3, indexes `{status:1,startAt:1}`, `{organizerId:1,startAt:1}`.
- `EventDTO = { id, organizerId, title, description, startAt: string, startLocal, timeZone, venue, capacity, status, activeRegistrationCount, placesRemaining }`; `toEventDTO(doc): EventDTO`.
- Zod: `eventCreateSchema` (strict; `title`/`description`/`venue` `.trim().min(1)` max 200/5000/300; `startLocal` regex `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$`; `timeZone` string; `capacity` int 1..100000; `status` `'draft'|'published'`); `eventPatchSchema` (strict, all optional, `status: z.literal('published')`, refine: `startLocal` and `timeZone` together).
- `createEvent(organizerId, input)`, `updateEvent(organizerId, id, input)` (single conditional `findOneAndUpdate` per spec §4.4 capacity change; null → read and map `NOT_FOUND` / `EVENT_NOT_AVAILABLE` / `EVENT_STARTED` / `CAPACITY_BELOW_REGISTRATIONS`), `cancelEvent(organizerId, id)` (not owner → 404; already canceled → returned as is; started → `EVENT_STARTED`), `listPublishedUpcoming()` (limit 50, `startAt` asc), `getEvent(id, viewer?)` (draft only for owner, else 404), `listOrganizerEvents(organizerId)` (`startAt` desc) — all return `EventDTO`/`EventDTO[]`. A start in the past (create, or changed on PATCH) → `{ startLocal: 'Start time must be in the future.' }`. Test helper `makeEvent(overrides)` inserts directly (for past events).
- Routes: `GET /api/events`, `GET /api/events/:id`, `POST /api/events` (organizer, 201), `PATCH /api/events/:id` (organizer), `POST /api/events/:id/cancel` (organizer), `GET /api/organizer/events` (organizer).

- [ ] **Step 1: Write failing tests** `events.test.ts`:
  - Time zones via `POST /api/events`: `2026-12-20T19:00` + `America/New_York` → `startAt` `2026-12-21T00:00:00.000Z` and `startLocal` `2026-12-20T19:00`; `2027-03-14T02:30` New York → 400 `fields.startLocal`; `Mars/Base` → 400 `fields.timeZone`; `Asia/Calcutta` accepted and returned as `Asia/Calcutta`.
  - Validation: body with `organizerId` → 400; missing title → 400 `fields.title`; `"   "` title → 400 `fields.title` (Review Focus 4); capacity 0 → 400; past start → 400.
  - Access: attendee create → 403; listing shows only published upcoming (draft, canceled, past absent); another organizer's draft → 404, owner → 200; `/api/events/abc` → 404 (Review Focus 1); organizer B PATCH/cancel A's event → 404 and A's event unchanged.
  - Rules: PATCH `{status:'draft'}` → 400; capacity below `activeRegistrationCount` (set directly) → 409 `CAPACITY_BELOW_REGISTRATIONS`; PATCH canceled → 409 `EVENT_NOT_AVAILABLE`; PATCH started → 409 `EVENT_STARTED`; `/api/organizer/events` returns only own events with `placesRemaining`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: events with time zones and ownership`.

### Task 4: Registrations (transactions, race safety, attendee lists)

**Files:**
- Create: `server/src/services/registrations.ts`
- Modify: `server/src/models.ts` (Registration), `server/src/services/events.ts` (`getEvent` adds `myRegistration`), `server/src/routes.ts`
- Test: `server/test/registrations.test.ts`, `server/test/race.test.ts`

**Interfaces:**
- Produces: `Registration` with partial unique index `{eventId:1, attendeeId:1}` `{ unique: true, partialFilterExpression: { status: 'active' } }` and `{attendeeId:1,status:1}`; `register(attendeeId, eventId): Promise<RegistrationDTO>`; `cancelRegistration(attendeeId, registrationId): Promise<RegistrationDTO>`; `listMyRegistrations(attendeeId): Promise<Array<RegistrationDTO & { event: EventDTO }>>` (active, event upcoming, `startAt` asc); `listAttendees(organizerId, eventId): Promise<Array<{ name, email, registeredAt }>>` (not owner → 404); `RegistrationDTO = { id, eventId, status, registeredAt, canceledAt? }`; `getEvent(id, viewer?)` adds `myRegistration: { id, status } | null` for attendee viewers. Test helper `assertCounterInvariant(eventId)`.
- Algorithm (spec §4.4) inside `mongoose.connection.transaction(async () => …)`: pre-check active → `ALREADY_REGISTERED`; conditional `$inc`; null → read + map; `Registration.create([doc])`; E11000 → `ALREADY_REGISTERED`. Cancel per spec §4.4 with `$inc: -1` guarded by `activeRegistrationCount: { $gt: 0 }`.
- Routes: `POST /api/events/:id/registrations` (attendee, 201), `DELETE /api/registrations/:id` (attendee), `GET /api/me/registrations` (attendee), `GET /api/organizer/events/:id/attendees` (organizer).

- [ ] **Step 1: Write failing tests** `registrations.test.ts`: register → 201, count 1; second → 409 `ALREADY_REGISTERED`; direct second active `Registration.create` → E11000; cancel → 200, count 0; cancel again → 200, count 0; register after cancel → 201; full → 409 `EVENT_FULL`; after a cancel a new attendee gets in; capacity cut to equal count → next register `EVENT_FULL`; draft → 404; canceled → 409 `EVENT_NOT_AVAILABLE`; started (`makeEvent` past) → 409 `EVENT_STARTED`; cancel after start → 409 `EVENT_STARTED`; organizer registering → 403 (Review Focus 3); attendee B cancelling A's registration → 404; `/api/registrations/xyz` → 404 (Review Focus 1); organizer B on A's attendees → 404; A's attendee list has name, email, registeredAt, excludes canceled, and `JSON.stringify(body)` has no `passwordHash`; `GET /api/events/:id` as a registered attendee → `myRegistration.status === 'active'`; `/api/me/registrations` omits canceled and past. Every test ends with `assertCounterInvariant`.
- [ ] **Step 2: Write failing test** `race.test.ts`: `it.each` over 5 runs × two cases (capacity 5 / 50 attendees, capacity 1 / 10 attendees), each with `{ timeout: 60_000 }` and a fresh event: `Promise.all` of `POST` via `request(server)`; exactly `capacity` 201s, every other response 409 with code `EVENT_FULL`, zero 5xx, invariant holds.
- [ ] **Step 3:** Run → FAIL. **Step 4:** Implement. **Step 5:** Run `npm test` → all PASS.
- [ ] **Step 6:** Commit `feat: race-safe registrations`.

### Task 5: Seed and one-command server start

**Files:**
- Create: `server/src/seed.ts`
- Modify: `server/src/index.ts`

**Interfaces:**
- Consumes: `hashPassword`, `createEvent`, `register`; direct inserts for the past and canceled events.
- Produces: `seedIfEmpty(): Promise<void>` — no-op if any user exists. 5 accounts from Global Constraints; events across both organizers: published upcoming in `Asia/Kolkata`, published upcoming in `America/New_York`, draft, canceled, past, nearly-full (capacity 3 with 2 registrations via `register`, from attendee1 and attendee2). attendee3 gets none.

- [ ] **Step 1:** Implement; call it in `index.ts` after `syncIndexes`.
- [ ] **Step 2:** Run `npm -w server run dev`; `curl http://localhost:4000/api/events` returns only the published upcoming seeded events, with the nearly-full one at `placesRemaining: 1`.
- [ ] **Step 3:** Ctrl+C, wait about 5 s, then `tasklist | findstr mongod` → nothing (the library's watcher may take a moment to stop `mongod` on Windows).
- [ ] **Step 4:** Commit `feat: auto-seed on start`.

### Task 6: Client shell, API layer, login

**Files:**
- Create (by hand, no `create-vite`): `client/package.json`, `client/tsconfig.json`, `client/vite.config.ts`, `client/index.html`, `client/src/main.tsx`, `client/src/App.tsx`, `client/src/api.ts`, `client/src/QueryState.tsx`, `client/src/pages/Login.tsx`

**Interfaces:**
- `client/package.json`: deps `react react-dom react-router-dom @tanstack/react-query @mantine/core @mantine/hooks @mantine/notifications`; devDeps `vite @vitejs/plugin-react typescript @types/react @types/react-dom`; scripts `dev: vite`, `typecheck: tsc`. `tsconfig.json` (single file): `"jsx":"react-jsx","module":"ESNext","moduleResolution":"bundler","target":"ES2022","strict":true,"noEmit":true,"skipLibCheck":true,"types":["vite/client"]`, include `src`.
- `api.ts`: `class ApiError extends Error { status: number; code: string; fields?: Record<string,string> }`; `apiFetch<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T>` (JSON, `/api` prefix, non-2xx → `ApiError` with the server's `message`, 204 → undefined); `useMe()` (query key `['me']`, 401 → null); `formatEventTime(startAt: string, timeZone: string): string` = `Intl.DateTimeFormat('en-GB', { weekday:'short', day:'numeric', month:'short', year:'numeric', hour:'numeric', minute:'2-digit', hour12: true, timeZone, timeZoneName:'shortOffset' }).format(new Date(startAt)) + ' · ' + timeZone`.
- `QueryState.tsx`: `<QueryState query isEmpty? empty="…">{(data) => …}</QueryState>` — Mantine `Loader`; `Alert` showing `error.message` with a Retry button (`query.refetch`); empty text.
- `App.tsx`: header nav by role (attendee: Events · My registrations; organizer: Events · Dashboard · New event; logged out: Log in), Log out button, routes, `RequireRole({ role, children })` redirecting to `/login`.
- Login page lists the seeded accounts; on success invalidate `['me']`, go to `/organizer` or `/`.

- [ ] **Step 1:** Write the files above. **Step 2:** `npm install` at the root, then `npm run typecheck` → clean (both workspaces).
- [ ] **Step 3:** `npm run dev`, log in as `attendee1@example.com`; attendee nav shows; refresh keeps you logged in; wrong password shows "Email or password is incorrect."
- [ ] **Step 4:** Commit `feat: client shell and login`.

### Task 7: Public listing and event detail with register/cancel

**Files:**
- Create: `client/src/pages/EventList.tsx`, `client/src/pages/EventDetail.tsx`

**Interfaces:**
- Consumes: `apiFetch`, `useMe`, `formatEventTime`, `QueryState`.
- Listing (`/`): Mantine `Card` grid with title, `formatEventTime`, venue, "N places left" or `Badge` "Full"; empty text "No upcoming events yet."
- Detail (`/events/:id`): description, schedule, venue, capacity, places remaining; Draft/Canceled badges. Buttons: logged out → "Log in to register" link; organizer → none; attendee with active `myRegistration` → "Cancel registration"; else "Register" (disabled when full, canceled or started). Mutations show a notification with the server `message` on error or a success text, and invalidate `['event', id]`, `['events']`, `['my-registrations']`.

- [ ] **Step 1:** Implement and add routes. **Step 2:** `npm run typecheck` → clean.
- [ ] **Step 3:** Browser, as attendee3: register for the nearly-full event → success toast, places drop to 0, button becomes Cancel; as attendee1 open another full event → "Full", button disabled; cancel as attendee3 → place returns. Stop the server and reload → error alert with Retry.
- [ ] **Step 4:** Commit `feat: event listing and detail`.

### Task 8: Organizer dashboard, event editor, attendee list

**Files:**
- Create: `client/src/pages/OrganizerDashboard.tsx`, `client/src/pages/EventEditor.tsx`, `client/src/pages/Attendees.tsx`

**Interfaces:**
- Dashboard (`/organizer`): table of title, status badge, `formatEventTime`, capacity, active, available; Edit (hidden for canceled or started), Cancel (`window.confirm('Cancel this event?')` → `POST /cancel`), Attendees.
- `EventEditor` serves `/organizer/events/new` (POST) and `/organizer/events/:id/edit` (PATCH, prefilled from `startLocal` and `timeZone`). Fields: `TextInput`, `Textarea`, `NumberInput` (min 1); start `TextInput type="datetime-local"`; zone `Select` searchable with `data = [...new Set([value, ...Intl.supportedValuesOf('timeZone')])]` (the list omits `Asia/Kolkata` and `UTC`), default `Intl.DateTimeFormat().resolvedOptions().timeZone`; status (create: Draft/Published; edit: a "Publish" option only when draft). Server `fields` shown as each input's `error`.
- `Attendees` (`/organizer/events/:id/attendees`): table of name, email, registered at; empty text "No registrations yet."

- [ ] **Step 1:** Implement under `<RequireRole role="organizer">`. **Step 2:** `npm run typecheck` → clean.
- [ ] **Step 3:** Browser as organizer1: create an event in `America/New_York` at 19:00 → it shows `Sun, 20 Dec 2026, 7:00 pm GMT-5 · America/New_York` (date as entered); its edit form shows 19:00 and the zone; the seeded `Asia/Kolkata` event's edit form shows its zone (not blank); capacity below active → error under Capacity; organizer2's attendee URL opened by hand → error alert with the server's not-found message.
- [ ] **Step 4:** Commit `feat: organizer dashboard and event editor`.

### Task 9: Attendee dashboard

**Files:**
- Create: `client/src/pages/MyRegistrations.tsx`

**Interfaces:**
- `/me` under `<RequireRole role="attendee">`: upcoming active registrations (title link, `formatEventTime`, venue, "Event canceled" badge when `event.status === 'canceled'`, Cancel button hidden then); empty text "You haven't registered for anything yet."

- [ ] **Step 1:** Implement. **Step 2:** `npm run typecheck` → clean.
- [ ] **Step 3:** Browser: as attendee3 before registering → empty text shows; register → appears; cancel → disappears; organizer cancels an event attendee1 holds → badge shows on attendee1's `/me`.
- [ ] **Step 4:** Commit `feat: attendee dashboard`.

### Task 10: README, decisions, demo outline, clean-clone check

**Files:**
- Create: `README.md`, `docs/DECISIONS.md`, `docs/demo-outline.md`

- [ ] **Step 1:** README: requirements (Node 20.19+, tested on 24), `npm install`, `npm run dev` (first run downloads ~100 MB MongoDB once; data resets on every restart), URLs, env vars from `.env.example`, seeded accounts table, `npm test` and what the race test proves, production hardening (spec §4.7), AI usage.
- [ ] **Step 2:** DECISIONS.md: data model, the capacity approach and why, key decisions (spec §3 table), assumptions (no end time, fall-back times, zone change keeps wall-clock time), trade-offs, done / not done / next.
- [ ] **Step 3:** demo-outline.md: 3–5 minute script — organizer creates an event, attendee registers, the event fills, the race test passes, an ownership check returns not found.
- [ ] **Step 4:** Clone to a folder outside OneDrive (e.g. `C:\temp\appeig-check`), `npm install && npm test && npm run dev`; all pass and the app loads seeded.
- [ ] **Step 5:** Commit `docs: readme, decisions, demo outline`.
