// Email notices through the Resend free tier. Without a key, emails are written to logs/emails.log (simulated).
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

export const isEmailEnabled = () => Boolean(config.resend.apiKey);

export async function sendEmail({ to, subject, text }) {
  if (!to || !subject) throw new Error('Email needs a recipient and a subject');

  if (!isEmailEnabled()) {
    await fs.mkdir(config.logDir, { recursive: true });
    const entry = `[${new Date().toISOString()}] TO: ${to}\nSUBJECT: ${subject}\n${text}\n---\n`;
    await fs.appendFile(path.join(config.logDir, 'emails.log'), entry);
    return { simulated: true };
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.resend.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.resend.from, to: [to], subject, text }),
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error(`Email API returned ${response.status}`);
  return response.json();
}
