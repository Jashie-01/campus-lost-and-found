// Email notices through Brevo. Without a key, emails are written to logs/emails.log (simulated).
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

export function emailIntegrationStatus() {
  if (!config.brevo.apiKey) return 'simulated (written to logs/emails.log)';
  if (!config.brevo.from) return 'misconfigured (set EMAIL_FROM to a verified Brevo sender)';
  try {
    parseSender(config.brevo.from);
  } catch {
    return 'misconfigured (set EMAIL_FROM to a verified Brevo sender)';
  }
  return 'live';
}

function parseSender(value) {
  const formatted = value.trim().match(/^(.*?)\s*<([^<>]+)>$/);
  const name = formatted?.[1].trim();
  const email = (formatted ? formatted[2] : value).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('EMAIL_FROM must be a valid, verified Brevo sender address.');
  }
  return { ...(name ? { name } : {}), email };
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

export async function sendEmail({ to, subject, text, html }) {
  if (!to || !subject) throw new Error('Email needs a recipient and a subject');

  if (!config.brevo.apiKey) {
    await fs.mkdir(config.logDir, { recursive: true });
    const entry = `[${new Date().toISOString()}] TO: ${to}\nSUBJECT: ${subject}\n${text}\n---\n`;
    await fs.appendFile(path.join(config.logDir, 'emails.log'), entry);
    return { simulated: true };
  }

  if (!config.brevo.from) throw new Error('EMAIL_FROM must be a valid, verified Brevo sender address.');
  const sender = parseSender(config.brevo.from);
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': config.brevo.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sender,
      to: [{ email: to }],
      subject,
      htmlContent: html ?? `<div style="font-family:Arial,sans-serif;white-space:pre-wrap">${escapeHtml(text)}</div>`,
      textContent: text
    }),
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error(`Brevo API returned ${response.status}`);
  return response.json();
}
