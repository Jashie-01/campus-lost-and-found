import { describe, test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import {
  clearGoogleCalendarTokenCache,
  deleteGoogleCalendarEvent,
  googleCalendarConfigStatus,
  googleCalendarPageUrl,
  upsertGoogleCalendarEvent
} from '../src/services/googleCalendar.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const CALENDAR_URL = 'https://www.googleapis.com/calendar/v3';
const ENV_NAMES = [
  'GOOGLE_SERVICE_ACCOUNT_EMAIL',
  'GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY',
  'GOOGLE_CALENDAR_ID'
];
const previousEnv = {};
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' });

beforeEach(() => {
  for (const name of ENV_NAMES) previousEnv[name] = process.env[name];
  process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = 'calendar-writer@example.iam.gserviceaccount.com';
  process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY = privateKeyPem;
  process.env.GOOGLE_CALENDAR_ID = 'staff-calendar@example.com';
  clearGoogleCalendarTokenCache();
});

afterEach(() => {
  mock.restoreAll();
  clearGoogleCalendarTokenCache();
  for (const name of ENV_NAMES) {
    if (previousEnv[name] === undefined) delete process.env[name];
    else process.env[name] = previousEnv[name];
  }
});

describe('Google Calendar service account integration', () => {
  test('reports which environment settings are missing without exposing credentials', () => {
    delete process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
    delete process.env.GOOGLE_CALENDAR_ID;
    const status = googleCalendarConfigStatus();
    assert.equal(status.configured, false);
    assert.match(status.message, /GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY/);
    assert.match(status.message, /GOOGLE_CALENDAR_ID/);
    assert.doesNotMatch(status.message, /BEGIN PRIVATE KEY/);
    assert.equal(googleCalendarPageUrl(), null);
  });

  test('builds a direct, timezone-aware Google Calendar URL', () => {
    const url = new URL(googleCalendarPageUrl());
    assert.equal(url.origin, 'https://calendar.google.com');
    assert.equal(url.pathname, '/calendar/embed');
    assert.equal(url.searchParams.get('src'), 'staff-calendar@example.com');
    assert.equal(url.searchParams.get('ctz'), 'Asia/Manila');
    assert.equal(url.searchParams.get('mode'), 'MONTH');
  });

  test('creates an event using a signed service-account token and the expected payload', async () => {
    const event = {
      summary: 'FR-000001 - External review appointment',
      description: [
        'Staff-managed external review.',
        'Item: Blue tumbler',
        'Claimants: Allen Reyes, Mark Villanueva',
        'Examiner/lab: Forensic Services Unit',
        'Examiner/lab reference: LAB-2026-014',
        'Staff appointments: https://campus.example/appointments'
      ].join('\n'),
      location: 'PSU Lost and Found Office, Pangasinan State University - Lingayen Campus',
      start: { dateTime: '2026-12-21T04:29:00', timeZone: 'Asia/Manila' },
      end: { dateTime: '2026-12-21T05:29:00', timeZone: 'Asia/Manila' }
    };
    const fetchMock = mock.method(globalThis, 'fetch', async (url) => {
      if (url === TOKEN_URL) return Response.json({ access_token: 'test-access-token', expires_in: 3600 });
      return Response.json({ id: 'event_123' });
    });

    assert.equal(await upsertGoogleCalendarEvent(null, event), 'event_123');
    assert.equal(fetchMock.mock.callCount(), 2);

    const [tokenUrl, tokenOptions] = fetchMock.mock.calls[0].arguments;
    assert.equal(tokenUrl, TOKEN_URL);
    const assertion = new URLSearchParams(tokenOptions.body).get('assertion');
    const [header, payload, signature] = assertion.split('.');
    assert.deepEqual(JSON.parse(Buffer.from(header, 'base64url').toString()), { alg: 'RS256', typ: 'JWT' });
    assert.equal(JSON.parse(Buffer.from(payload, 'base64url').toString()).scope, 'https://www.googleapis.com/auth/calendar.events');
    const verifier = createVerify('RSA-SHA256').update(`${header}.${payload}`);
    assert.equal(verifier.verify(publicKey, Buffer.from(signature, 'base64url')), true);

    const [calendarUrl, calendarOptions] = fetchMock.mock.calls[1].arguments;
    assert.equal(calendarUrl, `${CALENDAR_URL}/calendars/staff-calendar%40example.com/events?sendUpdates=none`);
    assert.equal(calendarOptions.method, 'POST');
    assert.equal(calendarOptions.headers.Authorization, 'Bearer test-access-token');
    assert.deepEqual(JSON.parse(calendarOptions.body), event);
    assert.equal(Object.hasOwn(JSON.parse(calendarOptions.body), 'attendees'), false);
  });

  test('updates an existing event instead of creating duplicates', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async (url) => {
      if (url === TOKEN_URL) return Response.json({ access_token: 'test-access-token', expires_in: 3600 });
      return Response.json({ id: 'existing_event' });
    });
    const event = { summary: 'Rescheduled appointment' };

    assert.equal(await upsertGoogleCalendarEvent('existing_event', event), 'existing_event');
    assert.match(fetchMock.mock.calls[1].arguments[0], /\/events\/existing_event\?sendUpdates=none$/);
    assert.equal(fetchMock.mock.calls[1].arguments[1].method, 'PATCH');
    assert.equal(fetchMock.mock.callCount(), 2);
  });

  test('removes a calendar event without sending claimant invitations', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async (url) => {
      if (url === TOKEN_URL) return Response.json({ access_token: 'test-access-token', expires_in: 3600 });
      return new Response(null, { status: 204 });
    });

    await deleteGoogleCalendarEvent('event_123');
    assert.equal(fetchMock.mock.calls[1].arguments[1].method, 'DELETE');
    assert.match(fetchMock.mock.calls[1].arguments[0], /\/events\/event_123\?sendUpdates=none$/);
  });

  test('reports Google Calendar API errors for staff-visible sync status', async () => {
    mock.method(globalThis, 'fetch', async (url) => {
      if (url === TOKEN_URL) return Response.json({ access_token: 'test-access-token', expires_in: 3600 });
      return new Response('forbidden', { status: 403 });
    });

    await assert.rejects(upsertGoogleCalendarEvent(null, { summary: 'Test' }), (error) => {
      assert.equal(error.status, 403);
      assert.match(error.message, /Google Calendar API returned 403/);
      return true;
    });
  });
});
