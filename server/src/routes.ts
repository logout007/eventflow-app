import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth, requireAuth, requireRole, signToken, toAuthUser, TOKEN_COOKIE, TOKEN_MAX_AGE_MS, verifyPassword } from './auth';
import { AppError } from './errors';
import { User } from './models';
import { cancelRegistration, listAttendees, listMyRegistrations, register } from './services/registrations';
import { cancelEvent, createEvent, getEvent, listOrganizerEvents, listPublishedUpcoming, updateEvent } from './services/events';

export const api = Router();
api.use(optionalAuth);

// --- auth ---
const loginSchema = z.object({ email: z.string().trim().min(1), password: z.string().min(1) });

api.post('/auth/login', async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Email or password is incorrect.');
  }
  res.cookie(TOKEN_COOKIE, signToken(String(user._id)), { httpOnly: true, sameSite: 'lax', maxAge: TOKEN_MAX_AGE_MS });
  res.json({ user: toAuthUser(user) });
});

api.post('/auth/logout', (_req, res) => {
  res.clearCookie(TOKEN_COOKIE).status(204).end();
});

api.get('/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// --- events ---

const organizer = requireRole('organizer');

api.get('/events', async (_req, res) => {
  res.json({ events: await listPublishedUpcoming() });
});

api.get('/events/:id', async (req, res) => {
  res.json({ event: await getEvent(String(req.params.id), req.user) });
});

api.post('/events', organizer, async (req, res) => {
  res.status(201).json({ event: await createEvent(req.user!.id, req.body) });
});

api.patch('/events/:id', organizer, async (req, res) => {
  res.json({ event: await updateEvent(req.user!.id, String(req.params.id), req.body) });
});

api.post('/events/:id/cancel', organizer, async (req, res) => {
  res.json({ event: await cancelEvent(req.user!.id, String(req.params.id)) });
});

api.get('/organizer/events', organizer, async (req, res) => {
  res.json({ events: await listOrganizerEvents(req.user!.id) });
});

// --- registrations ---
const attendee = requireRole('attendee');

api.post('/events/:id/registrations', attendee, async (req, res) => {
  res.status(201).json({ registration: await register(req.user!.id, String(req.params.id)) });
});

api.delete('/registrations/:id', attendee, async (req, res) => {
  res.json({ registration: await cancelRegistration(req.user!.id, String(req.params.id)) });
});

api.get('/me/registrations', attendee, async (req, res) => {
  res.json({ registrations: await listMyRegistrations(req.user!.id) });
});

api.get('/organizer/events/:id/attendees', organizer, async (req, res) => {
  res.json({ attendees: await listAttendees(req.user!.id, String(req.params.id)) });
});
