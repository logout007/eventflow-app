import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { assertCounterInvariant, cookieFor, makeEvent, makeUser, server } from './helpers';

const cases = [
  { capacity: 5, attendees: 50 },
  { capacity: 1, attendees: 10 },
];
const runs = [1, 2, 3, 4, 5];

describe('simultaneous registrations for the last places', () => {
  it.each(cases.flatMap((c) => runs.map((run) => ({ ...c, run }))))(
    'capacity $capacity, $attendees at once (run $run): never overbooks',
    async ({ capacity, attendees }) => {
      const org = await makeUser('organizer');
      const event = await makeEvent(org, { capacity });
      const people = await Promise.all(Array.from({ length: attendees }, () => makeUser('attendee')));

      const responses = await Promise.all(
        people.map((p) => request(server).post(`/api/events/${event.id}/registrations`).set('Cookie', cookieFor(p))),
      );

      const created = responses.filter((r) => r.status === 201);
      const rejected = responses.filter((r) => r.status !== 201);
      expect(created).toHaveLength(capacity);
      expect(rejected.every((r) => r.status === 409 && r.body.error.code === 'EVENT_FULL')).toBe(true);
      expect(responses.some((r) => r.status >= 500)).toBe(false);
      await assertCounterInvariant(event._id);
    },
    60_000,
  );
});
