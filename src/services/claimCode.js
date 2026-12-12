// Claim codes are random and unguessable, made with the built-in crypto module.
import crypto from 'node:crypto';

export function generateClaimCode() {
  return `LF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export const isClaimCodeFormat = (code) => typeof code === 'string' && /^LF-[0-9A-F]{8}$/.test(code.trim().toUpperCase());
