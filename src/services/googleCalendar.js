import { createSign } from 'node:crypto';
import { config } from '../config.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const CALENDAR_API_URL = 'https://www.googleapis.com/calendar/v3';
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const tokenCache = { value: null, expiresAt: 0 };

export function googleCalendarConfigStatus() {
  const settings = config.googleCalendar;
  const missing = [];
  if (!settings.serviceAccountEmail) missing.push('GOOGLE_SERVICE_ACCOUNT_EMAIL');
  if (!settings.privateKey) missing.push('GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY');
  if (!settings.calendarId) missing.push('GOOGLE_CALENDAR_ID');
  return missing.length
    ? { configured: false, status: 'not_configured', message: `Set ${missing.join(', ')} to enable Google Calendar sync.` }
    : { configured: true, status: 'configured', message: 'Google Calendar sync is configured.' };
}

export function googleCalendarPageUrl() {
  const { calendarId, timeZone } = config.googleCalendar;
  if (!calendarId) return null;
  const url = new URL('https://calendar.google.com/calendar/embed');
  url.searchParams.set('src', calendarId);
  url.searchParams.set('ctz', timeZone);
  url.searchParams.set('csspa', '1');
  url.searchParams.set('mode', 'MONTH');
  return url.toString();
}

function base64Url(value) {
  return Buffer.from(value).toString('base64url');
}

function createAssertion() {
  const { serviceAccountEmail, privateKey } = config.googleCalendar;
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(JSON.stringify({
    iss: serviceAccountEmail,
    scope: CALENDAR_SCOPE,
    aud: TOKEN_URL,
    iat: issuedAt,
    exp: issuedAt + 3600
  }));
  const unsigned = `${header}.${payload}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(privateKey).toString('base64url');
  return `${unsigned}.${signature}`;
}

async function getAccessToken() {
  if (tokenCache.value && tokenCache.expiresAt > Date.now() + 30_000) return tokenCache.value;
  const assertion = createAssertion();
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    }),
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error(`Google OAuth returned ${response.status}.`);
  const result = await response.json();
  if (typeof result.access_token !== 'string' || !result.access_token) {
    throw new Error('Google OAuth response did not contain an access token.');
  }
  tokenCache.value = result.access_token;
  tokenCache.expiresAt = Date.now() + Math.max(0, Number(result.expires_in || 3600) - 60) * 1000;
  return tokenCache.value;
}

async function calendarRequest(method, eventId, event) {
  const { calendarId } = config.googleCalendar;
  const eventPath = eventId ? `/events/${encodeURIComponent(eventId)}` : '/events';
  const url = `${CALENDAR_API_URL}/calendars/${encodeURIComponent(calendarId)}${eventPath}?sendUpdates=none`;
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${await getAccessToken()}`,
      ...(event ? { 'Content-Type': 'application/json' } : {})
    },
    ...(event ? { body: JSON.stringify(event) } : {}),
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok && response.status !== 204) {
    const error = new Error(`Google Calendar API returned ${response.status}.`);
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

export async function upsertGoogleCalendarEvent(eventId, event) {
  if (eventId) {
    try {
      const updated = await calendarRequest('PATCH', eventId, event);
      if (typeof updated?.id === 'string') return updated.id;
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  const created = await calendarRequest('POST', null, event);
  if (typeof created?.id !== 'string' || !created.id) {
    throw new Error('Google Calendar did not return an event ID.');
  }
  return created.id;
}

export async function deleteGoogleCalendarEvent(eventId) {
  try {
    await calendarRequest('DELETE', eventId);
  } catch (error) {
    if (error.status !== 404) throw error;
  }
}

export function clearGoogleCalendarTokenCache() {
  tokenCache.value = null;
  tokenCache.expiresAt = 0;
}
