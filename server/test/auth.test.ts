import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { User } from '../src/models';
import { cookieFor, makeUser, PASSWORD, server } from './helpers';

describe('auth', () => {
  it('logs in, sets the token cookie and never returns the hash', async () => {
    await makeUser('attendee', { email: 'attendee1@example.com', name: 'Ada' });
    const res = await request(server).post('/api/auth/login').send({ email: 'attendee1@example.com', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'attendee1@example.com', name: 'Ada', role: 'attendee' });
    expect(res.headers['set-cookie']?.[0]).toMatch(/^token=.+HttpOnly/i);
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
  });

  it('accepts the email in a different case', async () => {
    await makeUser('attendee', { email: 'attendee1@example.com' });
    const res = await request(server).post('/api/auth/login').send({ email: 'Attendee1@Example.com', password: PASSWORD });
    expect(res.status).toBe(200);
  });

  it('rejects a wrong password with 401', async () => {
    await makeUser('attendee', { email: 'attendee1@example.com' });
    const res = await request(server).post('/api/auth/login').send({ email: 'attendee1@example.com', password: 'nope' });
    expect(res.status).toBe(401);
    expect(res.body.error).toEqual({ code: 'UNAUTHENTICATED', message: 'Email or password is incorrect.' });
  });

  it('returns the signed-in user from /me without the hash', async () => {
    const user = await makeUser('organizer');
    const res = await request(server).get('/api/auth/me').set('Cookie', cookieFor(user));
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: user.id, role: 'organizer' });
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
  });

  it('treats a garbled token as logged out', async () => {
    const res = await request(server).get('/api/auth/me').set('Cookie', 'token=garbage');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('treats a valid token for a deleted user as logged out', async () => {
    const user = await makeUser('attendee');
    const cookie = cookieFor(user);
    await User.deleteOne({ _id: user._id });
    const res = await request(server).get('/api/auth/me').set('Cookie', cookie);
    expect(res.status).toBe(401);
  });

  it('logs out by clearing the cookie', async () => {
    const user = await makeUser('attendee');
    const out = await request(server).post('/api/auth/logout').set('Cookie', cookieFor(user));
    expect(out.status).toBe(204);
    expect(out.headers['set-cookie']?.[0]).toMatch(/^token=;/);
  });
});
