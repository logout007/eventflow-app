# Assignment brief (verbatim from Appening, received 2026-12-09)

Full-Stack Engineering Assignment: Event Management App

## Objective
Build a small event management application where organizers can create events and attendees can discover and register for them. The goal is to deliver a complete, usable product journey, not a production-scale Eventbrite clone.
You may use AI tools and documentation. You should understand, explain and verify the code you submit.

## Suggested stack
- Frontend: React or Next.js
- Backend: Node.js using a framework of your choice
- Database: PostgreSQL, MySQL or MongoDB
- TypeScript is preferred but not mandatory

You may use existing UI libraries. The application should run locally with clear setup instructions. Deployment is optional.

## User roles
- Organizer: Creates and manages their own events and views registrations.
- Attendee: Browses events and manages their own registrations.

You may use seeded accounts or a simple authentication implementation. Explain any shortcuts and how you would secure them in production. Role and ownership checks must be enforced by the backend, not just hidden in the UI.

## Core requirements

### 1. Event creation and management
An organizer can create and edit an event with:
- Title and description
- Start date and time, including the event's time zone
- Venue or location
- Maximum attendee capacity
- Status: draft, published or canceled

Only the event's organizer should be able to edit or cancel it. Validate required fields, ensure capacity is positive and prevent capacity from being reduced below the number of active registrations.

### 2. Event discovery
- Show published, upcoming events on a public listing page.
- Show an event detail page with its description, schedule, location, capacity and number of places remaining.
- Show clear empty, loading and error states.
- Draft and canceled events must not appear as available for registration.

### 3. Attendee registration
A signed-in attendee can register for an available event and cancel their own registration.
The system must:
- Prevent the same attendee from holding multiple active registrations for the same event.
- Prevent registrations when the event is full, canceled or has started.
- Release a place when a registration is canceled.
- Handle simultaneous requests for the last place without exceeding capacity.
- Display useful success and error messages.

### 4. Organizer dashboard
- List the organizer's events and their status.
- Show capacity, active registrations and available places for each event.
- Show the attendee list for an event, including name, email and registration time.
- Ensure an organizer cannot access another organizer's attendee list.

### 5. Attendee dashboard
Show the attendee's upcoming registrations, their event details and an option to cancel. Canceled registrations should be clearly distinguished or omitted.

## Testing
Include a few meaningful automated tests. At minimum, demonstrate how you verified duplicate-registration prevention, capacity handling and ownership checks. For simultaneous registration, provide an automated test if practical, or document how to reproduce your verification.

## Submission
1. A repository or archive containing the source code.
2. A README with setup and run instructions, environment variables, any seeded accounts, and instructions to run tests. Do not include real secrets.
3. A short explanation of your data model, key decisions, assumptions and trade-offs.
4. What you completed, what remains unfinished, and what you would improve with more time.
5. A short demo video or live walkthrough showing the main flow and your approach to the capacity constraint.

## AI usage
You may use AI coding tools. Briefly state how you used them and be prepared to explain, debug and modify the submitted code. Do not put confidential information or real credentials into external tools.

## Evaluation
- A working end-to-end experience and thoughtful prioritization
- Code structure and clarity across frontend, backend and database
- Data correctness, validation, error handling and access control
- Meaningful testing and ability to explain trade-offs
- Usability and attention to detail
- Ownership of the solution, including any AI-generated code
