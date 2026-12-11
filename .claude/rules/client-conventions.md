---
paths:
  - "client/src/**"
---

# Client Conventions & Guardrails

- **API boundary (`client/src/api.ts`):**
  - Route all HTTP requests through `apiFetch<T>` and handle `ApiError` (`err.message` and `err.fields` for inline Mantine field errors).
  - Never duplicate authorization or capacity logic as the primary check on the client; treat UI disables/badges as presentation over server-enforced rules.
- **Time zones:**
  - Always render event dates using `formatEventTime(event.startAt, event.timeZone)` so times reflect the event's IANA zone, not the user's browser zone.
  - In `EventEditor`, preserve `startLocal` (`YYYY-MM-DDTHH:mm`) and `timeZone` together and always include the event's current `timeZone` in the selector options.
- **Async UI states (`client/src/QueryState.tsx`, `client/src/App.tsx`):**
  - Use `QueryState` for query loading, error + Retry, and empty states.
  - Keep `RequireRole` wrapped in `QueryState` so API outages show an error + Retry instead of redirecting to `/login`.
