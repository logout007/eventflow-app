import { DateTime, IANAZone } from 'luxon';
import { z } from 'zod';
import type { AuthUser } from '../auth';
import { AppError, notFound, validationError } from '../errors';
import { Event, Registration, type EventDoc } from '../models';

const LOCAL_FORMAT = "yyyy-MM-dd'T'HH:mm";

/** Wall-clock time in an IANA zone → UTC instant. Rejects unknown zones and times skipped by DST. */
function toUtc(startLocal: string, timeZone: string): Date {
  if (!IANAZone.isValidZone(timeZone)) throw validationError({ timeZone: 'Unknown time zone.' });
  const dt = DateTime.fromISO(startLocal, { zone: timeZone });
  if (!dt.isValid) throw validationError({ startLocal: 'Enter a valid date and time.' });
  if (dt.toFormat(LOCAL_FORMAT) !== startLocal) {
    throw validationError({ startLocal: "This time doesn't exist in that time zone." });
  }
  return dt.toJSDate();
}

const toLocal = (d: Date, timeZone: string) => DateTime.fromJSDate(d, { zone: timeZone }).toFormat(LOCAL_FORMAT);

const text = (label: string, max: number) =>
  z.string({ error: `${label} is required.` }).trim().min(1, `${label} is required.`).max(max, `${label} is too long.`);

const fields = {
  title: text('Title', 200),
  description: text('Description', 5000),
  venue: text('Venue', 300),
  startLocal: z.string({ error: 'Start time is required.' }).regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Use the format YYYY-MM-DDTHH:mm.'),
  timeZone: z.string({ error: 'Time zone is required.' }).min(1, 'Time zone is required.'),
  capacity: z.number({ error: 'Capacity must be a number.' }).int('Capacity must be a whole number.').min(1, 'Capacity must be at least 1.').max(100_000, 'Capacity is too large.'),
};

const eventCreateSchema = z.strictObject({ ...fields, status: z.enum(['draft', 'published']) });

const eventPatchSchema = z
  .strictObject({
    title: fields.title.optional(),
    description: fields.description.optional(),
    venue: fields.venue.optional(),
    startLocal: fields.startLocal.optional(),
    timeZone: fields.timeZone.optional(),
    capacity: fields.capacity.optional(),
    status: z.literal('published', { error: 'An edit can only publish a draft.' }).optional(),
  })
  .refine((b) => (b.startLocal === undefined) === (b.timeZone === undefined), {
    message: 'Send the start time and time zone together.',
    path: ['startLocal'],
  });

export function toEventDTO(e: EventDoc) {
  return {
    id: String(e._id),
    organizerId: String(e.organizerId),
    title: e.title,
    description: e.description,
    startAt: e.startAt.toISOString(),
    startLocal: toLocal(e.startAt, e.timeZone),
    timeZone: e.timeZone,
    venue: e.venue,
    capacity: e.capacity,
    status: e.status,
    activeRegistrationCount: e.activeRegistrationCount,
    placesRemaining: Math.max(0, e.capacity - e.activeRegistrationCount),
  };
}

/** Validates a future start; returns the UTC instant and the zone with its proper capitalisation. */
function schedule(startLocal: string, timeZone: string) {
  const startAt = toUtc(startLocal, timeZone);
  if (startAt.getTime() <= Date.now()) throw validationError({ startLocal: 'Start time must be in the future.' });
  // Fix letter case only (america/new_york → America/New_York); Intl may also swap names for aliases
  // (Asia/Kolkata → Asia/Calcutta), so anything beyond a case change keeps the name as chosen.
  const resolved = new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone;
  return { startAt, timeZone: resolved.toLowerCase() === timeZone.toLowerCase() ? resolved : timeZone };
}

export async function createEvent(organizerId: string, input: unknown) {
  const { startLocal, timeZone, ...rest } = eventCreateSchema.parse(input);
  const event = await Event.create({ ...rest, ...schedule(startLocal, timeZone), organizerId });
  return toEventDTO(event);
}

const notStarted = () => ({ startAt: { $gt: new Date() } });

/** Explains why a guarded update on the organizer's event matched nothing. */
async function whyNotEditable(organizerId: string, id: string): Promise<AppError> {
  const event = await Event.findOne({ _id: id, organizerId });
  if (!event) return notFound('Event');
  if (event.status === 'canceled') return new AppError(409, 'EVENT_NOT_AVAILABLE', 'This event has been canceled.');
  if (event.status === 'draft' && event.startAt.getTime() <= Date.now()) {
    return new AppError(409, 'EVENT_STARTED', 'Set a future start time before publishing this draft.', {
      startLocal: 'Start time must be in the future.',
    });
  }
  if (event.startAt.getTime() <= Date.now()) return new AppError(409, 'EVENT_STARTED', 'This event has already started.');
  return new AppError(
    409,
    'CAPACITY_BELOW_REGISTRATIONS',
    `Capacity can't be lower than the ${event.activeRegistrationCount} people already registered.`,
    { capacity: `At least ${event.activeRegistrationCount} people are registered.` },
  );
}

export async function updateEvent(organizerId: string, id: string, input: unknown) {
  const { startLocal, timeZone, ...set } = eventPatchSchema.parse(input);
  const update: Record<string, unknown> = { ...set };
  if (startLocal && timeZone) Object.assign(update, schedule(startLocal, timeZone));

  // A draft nobody can see may be edited after its date passes, but only published with a new future start.
  const publishingAsIs = set.status === 'published' && !startLocal;
  const filter: Record<string, unknown> = { _id: id, organizerId, status: { $ne: 'canceled' }, $or: publishingAsIs ? [notStarted()] : [notStarted(), { status: 'draft' }] };
  if (set.capacity !== undefined) filter.activeRegistrationCount = { $lte: set.capacity };

  // One conditional update on one document: atomic against concurrent registrations.
  const event = await Event.findOneAndUpdate(filter, { $set: update }, { new: true });
  if (!event) throw await whyNotEditable(organizerId, id);
  return toEventDTO(event);
}

export async function cancelEvent(organizerId: string, id: string) {
  const event = await Event.findOneAndUpdate(
    { _id: id, organizerId, status: { $ne: 'canceled' }, $or: [notStarted(), { status: 'draft' }] },
    { $set: { status: 'canceled' } },
    { new: true },
  );
  if (event) return toEventDTO(event);
  const existing = await Event.findOne({ _id: id, organizerId });
  if (!existing) throw notFound('Event');
  if (existing.status === 'canceled') return toEventDTO(existing);
  throw new AppError(409, 'EVENT_STARTED', 'This event has already started.');
}

export async function listPublishedUpcoming() {
  const events = await Event.find({ status: 'published', startAt: { $gt: new Date() } }).sort({ startAt: 1 }).limit(50);
  return events.map(toEventDTO);
}

export async function listOrganizerEvents(organizerId: string) {
  const events = await Event.find({ organizerId }).sort({ startAt: -1 });
  return events.map(toEventDTO);
}

export async function getEvent(id: string, viewer?: AuthUser) {
  const event = await Event.findById(id);
  // Drafts, and canceled events nobody registered for (e.g. a canceled draft), stay private to their owner.
  const isPrivate = event?.status === 'draft' || (event?.status === 'canceled' && event.activeRegistrationCount === 0);
  if (!event || (isPrivate && String(event.organizerId) !== viewer?.id)) throw notFound('Event');
  const mine =
    viewer?.role === 'attendee' ? await Registration.findOne({ eventId: event._id, attendeeId: viewer.id, status: 'active' }) : null;
  return { ...toEventDTO(event), myRegistration: mine ? { id: String(mine._id), status: mine.status } : null };
}
