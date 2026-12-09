# Demo video script (about 5 minutes)

The brief asks for "a short demo video or live walkthrough showing the main flow and your approach to the capacity constraint". This script covers both, in that order.

Each scene has **Do** (what to click or type) and **Say** (what to say). Read the Say lines in your own words; they are a guide, not a teleprompter.

## Before you record

1. **Restart the app right before recording.** Data resets on every start, so the workshop starts with exactly 1 place left. In a terminal at the repo root:
   ```
   npm run dev
   ```
   Wait for `API listening on http://localhost:4000`.
2. Open a browser at http://localhost:5173. Make sure you're logged out (click **Log out** if you see it).
3. Open the project in your editor, with these files ready in tabs:
   - `server/src/services/registrations.ts`
   - `server/src/models.ts`
   - `server/test/race.test.ts`
4. Open a **second terminal** at the repo root for the test run (leave the first one running the app).
5. Do one full dry run, then **restart `npm run dev`** again before the real take: the dry run uses up the last place.
6. Recording tools:
   - **Xbox Game Bar** (Win + Alt + R) records only one window, so it can't follow you from the browser to the editor.
   - Use **Clipchamp** or **OBS Studio**, which record the whole screen.
   - Zoom the browser and editor to about 125% so text is readable.

## Scene 1: Intro and setup (0:00–0:30)

**Do:** Show the terminal where `npm run dev` is running. Point at the lines `Seeded demo data` and `API listening on http://localhost:4000`.

**Say:** "This is an event management app: React and Mantine on the front end, Express and TypeScript on the back end, MongoDB for data. One command starts everything. There's no database to install, because the server starts its own MongoDB replica set and fills it with demo data on every start, so every run begins from the same state."

## Scene 2: Discovery, logged out (0:30–1:00)

**Do:**
1. Show the home page with the three upcoming events.
2. Point at the times: Kolkata `GMT+5:30` and New York `GMT-5`.
3. Point at the workshop's **1 place left** badge.
4. Click **NYC Product Design Night**. Show the details and the **Log in to register** button.
5. **Copy this event's URL** from the address bar and paste it somewhere (Notepad). You'll need it in Scene 6.

**Say:** "Anyone can browse published, upcoming events. Each event's time is shown in the event's own time zone, with its offset, so you always see when it happens where it happens. Drafts, canceled and past events don't appear here."

## Scene 3: Organizer creates and manages an event (1:00–2:00)

**Do:**
1. Click **Log in**, then the **organizer1@example.com** demo button, then **Log in**.
2. On the dashboard, point at the **Capacity / Registered / Available** columns and the status badges.
3. Click **New event** and fill it in:
   - Title: `Winter Launch Party`
   - Description: `Demos and drinks.`
   - Venue: `Hall A, Manhattan`
   - Starts: any date next week, at **7:00 PM**
   - Time zone: type `America/New_York` and pick it
   - Capacity: `20`
   - Status: **Published**
4. Click **Create event**. In the dashboard, point at `7:00 pm GMT-5 · America/New_York`.
5. Click **Edit** on **Hands-on MongoDB Workshop**. Change Capacity to `1` and click **Save changes**. Point at the red message under Capacity: "At least 2 people are registered". Click **Back**.
6. Click **Attendees** on the workshop and show the two attendees.

**Say:** "Organizers create events with a start time and an explicit time zone. The server converts the local time to UTC and keeps the zone, and it rejects times that don't exist because of a daylight-saving jump. An organizer can't lower capacity below the people already registered; the server refuses and the form shows why. They only ever see and change their own events."

## Scene 4: Attendee takes the last place (2:00–2:50)

**Do:**
1. Click **Log out**, then log in with the **attendee3@example.com** demo button.
2. Open **Hands-on MongoDB Workshop** and click **Register**.
3. Point at three things: the "You're registered!" toast, the **Full** badge with **0 remaining**, and the button that now says **Cancel registration**.
4. Click **My registrations** and show the workshop listed.
5. Click **Cancel** there. Show that the list is now empty. Go back to the home page: the workshop shows **1 place left** again.

**Say:** "Attendees register in one click and see clear messages when an event is full, has started or was canceled. They can't register twice, and canceling gives the place back right away."

## Scene 5: The capacity constraint (2:50–4:10). The most important part

**Do:**
1. Open `server/src/services/registrations.ts` and scroll to `register`.
2. Point at `Event.findOneAndUpdate` with the condition `activeRegistrationCount < capacity` and `$inc`.
3. Point at `whyNotRegistrable` (the reason mapping) and the `11000` catch.
4. Open `server/src/models.ts` and point at the partial unique index on registrations.
5. In the second terminal run:
   ```
   npm -w server test -- race --reporter=verbose
   ```
6. It takes about 15 seconds. Show the 10 green lines, such as `capacity 5, 50 at once (run 1): never overbooks`, and `Tests 10 passed`.
7. Optionally run `npm test` to show all 65 tests passing.

**Say:**
- "The hard part is the last place. If two people press Register at the same moment, a naive 'count, then insert' lets both through."
- "Instead, each event keeps a counter of active registrations. Taking a place is one conditional update: increase the counter only if it's still below capacity and the event is published and hasn't started. MongoDB does that check and the increase as a single atomic step, so two requests can never both get the last place."
- "It runs in a transaction together with inserting the registration. When many requests collide, MongoDB reports write conflicts and the transaction is retried automatically, so people get 'event full', never an error."
- "If the update matches nothing, the server reads the event once to say exactly why: full, started, canceled or not found."
- "As a backstop, a partial unique index in the database allows only one active registration per person per event."
- "This test sends 50 registrations at once for 5 places, and 10 at once for 1 place, five times each. Every run gets exactly 5, or exactly 1, successes, everyone else gets 'event full', there are no server errors, and the counter matches the real registrations afterwards."

## Scene 6: Access control (4:10–4:40)

**Do:**
1. Log out, then log in as **organizer1@example.com** again.
2. In the address bar, take the NYC event URL you copied in Scene 2 (it belongs to organizer2). Change `/events/<id>` to `/organizer/events/<id>/attendees` and press Enter.
3. Show the alert: **Event was not found.**

**Say:** "Permissions are enforced on the server, not just hidden in the UI. Another organizer's event answers 'not found', so you can't even tell whether it exists. Tests also check that someone else's edit or cancel changes nothing."

## Scene 7: Wrap-up (4:40–5:00)

**Do:** Show `docs/DECISIONS.md` scrolled to "Done / not done / next", then the README's "AI usage" section.

**Say:** "The README has setup, accounts and how to run the tests. DECISIONS explains the data model, the trade-offs, what's done, and what I'd do next: a waitlist, search, and real sign-up. I used Claude Code as a pair programmer for design, reviews and implementation, and I verified the behavior myself. Thanks for watching."

## If something goes wrong while recording

- **The workshop already says Full:** you registered during a dry run. Stop `npm run dev` with Ctrl+C and start it again; the data resets.
- **A page shows "Can't reach the server":** the API isn't running. Check the first terminal.
- **You forgot to copy the NYC URL:** log out, open the NYC event from the home page, and copy it then.
