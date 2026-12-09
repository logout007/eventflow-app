import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { Event, Registration } from '../src/models';
import { assertCounterInvariant, cookieFor, makeEvent, makeUser, pastDate, server } from './helpers';

const register = (cookie: string, eventId: string) => request(server).post(`/api/events/${eventId}/registrations`).set('Cookie', cookie);
const cancel = (cookie: string, registrationId: string) => request(server).delete(`/api/registrations/${registrationId}`).set('Cookie', cookie);
const countOf = async (eventId: string) => (await Event.findById(eventId))!.activeRegistrationCount;

describe('registering', () => {
  it('registers an attendee and takes one place', async () => {
    const org = await makeUser('organizer');
    const att = await makeUser('attendee');
    const event = await makeEvent(org);
    const res = await register(cookieFor(att), event.id);
    expect(res.status).toBe(201);
    expect(res.body.registration).toMatchObject({ eventId: event.id, status: 'active' });
    expect(await countOf(event.id)).toBe(1);
    await assertCounterInvariant(event._id);
  });

  it('prevents a second active registration for the same event', async () => {
    const org = await makeUser('organizer');
    const att = await makeUser('attendee');
    const event = await makeEvent(org);
    await register(cookieFor(att), event.id);
    const res = await register(cookieFor(att), event.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALREADY_REGISTERED');
    expect(await countOf(event.id)).toBe(1);
    await assertCounterInvariant(event._id);
  });

  it('enforces one active registration per attendee and event in the database itself', async () => {
    const org = await makeUser('organizer');
    const att = await makeUser('attendee');
    const event = await makeEvent(org);
    await Registration.create({ eventId: event._id, attendeeId: att._id, status: 'active' });
    await expect(Registration.create({ eventId: event._id, attendeeId: att._id, status: 'active' })).rejects.toMatchObject({ code: 11000 });
    await expect(Registration.create({ eventId: event._id, attendeeId: att._id, status: 'canceled' })).resolves.toBeTruthy();
  });

  it('refuses when the event is full, and a cancel frees the place', async () => {
    const org = await makeUser('organizer');
    const [a, b] = [await makeUser('attendee'), await makeUser('attendee')];
    const event = await makeEvent(org, { capacity: 1 });
    const first = await register(cookieFor(a), event.id);
    const full = await register(cookieFor(b), event.id);
    expect(full.status).toBe(409);
    expect(full.body.error).toMatchObject({ code: 'EVENT_FULL', message: 'Sorry, this event is full.' });
    await cancel(cookieFor(a), first.body.registration.id);
    expect((await register(cookieFor(b), event.id)).status).toBe(201);
    await assertCounterInvariant(event._id);
  });

  it('treats an event whose capacity was cut to its count as full', async () => {
    const org = await makeUser('organizer');
    const [a, b] = [await makeUser('attendee'), await makeUser('attendee')];
    const event = await makeEvent(org, { capacity: 5 });
    await register(cookieFor(a), event.id);
    await request(server).patch(`/api/events/${event.id}`).set('Cookie', cookieFor(org)).send({ capacity: 1 });
    const res = await register(cookieFor(b), event.id);
    expect(res.body.error.code).toBe('EVENT_FULL');
    await assertCounterInvariant(event._id);
  });

  it.each([
    ['a draft', { status: 'draft' }, 404, 'NOT_FOUND'],
    ['a canceled event', { status: 'canceled' }, 409, 'EVENT_NOT_AVAILABLE'],
    ['an event that has started', { startAt: pastDate() }, 409, 'EVENT_STARTED'],
  ])('refuses to register for %s', async (_label, overrides, status, code) => {
    const org = await makeUser('organizer');
    const att = await makeUser('attendee');
    const event = await makeEvent(org, overrides);
    const res = await register(cookieFor(att), event.id);
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
    await assertCounterInvariant(event._id);
  });

  it('does not let organizers register', async () => {
    const org = await makeUser('organizer');
    const event = await makeEvent(org);
    const res = await register(cookieFor(org), event.id);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('requires a signed-in attendee', async () => {
    const org = await makeUser('organizer');
    const event = await makeEvent(org);
    expect((await request(server).post(`/api/events/${event.id}/registrations`)).status).toBe(401);
  });
});

describe('canceling a registration', () => {
  it('releases the place, is safe to repeat, and allows registering again', async () => {
    const org = await makeUser('organizer');
    const att = await makeUser('attendee');
    const event = await makeEvent(org);
    const reg = await register(cookieFor(att), event.id);
    const first = await cancel(cookieFor(att), reg.body.registration.id);
    expect(first.status).toBe(200);
    expect(first.body.registration.status).toBe('canceled');
    expect(await countOf(event.id)).toBe(0);
    const again = await cancel(cookieFor(att), reg.body.registration.id);
    expect(again.status).toBe(200);
    expect(await countOf(event.id)).toBe(0);
    expect((await register(cookieFor(att), event.id)).status).toBe(201);
    await assertCounterInvariant(event._id);
  });

  it('refuses after the event has started', async () => {
    const org = await makeUser('organizer');
    const att = await makeUser('attendee');
    const event = await makeEvent(org);
    const reg = await register(cookieFor(att), event.id);
    await Event.updateOne({ _id: event._id }, { startAt: pastDate() });
    const res = await cancel(cookieFor(att), reg.body.registration.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EVENT_STARTED');
    await assertCounterInvariant(event._id);
  });

  it('refuses when the event has been canceled', async () => {
    const org = await makeUser('organizer');
    const att = await makeUser('attendee');
    const event = await makeEvent(org);
    const reg = await register(cookieFor(att), event.id);
    await request(server).post(`/api/events/${event.id}/cancel`).set('Cookie', cookieFor(org));
    const res = await cancel(cookieFor(att), reg.body.registration.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EVENT_NOT_AVAILABLE');
    await assertCounterInvariant(event._id);
  });

  it("does not let an attendee cancel someone else's registration", async () => {
    const org = await makeUser('organizer');
    const [a, b] = [await makeUser('attendee'), await makeUser('attendee')];
    const event = await makeEvent(org);
    const reg = await register(cookieFor(a), event.id);
    const res = await cancel(cookieFor(b), reg.body.registration.id);
    expect(res.status).toBe(404);
    expect(await countOf(event.id)).toBe(1);
    await assertCounterInvariant(event._id);
  });

  it('answers 404 for a malformed registration id', async () => {
    const att = await makeUser('attendee');
    const res = await cancel(cookieFor(att), 'xyz');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('registration views', () => {
  it('shows the organizer their attendees, never another organizer, and never a password hash', async () => {
    const a = await makeUser('organizer');
    const b = await makeUser('organizer');
    const [ada, bob] = [await makeUser('attendee', { name: 'Ada' }), await makeUser('attendee', { name: 'Bob' })];
    const event = await makeEvent(a);
    await register(cookieFor(ada), event.id);
    const bobReg = await register(cookieFor(bob), event.id);
    await cancel(cookieFor(bob), bobReg.body.registration.id);

    const res = await request(server).get(`/api/organizer/events/${event.id}/attendees`).set('Cookie', cookieFor(a));
    expect(res.status).toBe(200);
    expect(res.body.timeZone).toBe(event.timeZone);
    expect(res.body.attendees).toHaveLength(1);
    expect(res.body.attendees[0]).toMatchObject({ name: 'Ada', email: ada.email });
    expect(Date.parse(res.body.attendees[0].registeredAt)).not.toBeNaN();
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');

    const other = await request(server).get(`/api/organizer/events/${event.id}/attendees`).set('Cookie', cookieFor(b));
    expect(other.status).toBe(404);
    await assertCounterInvariant(event._id);
  });

  it("includes the attendee's own registration on the event detail", async () => {
    const org = await makeUser('organizer');
    const att = await makeUser('attendee');
    const event = await makeEvent(org);
    const before = await request(server).get(`/api/events/${event.id}`).set('Cookie', cookieFor(att));
    expect(before.body.event.myRegistration).toBeNull();
    const reg = await register(cookieFor(att), event.id);
    const after = await request(server).get(`/api/events/${event.id}`).set('Cookie', cookieFor(att));
    expect(after.body.event.myRegistration).toEqual({ id: reg.body.registration.id, status: 'active' });
    expect(after.body.event.placesRemaining).toBe(9);
    await assertCounterInvariant(event._id);
  });

  it('lists only upcoming active registrations on the attendee dashboard', async () => {
    const org = await makeUser('organizer');
    const att = await makeUser('attendee');
    const kept = await makeEvent(org, { title: 'Kept' });
    const dropped = await makeEvent(org, { title: 'Dropped' });
    const past = await makeEvent(org, { title: 'Past' });
    await register(cookieFor(att), kept.id);
    const d = await register(cookieFor(att), dropped.id);
    await cancel(cookieFor(att), d.body.registration.id);
    await register(cookieFor(att), past.id);
    await Event.updateOne({ _id: past._id }, { startAt: pastDate() });

    const res = await request(server).get('/api/me/registrations').set('Cookie', cookieFor(att));
    expect(res.status).toBe(200);
    expect(res.body.registrations.map((r: { event: { title: string } }) => r.event.title)).toEqual(['Kept']);
    for (const e of [kept, dropped, past]) await assertCounterInvariant(e._id);
  });
});
