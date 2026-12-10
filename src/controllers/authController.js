import bcrypt from 'bcryptjs';
import { validateRegister, validateLogin } from '../services/validation.js';
import { createUser, findUserByEmail } from '../models/userModel.js';
import { COOKIE_NAME, cookieOptions, signToken } from '../middleware/auth.js';
import { conflict, unauthorized } from '../utils/httpError.js';

const publicUser = ({ password_hash, ...user }) => user; // drop the hash before sending

export async function register(req, res) {
  const input = validateRegister(req.body);
  if (await findUserByEmail(input.email)) throw conflict('An account with this email already exists.');
  const passwordHash = await bcrypt.hash(input.password, 10);
  const user = await createUser({ ...input, passwordHash });
  const token = signToken(user);
  res.cookie(COOKIE_NAME, token, cookieOptions());
  res.status(201).json({ user, token });
}

export async function login(req, res) {
  const { email, password } = validateLogin(req.body);
  const user = await findUserByEmail(email);
  const ok = user ? await bcrypt.compare(password, user.password_hash) : false;
  if (!ok) throw unauthorized('Wrong email or password.');
  const token = signToken(user);
  res.cookie(COOKIE_NAME, token, cookieOptions());
  res.json({ user: publicUser(user), token });
}

export function logout(req, res) {
  res.clearCookie(COOKIE_NAME, { ...cookieOptions(), maxAge: undefined });
  res.status(204).end();
}

export const me = (req, res) => res.json({ user: req.user });
