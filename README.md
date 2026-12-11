# Event Management App

Organizers create and manage events; attendees discover them and register. The capacity limit holds even when many people try to take the last place at the same moment.

**Stack:** React 19 + Vite + Mantine + TanStack Query · Express 5 + TypeScript · MongoDB (Mongoose) · Vitest + supertest.

## Requirements

- Node.js **20.19 or newer** (tested on Node 24)
- npm
- Nothing else: no Docker and no MongoDB install. The server starts its own MongoDB (see below).

## Run it

```bash
npm install
npm run dev
```

- App: http://localhost:5173
- API: http://localhost:4000/api (Vite proxies `/api` to it, so the browser only talks to 5173)

The first run downloads a MongoDB 7.0 binary (about 100 MB) once and caches it. After that, each start launches a private single-node MongoDB replica set in memory, creates indexes and **seeds demo data. Data resets on every restart.** That is deliberate: there's nothing to install or clean up, and every demo starts from the same state. To keep data between restarts, point `MONGODB_URI` at any MongoDB replica set.

## Environment variables

All optional. Set them in your shell, or copy [.env.example](.env.example) to `.env` in the repo root (the server loads it on start).

| Variable | Default | Meaning |
|---|---|---|
| `API_PORT` | `4000` | API port. If you change it, also change the proxy in `client/vite.config.ts`. |
| `JWT_SECRET` | `dev-only-secret` (logs a warning) | Secret for signing session tokens |
| `MONGODB_URI` | unset → embedded in-memory replica set | Use your own MongoDB. It must be a replica set, because registrations use transactions. |

No real secrets are included anywhere in the repo.

## Seeded accounts

All use the password **`password123`** (demo only). The login page has quick-fill buttons for each.

| Email | Role | Notes |
|---|---|---|
| organizer1@example.com | Organizer | Owns the Bengaluru events and the canceled one |
| organizer2@example.com | Organizer | Owns the New York events, a draft and a past event |
| attendee1@example.com | Attendee | Registered for the nearly-full workshop |
| attendee2@example.com | Attendee | Registered for the nearly-full workshop |
| attendee3@example.com | Attendee | No registrations, so it can take the last workshop place |

Seeded events include published upcoming events in `Asia/Kolkata` and `America/New_York`, a draft, a canceled event, a past event, and a nearly-full workshop (capacity 3, 2 registered).

## Tests

```bash
npm test          # server tests (Vitest + supertest against a real in-memory MongoDB replica set)
npm run typecheck # TypeScript for server and client
npm run verify    # typecheck + server tests + production client build
```

The 66 tests cover:

- **Auth:** login with a case-insensitive email, a wrong password, a garbled cookie, the token of a deleted user, and that the password hash is never returned.
- **Events:** time-zone conversion (New York 19:00 → 00:00Z; a time skipped by a daylight-saving jump is rejected; unknown zone; legacy alias kept as chosen), validation (whitespace-only title, capacity 0, past start, an impossible date, `organizerId` in the body on create and edit, an oversized body → 413), drafts (and canceled drafts) hidden from others, zone names stored in their proper form, stale drafts still reschedulable, malformed ids → 404, ownership (another organizer gets 404 and nothing changes), no unpublishing, and capacity not below the current registrations.
- **Registrations:** duplicates blocked by the service and by a partial unique index in the database; full, canceled, started and draft events; organizers can't register; cancel frees the place, is safe to repeat, and allows registering again; no cancel after start; the attendee list goes only to the owner; `/me` shows only upcoming active registrations. Every test that registers or cancels also checks that the event's counter equals the real number of active registrations.
- **Race test** (`server/test/race.test.ts`): 50 attendees register for 5 places at once, and 10 for 1 place, each run 5 times. Every run gets exactly `capacity` successes, every other request gets `409 EVENT_FULL`, there are no 5xx errors, and the counter matches the database afterwards.

## Project layout

```
server/src
  index.ts           start DB, sync indexes, seed, listen
  app.ts, routes.ts  Express app and all /api routes
  auth.ts            scrypt hashing, JWT cookie, optionalAuth / requireAuth / requireRole
  models.ts          User, Event, Registration schemas and indexes
  services/events.ts         validation (Zod), time zones (Luxon), create/edit/cancel/list
  services/registrations.ts  race-safe register, cancel, dashboards
  errors.ts          { error: { code, message, fields? } } and the error handler
  seed.ts            demo data
server/test          one file per area plus the race test
client/src
  api.ts             fetch wrapper, types, useMe, formatEventTime
  QueryState.tsx     shared loading / error + retry / empty states
  pages/             EventList, EventDetail, Login, MyRegistrations,
                     OrganizerDashboard, EventEditor, Attendees
docs/DECISIONS.md    data model, key decisions, assumptions, trade-offs, done / not done
AGENTS.md            shared AI agent instructions, invariants, and guardrails
CLAUDE.md            Claude Code entry point (@AGENTS.md)
.claude/
  rules/             path-scoped guardrails (server invariants, client conventions, testing)
  settings.json      tool/file permission guardrails (blocks .env access & destructive git/shell ops)
  launch.json        local preview server config
```

## Auth is a documented shortcut

Accounts are seeded; there's no signup. Passwords are hashed with `scrypt` and a random salt, and compared with `timingSafeEqual`. The session is a 7-day HS256 JWT in an `httpOnly`, `SameSite=Lax` cookie. On every request the user is loaded from the database, so a deleted user is logged out at once.

**Production hardening I would add:**

- real signup with email verification
- roles assigned by an admin
- short-lived access tokens plus refresh tokens
- a CSRF token on top of SameSite
- rate-limiting on login
- the JWT secret kept in a vault
- `Secure` (HTTPS-only) cookies
- a persistent, backed-up MongoDB

## AI usage

I built this with Claude Code as a pair programmer:

- **Brainstorming and design:** Claude drafted the design and a step-by-step plan, which two independent AI review passes then critiqued (race conditions, time-zone pitfalls, native-module installs on Windows, and so on).
- **Implementation:** Claude wrote the server test-first (each test was watched failing before the code existed) and wrote the client pages.
- **Agent instructions & guardrails:** Repository invariants, path-scoped rules, and verification checks are codified in `AGENTS.md`, `CLAUDE.md`, `.claude/rules/`, and `.claude/settings.json` (`npm run verify`).
- **My role:** I reviewed the design decisions and verified behavior in the browser and through the test suite.

I can explain, debug and change any part of it; the trickiest part, the race-safe registration, is in `server/src/services/registrations.ts` and is explained in `docs/DECISIONS.md`. No confidential data or real credentials were given to any AI tool.
