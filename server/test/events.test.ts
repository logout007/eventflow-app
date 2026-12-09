import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { Event } from '../src/models';
import { cookieFor, makeEvent, makeUser, pastDate, server, validEventBody } from './helpers';

const create = async (cookie: string, body: Record<string, unknown>) =>
  request(server).post('/api/events').set('Cookie', cookie).send(body);

describe('event time zones', () => {
  it('converts the wall-clock time in the event zone to UTC and returns it back', async () => {
    const org = await makeUser('organizer');
    const res = await create(cookieFor(org), validEventBody());
    expect(res.status).toBe(201);
    expect(res.body.event.startAt).toBe('2030-12-21T00:00:00.000Z');
    expect(res.body.event.startLocal).toBe('2030-12-20T19:00');
    expect(res.body.event.timeZone).toBe('America/New_York');
  });

  it('rejects a time that does not exist because of a daylight-saving jump', async () => {
    const org = await makeUser('organizer');
    const res = await create(cookieFor(org), validEventBody({ startLocal: '2030-03-10T02:30' }));
    expect(res.status).toBe(400);
    expect(res.body.error.fields.startLocal).toMatch(/doesn't exist/);
  });

  it('rejects an unknown time zone', async () => {
    const org = await makeUser('organizer');
    const res = await create(cookieFor(org), validEventBody({ timeZone: 'Mars/Base' }));
    expect(res.status).toBe(400);
    expect(res.body.error.fields.timeZone).toBeTruthy();
  });

  it('accepts a legacy zone alias and stores it as given', async () => {
    const org = await makeUser('organizer');
    const res = await create(cookieFor(org), validEventBody({ timeZone: 'Asia/Calcutta' }));
    expect(res.status).toBe(201);
    expect(res.body.event.timeZone).toBe('Asia/Calcutta');
  });
});

describe('event validation', () => {
  it('takes the organizer from the session and rejects organizerId in the body', async () => {
    const org = await makeUser('organizer');
    const res = await create(cookieFor(org), validEventBody({ organizerId: org.id }));
    expect(res.status).toBe(400);
    const ok = await create(cookieFor(org), validEventBody());
    expect(ok.body.event.organizerId).toBe(org.id);
  });

  it.each([
    ['missing title', { title: undefined }, 'title'],
    ['whitespace-only title', { title: '   ' }, 'title'],
    ['whitespace-only venue', { venue: '   ' }, 'venue'],
    ['capacity 0', { capacity: 0 }, 'capacity'],
    ['past start', { startLocal: '2020-01-01T10:00' }, 'startLocal'],
  ])('rejects %s', async (_label, overrides, field) => {
    const org = await makeUser('organizer');
    const res = await create(cookieFor(org), validEventBody(overrides));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.fields[field]).toBeTruthy();
  });

  it('does not let an attendee create events', async () => {
    const att = await makeUser('attendee');
    const res = await create(cookieFor(att), validEventBody());
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});

describe('event discovery and access', () => {
  it('lists only published, upcoming events', async () => {
    const org = await makeUser('organizer');
    const shown = await makeEvent(org, { title: 'Shown' });
    await makeEvent(org, { title: 'Draft', status: 'draft' });
    await makeEvent(org, { title: 'Canceled', status: 'canceled' });
    await makeEvent(org, { title: 'Past', startAt: pastDate() });
    const res = await request(server).get('/api/events');
    expect(res.status).toBe(200);
    expect(res.body.events.map((e: { id: string }) => e.id)).toEqual([shown.id]);
    expect(res.body.events[0].placesRemaining).toBe(10);
  });

  it('hides a draft from everyone but its owner', async () => {
    const owner = await makeUser('organizer');
    const other = await makeUser('organizer');
    const draft = await makeEvent(owner, { status: 'draft' });
    expect((await request(server).get(`/api/events/${draft.id}`)).status).toBe(404);
    expect((await request(server).get(`/api/events/${draft.id}`).set('Cookie', cookieFor(other))).status).toBe(404);
    expect((await request(server).get(`/api/events/${draft.id}`).set('Cookie', cookieFor(owner))).status).toBe(200);
  });

  it('answers 404 for a malformed event id', async () => {
    const res = await request(server).get('/api/events/abc');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it("does not let another organizer edit or cancel someone else's event", async () => {
    const a = await makeUser('organizer');
    const b = await makeUser('organizer');
    const event = await makeEvent(a, { title: 'Original' });
    const patch = await request(server).patch(`/api/events/${event.id}`).set('Cookie', cookieFor(b)).send({ title: 'Hacked' });
    const cancel = await request(server).post(`/api/events/${event.id}/cancel`).set('Cookie', cookieFor(b));
    expect(patch.status).toBe(404);
    expect(cancel.status).toBe(404);
    const after = await Event.findById(event.id);
    expect(after?.title).toBe('Original');
    expect(after?.status).toBe('published');
  });

  it("lists only the organizer's own events on the dashboard", async () => {
    const a = await makeUser('organizer');
    const b = await makeUser('organizer');
    const mine = await makeEvent(a, { status: 'draft', capacity: 5, activeRegistrationCount: 0 });
    await makeEvent(b);
    const res = await request(server).get('/api/organizer/events').set('Cookie', cookieFor(a));
    expect(res.status).toBe(200);
    expect(res.body.events).toHaveLength(1);
    expect(res.body.events[0]).toMatchObject({ id: mine.id, status: 'draft', capacity: 5, placesRemaining: 5 });
  });
});

describe('event editing rules', () => {
  it('edits fields and publishes a draft', async () => {
    const org = await makeUser('organizer');
    const event = await makeEvent(org, { status: 'draft' });
    const res = await request(server)
      .patch(`/api/events/${event.id}`)
      .set('Cookie', cookieFor(org))
      .send({ title: 'Renamed', status: 'published', startLocal: '2030-06-01T09:30', timeZone: 'Asia/Kolkata' });
    expect(res.status).toBe(200);
    expect(res.body.event).toMatchObject({ title: 'Renamed', status: 'published', startLocal: '2030-06-01T09:30', startAt: '2030-06-01T04:00:00.000Z' });
  });

  it('does not allow unpublishing', async () => {
    const org = await makeUser('organizer');
    const event = await makeEvent(org);
    const res = await request(server).patch(`/api/events/${event.id}`).set('Cookie', cookieFor(org)).send({ status: 'draft' });
    expect(res.status).toBe(400);
  });

  it('requires startLocal and timeZone together', async () => {
    const org = await makeUser('organizer');
    const event = await makeEvent(org);
    const res = await request(server).patch(`/api/events/${event.id}`).set('Cookie', cookieFor(org)).send({ startLocal: '2030-06-01T09:30' });
    expect(res.status).toBe(400);
  });

  it('refuses to reduce capacity below active registrations', async () => {
    const org = await makeUser('organizer');
    const event = await makeEvent(org, { capacity: 5, activeRegistrationCount: 3 });
    const res = await request(server).patch(`/api/events/${event.id}`).set('Cookie', cookieFor(org)).send({ capacity: 2 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CAPACITY_BELOW_REGISTRATIONS');
    const ok = await request(server).patch(`/api/events/${event.id}`).set('Cookie', cookieFor(org)).send({ capacity: 3 });
    expect(ok.status).toBe(200);
    expect(ok.body.event.placesRemaining).toBe(0);
  });

  it('refuses to edit a canceled event', async () => {
    const org = await makeUser('organizer');
    const event = await makeEvent(org, { status: 'canceled' });
    const res = await request(server).patch(`/api/events/${event.id}`).set('Cookie', cookieFor(org)).send({ title: 'x' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EVENT_NOT_AVAILABLE');
  });

  it('refuses to edit an event that has started', async () => {
    const org = await makeUser('organizer');
    const event = await makeEvent(org, { startAt: pastDate() });
    const res = await request(server).patch(`/api/events/${event.id}`).set('Cookie', cookieFor(org)).send({ title: 'x' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EVENT_STARTED');
  });

  it('lets the organizer reschedule or cancel a draft whose date has passed, but not publish it as is', async () => {
    const org = await makeUser('organizer');
    const stale = await makeEvent(org, { status: 'draft', startAt: pastDate() });
    const publishAsIs = await request(server).patch(`/api/events/${stale.id}`).set('Cookie', cookieFor(org)).send({ status: 'published' });
    expect(publishAsIs.status).toBe(409);
    expect(publishAsIs.body.error.code).toBe('EVENT_STARTED');
    const moved = await request(server)
      .patch(`/api/events/${stale.id}`)
      .set('Cookie', cookieFor(org))
      .send({ startLocal: '2030-06-01T09:30', timeZone: 'UTC', status: 'published' });
    expect(moved.status).toBe(200);
    expect(moved.body.event).toMatchObject({ status: 'published', startAt: '2030-06-01T09:30:00.000Z' });

    const other = await makeEvent(org, { status: 'draft', startAt: pastDate() });
    const canceled = await request(server).post(`/api/events/${other.id}/cancel`).set('Cookie', cookieFor(org));
    expect(canceled.status).toBe(200);
    expect(canceled.body.event.status).toBe('canceled');
  });

  it('cancels an event, and canceling again is harmless', async () => {
    const org = await makeUser('organizer');
    const event = await makeEvent(org);
    const first = await request(server).post(`/api/events/${event.id}/cancel`).set('Cookie', cookieFor(org));
    const second = await request(server).post(`/api/events/${event.id}/cancel`).set('Cookie', cookieFor(org));
    expect(first.status).toBe(200);
    expect(first.body.event.status).toBe('canceled');
    expect(second.status).toBe(200);
  });
});

describe('review follow-ups', () => {
  it('keeps a canceled draft private to its owner', async () => {
    const owner = await makeUser('organizer');
    const draft = await makeEvent(owner, { status: 'draft' });
    await request(server).post(`/api/events/${draft.id}/cancel`).set('Cookie', cookieFor(owner));
    expect((await request(server).get(`/api/events/${draft.id}`)).status).toBe(404);
    expect((await request(server).get(`/api/events/${draft.id}`).set('Cookie', cookieFor(owner))).status).toBe(200);
  });

  it('answers 413 with a clear message for an oversized body', async () => {
    const org = await makeUser('organizer');
    const res = await create(cookieFor(org), validEventBody({ description: 'x'.repeat(200_000) }));
    expect(res.status).toBe(413);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', message: 'That request is too large.' });
  });

  it('says an impossible date is invalid rather than a daylight-saving gap', async () => {
    const org = await makeUser('organizer');
    const res = await create(cookieFor(org), validEventBody({ startLocal: '2030-13-45T25:99' }));
    expect(res.status).toBe(400);
    expect(res.body.error.fields.startLocal).toBe('Enter a valid date and time.');
  });

  it('stores the time zone with its proper capitalisation', async () => {
    const org = await makeUser('organizer');
    const res = await create(cookieFor(org), validEventBody({ timeZone: 'america/new_york' }));
    expect(res.status).toBe(201);
    expect(res.body.event.timeZone).toBe('America/New_York');
  });

  it('keeps Asia/Kolkata as chosen instead of turning it into an alias', async () => {
    const org = await makeUser('organizer');
    const res = await create(cookieFor(org), validEventBody({ timeZone: 'Asia/Kolkata' }));
    expect(res.body.event.timeZone).toBe('Asia/Kolkata');
  });

  it('rejects organizerId in an edit too', async () => {
    const org = await makeUser('organizer');
    const other = await makeUser('organizer');
    const event = await makeEvent(org);
    const res = await request(server).patch(`/api/events/${event.id}`).set('Cookie', cookieFor(org)).send({ organizerId: other.id });
    expect(res.status).toBe(400);
    expect((await Event.findById(event.id))?.organizerId.toString()).toBe(org.id);
  });
});
