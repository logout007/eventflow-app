---
paths:
  - "server/src/**"
---

# Server Invariants & Guardrails

- **Routes (`server/src/routes.ts`):**
  - Keep `optionalAuth` mounted on `/api` and protect mutations/private reads with `requireAuth` or `requireRole(...)`.
  - Express 5 types `req.params.*` as `string | string[]`; coerce route params explicitly with `String(req.params.id)`.
- **Models & Indexes (`server/src/models.ts`):**
  - Keep `passwordHash` marked `select: false` on `User`.
  - Preserve the partial unique index `{ eventId: 1, attendeeId: 1 }` where `status: 'active'` on `Registration` as the database-level backstop against duplicate active registrations.
- **Transactions & Concurrency (`server/src/services/registrations.ts`, `server/src/services/events.ts`):**
  - Wrap multi-step registration/cancellation writes in `mongoose.connection.transaction(...)`.
  - Use conditional `findOneAndUpdate` checks (`status: 'published'`, `startAt: { $gt: now }`, `$expr: { $lt: ['$activeRegistrationCount', '$capacity'] }`) and map MongoDB duplicate-key code `11000` to `409 ALREADY_REGISTERED`.
  - On `updateEvent`, guard capacity reductions with `activeRegistrationCount: { $lte: set.capacity }` in the query filter and allow editing stale drafts only if `publishingAsIs` is false.
- **Validation & Errors (`server/src/errors.ts`, `server/src/services/events.ts`):**
  - Always parse untrusted `req.body` with `z.strictObject(...)` so unknown fields (like `organizerId` or `activeRegistrationCount`) are rejected with `400 VALIDATION_ERROR`.
  - Use `AppError`, `notFound`, and `validationError` from `server/src/errors.ts`; never return ad-hoc error JSON shapes.
