import mongoose from 'mongoose';
import { AppError, notFound } from '../errors';
import { Event, Registration, type RegistrationDoc } from '../models';
import { toEventDTO } from './events';

const alreadyRegistered = () => new AppError(409, 'ALREADY_REGISTERED', "You're already registered for this event.");
const eventStarted = () => new AppError(409, 'EVENT_STARTED', 'This event has already started.');

const toRegistrationDTO = (r: RegistrationDoc) => ({
  id: String(r._id),
  eventId: String(r.eventId),
  status: r.status,
  registeredAt: r.registeredAt.toISOString(),
});

/** Explains why the conditional place-taking update matched nothing. */
async function whyNotRegistrable(eventId: string): Promise<AppError> {
  const event = await Event.findById(eventId);
  if (!event || event.status === 'draft') return notFound('Event');
  if (event.status === 'canceled') return new AppError(409, 'EVENT_NOT_AVAILABLE', 'This event has been canceled.');
  if (event.startAt.getTime() <= Date.now()) return eventStarted();
  return new AppError(409, 'EVENT_FULL', 'Sorry, this event is full.');
}

/**
 * Takes a place only if the event is published, not started and below capacity, in one atomic update,
 * inside a transaction with the registration insert. Concurrent attempts on the same event hit a write
 * conflict; connection.transaction() retries them, and the retry sees the new count.
 */
export async function register(attendeeId: string, eventId: string) {
  try {
    return await mongoose.connection.transaction(async () => {
      if (await Registration.exists({ eventId, attendeeId, status: 'active' })) throw alreadyRegistered();
      const now = new Date();
      const taken = await Event.findOneAndUpdate(
        { _id: eventId, status: 'published', startAt: { $gt: now }, $expr: { $lt: ['$activeRegistrationCount', '$capacity'] } },
        { $inc: { activeRegistrationCount: 1 } },
      );
      if (!taken) throw await whyNotRegistrable(eventId);
      const [registration] = await Registration.create([{ eventId, attendeeId, status: 'active', registeredAt: now }]);
      return toRegistrationDTO(registration);
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw alreadyRegistered();
    throw err;
  }
}

export async function cancelRegistration(attendeeId: string, registrationId: string) {
  return mongoose.connection.transaction(async () => {
    const registration = await Registration.findOne({ _id: registrationId, attendeeId });
    if (!registration) throw notFound('Registration');
    if (registration.status === 'canceled') return toRegistrationDTO(registration);
    const event = await Event.findById(registration.eventId);
    if (event?.status === 'canceled') throw new AppError(409, 'EVENT_NOT_AVAILABLE', 'This event has been canceled.');
    if (event && event.startAt.getTime() <= Date.now()) throw eventStarted();

    registration.status = 'canceled';
    registration.canceledAt = new Date();
    await registration.save();
    await Event.updateOne({ _id: registration.eventId, activeRegistrationCount: { $gt: 0 } }, { $inc: { activeRegistrationCount: -1 } });
    return toRegistrationDTO(registration);
  });
}

export async function listMyRegistrations(attendeeId: string) {
  const registrations = await Registration.find({ attendeeId, status: 'active' });
  const events = await Event.find({ _id: { $in: registrations.map((r) => r.eventId) }, startAt: { $gt: new Date() } }).sort({ startAt: 1 });
  const byEvent = new Map(registrations.map((r) => [String(r.eventId), r]));
  return events.map((e) => ({ ...toRegistrationDTO(byEvent.get(String(e._id))!), event: toEventDTO(e) }));
}

export async function listAttendees(organizerId: string, eventId: string) {
  const event = await Event.findOne({ _id: eventId, organizerId }, 'timeZone title');
  if (!event) throw notFound('Event');
  const registrations = await Registration.find({ eventId, status: 'active' })
    .sort({ registeredAt: 1 })
    .populate<{ attendeeId: { name: string; email: string } | null }>('attendeeId', 'name email');
  const attendees = registrations
    .filter((r): r is typeof r & { attendeeId: { name: string; email: string } } => Boolean(r.attendeeId))
    .map((r) => ({ name: r.attendeeId.name, email: r.attendeeId.email, registeredAt: r.registeredAt.toISOString() }));
  return { attendees, timeZone: event.timeZone, eventTitle: event.title };
}
