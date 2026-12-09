import { DateTime } from 'luxon';
import { hashPassword } from './auth';
import { Event, User } from './models';
import { createEvent } from './services/events';
import { register } from './services/registrations';

const PASSWORD = 'password123';

/** Wall-clock time N days from now at a fixed hour, in the given zone. */
const inDays = (days: number, hour: number, zone: string) =>
  DateTime.now().setZone(zone).plus({ days }).set({ hour, minute: 0 }).toFormat("yyyy-MM-dd'T'HH:mm");

/** Fills an empty database with demo accounts and events. Does nothing if any user exists. */
export async function seedIfEmpty(): Promise<void> {
  if (await User.exists({})) return;
  const passwordHash = await hashPassword(PASSWORD);
  const [org1, org2, att1, att2] = await User.create([
    { name: 'Priya Organizer', email: 'organizer1@example.com', passwordHash, role: 'organizer' },
    { name: 'Sam Organizer', email: 'organizer2@example.com', passwordHash, role: 'organizer' },
    { name: 'Ada Attendee', email: 'attendee1@example.com', passwordHash, role: 'attendee' },
    { name: 'Bob Attendee', email: 'attendee2@example.com', passwordHash, role: 'attendee' },
    { name: 'Cleo Attendee', email: 'attendee3@example.com', passwordHash, role: 'attendee' },
  ]);
  const o1 = String(org1._id);
  const o2 = String(org2._id);

  await createEvent(o1, {
    title: 'Bengaluru React Meetup',
    description: 'Talks on React Server Components and state management, followed by networking.',
    startLocal: inDays(10, 18, 'Asia/Kolkata'),
    timeZone: 'Asia/Kolkata',
    venue: 'Koramangala Tech Hub, Bengaluru',
    capacity: 40,
    status: 'published',
  });
  await createEvent(o2, {
    title: 'NYC Product Design Night',
    description: 'Portfolio reviews and a panel on designing for accessibility.',
    startLocal: inDays(14, 19, 'America/New_York'),
    timeZone: 'America/New_York',
    venue: 'Chelsea Studio, New York',
    capacity: 25,
    status: 'published',
  });
  const nearlyFull = await createEvent(o1, {
    title: 'Hands-on MongoDB Workshop',
    description: 'A small-group workshop on schema design and transactions. Bring a laptop.',
    startLocal: inDays(5, 10, 'Asia/Kolkata'),
    timeZone: 'Asia/Kolkata',
    venue: 'Indiranagar Co-work, Bengaluru',
    capacity: 3,
    status: 'published',
  });
  await register(String(att1._id), nearlyFull.id);
  await register(String(att2._id), nearlyFull.id);

  await createEvent(o2, {
    title: 'Startup Pitch Practice (draft)',
    description: 'Still planning the format.',
    startLocal: inDays(30, 17, 'America/New_York'),
    timeZone: 'America/New_York',
    venue: 'TBD',
    capacity: 15,
    status: 'draft',
  });

  // Canceled and past events skip the API's future-start rule, so they are inserted directly.
  const base = { description: 'Seeded for the demo.', activeRegistrationCount: 0 };
  await Event.create([
    { ...base, organizerId: org1._id, title: 'Rooftop Mixer (canceled)', venue: 'MG Road, Bengaluru', timeZone: 'Asia/Kolkata', startAt: DateTime.now().plus({ days: 7 }).toJSDate(), capacity: 50, status: 'canceled' },
    { ...base, organizerId: org2._id, title: 'Last Month’s Hack Night', venue: 'Brooklyn Lab, New York', timeZone: 'America/New_York', startAt: DateTime.now().minus({ days: 20 }).toJSDate(), capacity: 30, status: 'published' },
  ]);
  console.log('Seeded demo data. Log in as organizer1@example.com or attendee1@example.com (password: password123).');
}
