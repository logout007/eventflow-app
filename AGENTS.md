# Repository Agent Guide

This repository contains the **Event Management App** (`client/` + `server/`). Every AI coding agent working in this codebase must follow these instructions and guardrails.

## Stack & Layout

- **Client (`client/`):** React 19, Vite, Mantine, TanStack Query, React Router (`client/src/api.ts`, `client/src/QueryState.tsx`, `client/src/pages/`).
- **Server (`server/`):** Express 5, TypeScript, Mongoose (MongoDB replica set), Luxon, Zod, Vitest + supertest (`server/src/`, `server/test/`).
- **Docs (`docs/`):** [assignment-brief.md](docs/assignment-brief.md), [DECISIONS.md](docs/DECISIONS.md), [demo-outline.md](docs/demo-outline.md).

## Commands

Run from the repository root:

- `npm run dev` — start API (`http://localhost:4000`) and Vite client (`http://localhost:5173`, proxying `/api`)
- `npm test` — run the server Vitest integration + concurrency suite against `mongodb-memory-server`
- `npm run typecheck` — run `tsc --noEmit` in both `server` and `client`
- `npm -w client run build` — verify the production client bundle builds cleanly
- `npm run verify` — canonical pre-completion guardrail (`typecheck` + `test` + client `build`)

## Non-Negotiable Architecture Invariants

1. **Atomic capacity & counter integrity:**
   - Never check capacity by counting documents and then inserting.
   - All registration mutations (`register`, `cancelRegistration` in `server/src/services/registrations.ts`) must run inside `mongoose.connection.transaction(...)` (with `transactionAsyncLocalStorage` enabled in `server/src/db.ts`) and update `Event.activeRegistrationCount` atomically via conditional `findOneAndUpdate` / `updateOne`.
   - `Event.activeRegistrationCount` must always equal the number of `active` `Registration` documents and never exceed `capacity`.
   - `updateEvent` (`server/src/services/events.ts`) must enforce `activeRegistrationCount <= newCapacity` inside its conditional `findOneAndUpdate` filter.
2. **Server as the trust boundary:**
   - Validate every API request body with `z.strictObject(...)` on the server; `organizerId` must always come from `req.user!.id`, never from `req.body`.
   - Role checks (`requireRole('organizer')`, `requireRole('attendee')` in `server/src/auth.ts`) and ownership filters (`{ _id: id, organizerId }`) must be enforced on the backend.
   - Return `404 NOT_FOUND` (never `403`) when an organizer accesses another organizer's event or when a viewer requests a private draft/zero-registration canceled event, so IDs cannot be probed.
   - `User.passwordHash` (`select: false` in `server/src/models.ts`) must never be returned by any endpoint.
3. **Time zones & scheduling:**
   - Convert organizer wall-clock `startLocal` + IANA `timeZone` to UTC `startAt` via Luxon (`toUtc` in `server/src/services/events.ts`).
   - Reject unknown zones and wall-clock times skipped by DST transitions; normalize letter case only (preserving valid aliases like `Asia/Kolkata`).
   - Display event times on the client in the **event's** time zone via `formatEventTime` in `client/src/api.ts`, never the viewer's local zone.
4. **Uniform error contract:**
   - Throw `AppError` (`server/src/errors.ts`) so all errors serialize as `{ error: { code, message, fields? } }`.

## Guardrails

- **No secrets in repo or logs:** Never read, print, or commit `.env` or real credentials. Only `.env.example` with placeholder defaults belongs in git.
- **No weakened tests:** Never skip, relax, or delete tests in `server/test/`, especially `server/test/race.test.ts` or `assertCounterInvariant` in `server/test/helpers.ts`.
- **Test-first & invariant checks:** Any change to registration or capacity logic must include or update Vitest integration tests that assert `assertCounterInvariant(event._id)`.
- **Verify before reporting:** Do not claim a change works until `npm run verify` passes after the final edit.
- **Keep docs accurate:** If behavior, endpoints, or invariants change, update `docs/DECISIONS.md` and `README.md` to match.
