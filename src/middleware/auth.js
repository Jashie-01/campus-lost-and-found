// Authentication (JWT in an httpOnly cookie, or a Bearer token for Postman) and role checks.
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { findUserById } from '../models/userModel.js';
import { unauthorized, forbidden } from '../utils/httpError.js';

export const COOKIE_NAME = 'lf_token';

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: '7d' });
}

export const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: config.isProduction,
  maxAge: 7 * 24 * 60 * 60 * 1000
});

function readToken(req) {
  const header = req.get('authorization') || '';
  if (header.startsWith('Bearer ')) return header.slice(7);
  return req.cookies?.[COOKIE_NAME];
}

export function requirePageAuth(...roles) {
  return async (req, res, next) => {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) {
      return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
    }

    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret);
    } catch {
      return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
    }

    const user = await findUserById(payload.sub);
    if (!user) {
      return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
    }

    if (roles.length > 0 && !roles.includes(user.role)) {
      return res.redirect(user.role === 'staff' ? '/staff-claims' : '/');
    }

    return next();
  };
}

export async function requireAuth(req, res, next) {
  const token = readToken(req);
  if (!token) throw unauthorized();
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    throw unauthorized('Your session has expired. Please log in again.');
  }
  const user = await findUserById(payload.sub);
  if (!user) throw unauthorized('Account not found. Please log in again.');
  req.user = user;
  next();
}

// Usage: router.patch('/:id', requireAuth, requireRole('staff'), handler)
export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) throw unauthorized();
  if (!roles.includes(req.user.role)) throw forbidden();
  next();
};

export const isStaff = (user) => user?.role === 'staff';
