---
paths:
  - "server/test/**"
  - "server/src/**"
---

# Testing & Verification Guardrails

- **Real database tests:** Server tests run against an in-memory MongoDB replica set (`server/test/global-setup.ts`, `server/test/setup.ts`) so transactions and indexes behave like production. Do not mock Mongoose models or transactions.
- **Shared test helpers (`server/test/helpers.ts`):** Reuse `server`, `makeUser`, `cookieFor`, `makeEvent`, `validEventBody`, and `assertCounterInvariant` instead of duplicating setup code.
- **Counter invariant check:** Every test that calls `register` or `cancel` must assert `await assertCounterInvariant(event._id)`.
- **Concurrency safety:** Keep `server/test/race.test.ts` intact (50 concurrent requests for 5 places and 10 for 1 place, 5 runs each) and run the full suite (`npm test`) before finishing.
