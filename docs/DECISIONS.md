# Data model, decisions, assumptions and trade-offs

## Data model (MongoDB, three collections)

**User**: `name`, `email` (unique, stored lowercase), `passwordHash` (`select: false`, so it is never loaded unless asked for), `role` (`organizer` | `attendee`).

**Event**:

| Field | Notes |
|---|---|
| `organizerId` | Always taken from the session, never from the request body |
| `title`, `description`, `venue` | Trimmed; whitespace-only is rejected |
| `startAt` | A UTC instant |
| `timeZone` | The IANA zone the organizer chose, stored exactly as given |
| `capacity` | Integer ≥ 1 |
| `status` | `draft` → `published`; either can be `canceled`, which is final |
| `activeRegistrationCount` | A counter kept equal to the number of active registrations |

Indexes: `{status, startAt}` for the public listing and `{organizerId, startAt}` for the dashboard. The API also returns `startLocal` (the wall-clock time in the event's zone) and `placesRemaining`.

**Registration**: `eventId`, `attendeeId`, `status` (`active` | `canceled`), `registeredAt`, `canceledAt`. Canceling keeps the row as history.

- A partial unique index on `{eventId, attendeeId}` where `status: 'active'` means the database itself refuses a second active registration, while still allowing re-registration after a cancel.
- An index on `{attendeeId, status}` serves the attendee dashboard.

Why a counter on the event instead of counting registrations? It turns "is there a place left?" into a condition on a single document, which MongoDB can check and update atomically.

## The capacity constraint

Registering runs inside one MongoDB transaction (`mongoose.connection.transaction`):

1. If this attendee already has an active registration for the event → `409 ALREADY_REGISTERED`.
2. Take a place with one conditional update:
   `findOneAndUpdate({ _id, status: 'published', startAt > now, $expr: activeRegistrationCount < capacity }, { $inc: { activeRegistrationCount: 1 } })`.
   The check and the increment happen as one step, so two requests can never both see "1 place left" and both succeed.
3. If nothing matched, read the event once to explain why: `404` for a missing event or a draft, `409 EVENT_NOT_AVAILABLE` (canceled), `EVENT_STARTED` or `EVENT_FULL`.
4. Insert the registration.

When many requests hit the same event at once, MongoDB reports write conflicts. The transaction helper retries those automatically, and each retry sees the new count. The result is that the exact number of places are taken, everyone else gets `EVENT_FULL`, and nobody sees a 500. The unique index is the backstop for the same attendee double-clicking: a duplicate-key error is mapped to `ALREADY_REGISTERED`.

Canceling a registration marks it canceled and decrements the counter in the same transaction. A cancel that was already done returns success without decrementing twice.

Editing the capacity is a single conditional update: `{ activeRegistrationCount ≤ newCapacity }`. That makes it atomic against concurrent registrations, and lowering it below the current registrations gives `409 CAPACITY_BELOW_REGISTRATIONS` with a message under the field.

The race test fires 50 simultaneous requests at 5 places (and 10 at 1), five times each, and checks that exactly `capacity` succeed.

## Key decisions

| Decision | Options considered | Chosen | Why |
|---|---|---|---|
| Where MongoDB runs | mongodb-memory-server; native install; Atlas | mongodb-memory-server, one-node replica set | Nothing to install, a real `mongod`, transactions work, and tests use the same engine |
| Dev data across restarts | persisted folder; fresh each start | fresh each start, auto-seeded | Persisted replica sets break when the port changes, and OneDrive can lock DB files. `MONGODB_URI` gives persistence |
| Capacity check | count then insert; version field with my own retry; conditional `$inc` in a transaction | conditional `$inc` in a transaction | Count-then-insert races; the driver's retry is less code than my own |
| Password hashing | bcrypt; bcryptjs; node:crypto scrypt | scrypt + `timingSafeEqual` | No native build on Windows, no dependency |
| Validation | shared package; server only | server only (Zod) | The server is the trust boundary; the client shows the server's field errors |
| Date input | Mantine DateTimePicker; native `datetime-local` | native `datetime-local` + zone picker | The value is already `YYYY-MM-DDTHH:mm` in the event's zone; no conversion through the browser's zone |
| Auth | full signup; seeded accounts | seeded accounts, JWT in an httpOnly cookie | The brief allows simplified auth; hardening is listed in the README |
| Not-yours vs not-found | 403; 404 | 404 | Another organizer's event is reported as not found, so ids can't be probed |

## Time zones

- The organizer enters a wall-clock time (e.g. 19:00) and picks the event's IANA zone. The server converts it to UTC with Luxon and stores both.
- Times are always shown in the **event's** zone with its offset, e.g. `Sun, 20 Dec 2026, 7:00 pm GMT-5 · America/New_York`. Someone browsing from India sees when the event happens where it happens.
- A time that doesn't exist in that zone (skipped by a daylight-saving jump) is rejected with a clear message. Unknown zones are rejected.
- The zone list in the editor always includes the current value, because the browser's list omits a few valid zones such as `Asia/Kolkata` and `UTC`.

## Assumptions

- Events have a start time and no end time. "Started" means `startAt ≤ now`: from then on you can't register, cancel a registration, or edit the event. The exception is a draft nobody can see: it can still be edited or canceled, and published only with a new future start.
- At an ambiguous time (when clocks fall back), Luxon picks the later of the two instants (standard time), e.g. 01:30 in New York on 3 Nov 2030 becomes 06:30 UTC.
- Changing an event's zone keeps the entered wall-clock time (19:00 stays 19:00 in the new zone). The edit form always sends the time and zone together.
- Status only moves forward: draft → published, and either can be canceled. No unpublishing, because people may already have registered. Canceling is final; existing registrations stay and show "Event canceled" on the attendee's dashboard.
- A canceled or draft event doesn't appear in the public listing. A draft is visible only to its owner, and so is a canceled event nobody registered for (such as a canceled draft). A canceled event with registrations stays viewable so its attendees can see what happened.
- Time zones are stored with their proper capitalisation (`america/new_york` becomes `America/New_York`); legacy aliases such as `Asia/Calcutta` are kept as given.
- An organizer can't register for events; attendees can't create them.
- The public listing shows the next 50 upcoming events (no pagination needed at this scale).

## Trade-offs

- **In-memory dev database:** zero setup, and every demo is reproducible, but data is lost on restart unless `MONGODB_URI` is set.
- **A counter on the event:** fast, atomic checks, at the cost of keeping it in sync. Every write path that changes registrations runs in a transaction, and every test that registers or cancels asserts the counter matches.
- **Seeded accounts instead of signup:** less to build, more time for correctness and tests, but not production-ready auth.
- **No frontend tests:** the risk sits in the server rules, which have 66 integration tests against a real database. I verified the UI by hand in the browser.

## Done / not done / next

**Done:**

- Discovery with loading, error and empty states
- Event detail
- Register and cancel, with clear messages for full, started, canceled and duplicate cases
- Organizer dashboard (capacity, registered, available), create, edit, publish, cancel, and the attendee list
- Attendee dashboard
- Event time zones
- Race-safe capacity
- Ownership checks
- Seeded demo data, the test suite and docs

**Not done (deliberately cut):**

- signup and password reset
- search, filters and pagination
- event end times
- waitlists
- email notifications
- frontend tests
- deployment

**Next, with more time:**

- a waitlist that promotes the next person when a place frees up
- search and filters by date or city
- end times and multi-day events
- real auth (see the README's hardening list)
- Playwright tests for the main flows
- an audit log of organizer changes
- deployment with a managed MongoDB replica set
