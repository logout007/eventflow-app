import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['organizer', 'attendee'], required: true },
  },
  { timestamps: true },
);

export const User = mongoose.model('User', userSchema);

const eventSchema = new Schema(
  {
    organizerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    startAt: { type: Date, required: true },
    timeZone: { type: String, required: true },
    venue: { type: String, required: true },
    capacity: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ['draft', 'published', 'canceled'], required: true },
    activeRegistrationCount: { type: Number, required: true, default: 0, min: 0 },
  },
  { timestamps: true },
);
eventSchema.index({ status: 1, startAt: 1 });
eventSchema.index({ organizerId: 1, startAt: 1 });

export type EventDoc = InferSchemaType<typeof eventSchema> & { _id: mongoose.Types.ObjectId };
export const Event = mongoose.model('Event', eventSchema);

const registrationSchema = new Schema({
  eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
  attendeeId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  status: { type: String, enum: ['active', 'canceled'], required: true },
  registeredAt: { type: Date, required: true, default: () => new Date() },
  canceledAt: { type: Date },
});
// The database itself refuses a second *active* registration for the same attendee and event.
registrationSchema.index({ eventId: 1, attendeeId: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });
registrationSchema.index({ attendeeId: 1, status: 1 });

export type RegistrationDoc = InferSchemaType<typeof registrationSchema> & { _id: mongoose.Types.ObjectId };
export const Registration = mongoose.model('Registration', registrationSchema);
