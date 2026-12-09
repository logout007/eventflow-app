import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { afterAll, expect } from 'vitest';
import { createApp } from '../src/app';
import { hashPassword, signToken, type Role } from '../src/auth';
import { Event, Registration, User } from '../src/models';

/** One listening server per test file; use as request(server). */
export const server: Server = createApp().listen(0);
afterAll(() => new Promise<void>((done) => server.close(() => done())));

export const PASSWORD = 'password123';

export async function makeUser(role: Role, overrides: Partial<{ name: string; email: string }> = {}) {
  const id = randomUUID().slice(0, 8);
  return User.create({
    name: overrides.name ?? `${role} ${id}`,
    email: overrides.email ?? `${role}-${id}@example.com`,
    passwordHash: await hashPassword(PASSWORD),
    role,
  });
}

export const cookieFor = (user: { _id: unknown }) => `token=${signToken(String(user._id))}`;

const DAY = 24 * 60 * 60 * 1000;

/** Inserts an event directly (skips API validation), e.g. for past events. */
export function makeEvent(organizer: { _id: unknown }, overrides: Record<string, unknown> = {}) {
  return Event.create({
    organizerId: organizer._id,
    title: 'Test event',
    description: 'A test event',
    venue: 'Main hall',
    startAt: new Date(Date.now() + 7 * DAY),
    timeZone: 'UTC',
    capacity: 10,
    status: 'published',
    activeRegistrationCount: 0,
    ...overrides,
  });
}

export const pastDate = () => new Date(Date.now() - DAY);

export const validEventBody = (overrides: Record<string, unknown> = {}) => ({
  title: 'Launch party',
  description: 'Drinks and demos',
  startLocal: '2030-12-20T19:00',
  timeZone: 'America/New_York',
  venue: 'Hall A',
  capacity: 10,
  status: 'published',
  ...overrides,
});

/** The event's counter must equal its real number of active registrations. */
export async function assertCounterInvariant(eventId: unknown) {
  const event = await Event.findById(eventId);
  const active = await Registration.countDocuments({ eventId, status: 'active' });
  expect(event?.activeRegistrationCount).toBe(active);
  expect(active).toBeLessThanOrEqual(event!.capacity);
}
