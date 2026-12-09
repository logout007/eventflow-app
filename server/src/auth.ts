import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { AppError } from './errors';
import { User } from './models';

export type Role = 'organizer' | 'attendee';
export interface AuthUser {
  id: string;
  role: Role;
  name: string;
  email: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const KEY_LEN = 64;

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(pw, salt, KEY_LEN);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [saltHex, hashHex] = stored.split(':');
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = await scrypt(pw, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

if (!process.env.JWT_SECRET && process.env.NODE_ENV !== 'test') {
  console.warn('JWT_SECRET is not set; using an insecure development secret.');
}
const secret = () => process.env.JWT_SECRET || 'dev-only-secret';
export const TOKEN_COOKIE = 'token';
export const TOKEN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const signToken = (userId: string) => jwt.sign({ sub: userId }, secret(), { algorithm: 'HS256', expiresIn: '7d' });

export const toAuthUser = (u: { _id: unknown; role: string; name: string; email: string }): AuthUser => ({
  id: String(u._id),
  role: u.role as Role,
  name: u.name,
  email: u.email,
});

/** Loads req.user from the token cookie; any bad token or missing user means "logged out". */
export const optionalAuth: RequestHandler = async (req, _res, next) => {
  const token = req.cookies?.[TOKEN_COOKIE];
  if (!token) return next();
  let sub: string | undefined;
  try {
    sub = (jwt.verify(token, secret(), { algorithms: ['HS256'] }) as jwt.JwtPayload).sub;
  } catch {
    return next();
  }
  const user = sub ? await User.findById(sub).catch(() => null) : null;
  if (user) req.user = toAuthUser(user);
  next();
};

export const requireAuth: RequestHandler = (req, _res, next) =>
  next(req.user ? undefined : new AppError(401, 'UNAUTHENTICATED', 'Please log in first.'));

export const requireRole =
  (role: Role): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(new AppError(401, 'UNAUTHENTICATED', 'Please log in first.'));
    if (req.user.role !== role) return next(new AppError(403, 'FORBIDDEN', `Only ${role}s can do that.`));
    next();
  };
