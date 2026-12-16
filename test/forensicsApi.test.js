import { describe, test, before, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { initDb, closeDb, query, queryOne } from '../src/db/index.js';
import { seedDatabase, SAMPLE_PASSWORD } from '../src/db/seed.js';
import { createApp } from '../src/app.js';
import { clearGoogleCalendarTokenCache } from '../src/services/googleCalendar.js';

let server;
let base;
const tokens = {};
const claims = {};
let itemId;
let googleCalendarEnv;

afterEach(() => {
  if (!googleCalendarEnv) return;
  mock.restoreAll();
  clearGoogleCalendarTokenCache();
  for (const [name, value] of Object.entries(googleCalendarEnv.previous)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  googleCalendarEnv = null;
});

function enableGoogleCalendarMock() {
  const envNames = ['GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY', 'GOOGLE_CALENDAR_ID'];
  const previous = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = 'calendar-writer@example.iam.gserviceaccount.com';
  process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' });
  process.env.GOOGLE_CALENDAR_ID = 'staff-calendar@example.com';
  clearGoogleCalendarTokenCache();
  const nativeFetch = globalThis.fetch;
  const requests = [];
  mock.method(globalThis, 'fetch', async (input, options = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url === 'https://oauth2.googleapis.com/token') {
      return Response.json({ access_token: 'test-calendar-token', expires_in: 3600 });
    }
    if (url.startsWith('https://www.googleapis.com/calendar/v3/')) {
      requests.push({ url, method: options.method, body: options.body });
      if (options.method === 'DELETE') return new Response(null, { status: 204 });
      return Response.json({ id: 'calendar-event-1' });
    }
    return nativeFetch(input, options);
  });
  googleCalendarEnv = { previous };
  return requests;
}

async function call(method, path, { as, body } = {}) {
  const headers = {};
  if (as) headers.Authorization = `Bearer ${tokens[as]}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

before(async () => {
  await initDb({ file: ':memory:' });
  await seedDatabase();
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;

  for (const user of ['staff', 'allen', 'mark', 'student']) {
    const { body } = await call('POST', '/api/auth/login', {
      body: { email: `${user}@example.com`, password: SAMPLE_PASSWORD }
    });
    tokens[user] = body.token;
  }

  const { body } = await call('GET', '/api/claims?status=pending', { as: 'staff' });
  for (const user of ['allen', 'mark']) {
    const claim = body.claims.find((entry) => entry.claimant_email === `${user}@example.com` && entry.item_title === 'Blue tumbler - ownership review case');
    claims[user] = claim.id;
    itemId = claim.item_id;
  }
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await closeDb();
});

describe('external forensic referral API', () => {
  test('exposes the tied claim review only to staff and has no simulation state', async () => {
    const staffView = await call('GET', `/api/items/${itemId}/forensics`, { as: 'staff' });
    assert.equal(staffView.status, 200);
    assert.equal(staffView.body.tie.tied, true);
    assert.equal(staffView.body.tie.score, 100);
    assert.deepEqual(staffView.body.claims.map((claim) => claim.match_score), [100, 100]);
    assert.deepEqual(staffView.body.referrals, []);
    assert.deepEqual((await call('GET', '/api/forensics/referrals', { as: 'staff' })).body.referrals, []);
    assert.equal((await call('GET', '/api/forensics/referrals', { as: 'student' })).status, 403);
    assert.equal((await call('GET', '/api/forensics/referrals')).status, 401);
    assert.equal((await call('POST', '/api/forensics/calendar-sync', { as: 'student' })).status, 403);
    assert.equal((await call('POST', '/api/forensics/calendar-sync')).status, 401);
    const calendarStatus = await call('GET', '/api/forensics/calendar-status', { as: 'staff' });
    assert.equal(calendarStatus.status, 200);
    assert.equal(calendarStatus.body.calendar.status, 'not_configured');
    assert.equal((await call('GET', `/api/items/${itemId}/forensics`, { as: 'student' })).status, 403);
    assert.equal((await call('GET', `/api/items/${itemId}/forensics`)).status, 401);
    assert.equal((await call('GET', '/api/items/999999/forensics', { as: 'staff' })).status, 404);
    assert.equal((await call('POST', `/api/claims/${claims.allen}/simulated-scan`, { as: 'allen', body: {} })).status, 404);
  });

  test('creates referrals for non-tied claims and includes all pending claimants without biometric uploads', async () => {
    assert.equal((await call('POST', `/api/items/${itemId}/forensics/referrals`, { as: 'staff', body: {} })).status, 400);
    assert.equal((await call('POST', `/api/items/${itemId}/forensics/referrals`, { as: 'student', body: { reason: 'Need outside review' } })).status, 403);
    const singlePendingItem = await queryOne("SELECT item_id FROM claims WHERE status = 'pending' GROUP BY item_id HAVING COUNT(*) = 1 LIMIT 1");
    assert.equal((await call('POST', `/api/items/${singlePendingItem.item_id}/forensics/referrals`, {
      as: 'staff',
      body: { reason: 'Only one claim is pending.' }
    })).status, 409);

    await query('UPDATE claims SET match_score = $1 WHERE id = $2', [89, claims.mark]);
    const manualReferral = await call('POST', `/api/items/${itemId}/forensics/referrals`, {
      as: 'staff',
      body: { reason: 'Staff found other evidence inconclusive.' }
    });
    assert.equal(manualReferral.status, 201);
    assert.deepEqual(manualReferral.body.referral.claim_ids.sort(), [claims.allen, claims.mark].sort());
    const manualOverview = await call('GET', `/api/items/${itemId}/forensics`, { as: 'staff' });
    assert.equal(manualOverview.body.tie.tied, false);
    assert.equal(manualOverview.body.referrals[0].current_claims_pending, true);
    const manualAppointment = await call('PATCH', `/api/items/${itemId}/forensics/referrals/${manualReferral.body.referral.id}`, {
      as: 'staff',
      body: { appointmentAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 16) }
    });
    assert.equal(manualAppointment.status, 200);
    assert.equal(manualAppointment.body.referral.status, 'appointment_scheduled');
    const cancelledManualReferral = await call('PATCH', `/api/items/${itemId}/forensics/referrals/${manualReferral.body.referral.id}`, {
      as: 'staff',
      body: { cancel: true, cancelReason: 'Test discretionary review complete.' }
    });
    assert.equal(cancelledManualReferral.status, 200);
    await query('UPDATE claims SET match_score = $1 WHERE id = $2', [100, claims.mark]);

    const created = await call('POST', `/api/items/${itemId}/forensics/referrals`, {
      as: 'staff',
      body: { reason: 'Staff review found the claim answers inconclusive.', externalCaseId: 'LAB-1042', fingerprintImage: 'not accepted' }
    });
    assert.equal(created.status, 400);

    const response = await call('POST', `/api/items/${itemId}/forensics/referrals`, {
      as: 'staff',
      body: { reason: 'Staff review found the claim answers inconclusive.', externalCaseId: 'LAB-1042' }
    });
    assert.equal(response.status, 201);
    assert.equal(response.body.referral.status, 'referred');
    assert.deepEqual(response.body.referral.claim_ids.sort(), [claims.allen, claims.mark].sort());
    assert.equal(response.body.referral.external_case_id, 'LAB-1042');
    const referralList = await call('GET', '/api/forensics/referrals', { as: 'staff' });
    assert.equal(referralList.status, 200);
    const itemReferrals = referralList.body.referrals.filter((entry) => entry.item_id === itemId);
    const activeItemReferrals = itemReferrals.filter((entry) => entry.id === response.body.referral.id);
    assert.equal(itemReferrals.length, 2);
    assert.equal(activeItemReferrals.length, 1);
    assert.equal(activeItemReferrals[0].item_title, 'Blue tumbler - ownership review case');
    assert.deepEqual(
      activeItemReferrals[0].claimants.map((claimant) => claimant.claimant_name).sort(),
      ['Allen Reyes', 'Mark Villanueva']
    );
    assert.equal(Object.hasOwn(activeItemReferrals[0].claimants[0], 'claimant_email'), false);
    assert.equal((await call('PATCH', `/api/items/${itemId}/forensics/referrals/${response.body.referral.id}`, {
      as: 'student',
      body: { externalCaseId: 'LAB-1' }
    })).status, 403);
    assert.equal((await call('PATCH', `/api/items/${itemId}/forensics/referrals/${response.body.referral.id}`, {
      as: 'staff',
      body: { finding: 'owner_confirmed', reportReference: 'R-1' }
    })).status, 400);
    assert.equal((await call('PATCH', `/api/items/999999/forensics/referrals/${response.body.referral.id}`, {
      as: 'staff',
      body: { cancel: true, cancelReason: 'Wrong item' }
    })).status, 404);
    assert.equal((await call('POST', `/api/items/${itemId}/forensics/referrals`, {
      as: 'staff',
      body: { reason: 'Duplicate referral should be rejected.' }
    })).status, 409);

    const referralColumns = await queryOne("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'forensic_referrals'");
    assert.equal(referralColumns.name, 'forensic_referrals');
    const oldResultsTable = await queryOne("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'forensic_results'");
    assert.equal(oldResultsTable, undefined);
  });

  test('tracks appointment, item handoff, examiner finding, and staff decision separately', async () => {
    const appointmentAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
    const overview = await call('GET', `/api/items/${itemId}/forensics`, { as: 'staff' });
    const referral = overview.body.referrals[0];
    assert.equal((await call('PATCH', `/api/items/${itemId}/forensics/referrals/${referral.id}`, {
      as: 'staff',
      body: { itemHandoff: true, handoffRecipient: 'Forensic Services Unit' }
    })).status, 409);

    const appointment = await call('PATCH', `/api/items/${itemId}/forensics/referrals/${referral.id}`, {
      as: 'staff',
      body: { appointmentAt }
    });
    assert.equal(appointment.status, 200);
    assert.equal(appointment.body.referral.status, 'appointment_scheduled');
    assert.equal(appointment.body.calendarSync.status, 'not_configured');
    const manualSync = await call('POST', `/api/forensics/referrals/${referral.id}/calendar-sync`, { as: 'staff', body: {} });
    assert.equal(manualSync.status, 200);
    assert.equal(manualSync.body.calendarSync.status, 'not_configured');
    const calendarRequests = enableGoogleCalendarMock();
    const calendarStatus = await call('GET', '/api/forensics/calendar-status', { as: 'staff' });
    assert.match(calendarStatus.body.calendar.calendarUrl, /calendar\.google\.com\/calendar\/embed/);
    assert.match(calendarStatus.body.calendar.calendarUrl, /src=staff-calendar%40example\.com/);
    const synced = await call('POST', `/api/forensics/referrals/${referral.id}/calendar-sync`, { as: 'staff', body: {} });
    assert.equal(synced.status, 200);
    assert.equal(synced.body.calendarSync.status, 'synced');
    assert.equal(synced.body.referral.google_calendar_event_id, 'calendar-event-1');
    const referenceUpdated = await call('PATCH', `/api/items/${itemId}/forensics/referrals/${referral.id}`, {
      as: 'staff',
      body: { externalCaseId: 'LAB-1043' }
    });
    assert.equal(referenceUpdated.status, 200);
    assert.equal(referenceUpdated.body.calendarSync.status, 'synced');
    const rescheduledAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString().slice(0, 16);
    const rescheduled = await call('PATCH', `/api/items/${itemId}/forensics/referrals/${referral.id}`, {
      as: 'staff',
      body: { appointmentAt: rescheduledAt }
    });
    assert.equal(rescheduled.status, 200);
    assert.equal(rescheduled.body.calendarSync.status, 'synced');
    const bulkSync = await call('POST', '/api/forensics/calendar-sync', { as: 'staff' });
    assert.equal(bulkSync.status, 200);
    assert.deepEqual(bulkSync.body.calendarSync, { total: 1, synced: 1, removed: 0, failed: 0 });

    const handoff = await call('PATCH', `/api/items/${itemId}/forensics/referrals/${referral.id}`, {
      as: 'staff',
      body: { itemHandoff: true, handoffRecipient: 'Forensic Services Unit' }
    });
    assert.equal(handoff.status, 200);
    assert.equal(handoff.body.referral.status, 'item_handed_off');
    assert.ok(handoff.body.referral.item_handoff_at);
    assert.equal(handoff.body.referral.handoff_recipient, 'Forensic Services Unit');
    assert.equal((await call('PATCH', `/api/claims/${claims.allen}/decision`, {
      as: 'staff',
      body: { decision: 'approve', notes: 'Do not decide before a finding is recorded.' }
    })).status, 409);
    assert.equal((await call('PATCH', `/api/items/${itemId}/forensics/referrals/${referral.id}`, {
      as: 'staff',
      body: { itemHandoff: true, handoffRecipient: 'Forensic Services Unit' }
    })).status, 409);

    assert.equal((await call('PATCH', `/api/items/${itemId}/forensics/referrals/${referral.id}`, {
      as: 'staff',
      body: { finding: 'associated', findingClaimId: claims.allen, reportReference: 'LAB-REPORT-1042' }
    })).status, 400);

    const finding = await call('PATCH', `/api/items/${itemId}/forensics/referrals/${referral.id}`, {
      as: 'staff',
      body: {
        finding: 'associated',
        findingClaimId: claims.allen,
        externalCaseId: 'LAB-1043',
        examinerNotes: 'The examiner reported an association with this claimant reference sample.'
      }
    });
    assert.equal(finding.status, 200);
    assert.equal(finding.body.referral.status, 'finding_recorded');
    assert.equal(finding.body.referral.finding_claim_id, claims.allen);
    assert.equal(finding.body.referral.external_case_id, 'LAB-1043');

    assert.equal((await call('PATCH', `/api/claims/${claims.allen}/decision`, {
      as: 'staff',
      body: { decision: 'approve' }
    })).status, 400);
    const decision = await call('PATCH', `/api/claims/${claims.allen}/decision`, {
      as: 'staff',
      body: { decision: 'approve', notes: 'Finding supports Allen; details were also checked in person.' }
    });
    assert.equal(decision.status, 200);

    const updated = await call('GET', `/api/items/${itemId}/forensics`, { as: 'staff' });
    assert.equal(updated.body.referrals[0].status, 'closed');
    assert.equal(updated.body.referrals[0].calendar_sync_status, 'cancelled');
    assert.deepEqual(calendarRequests.map((request) => request.method), ['POST', 'PATCH', 'PATCH', 'PATCH', 'PATCH', 'DELETE']);
    const calendarEvent = JSON.parse(calendarRequests[0].body);
    assert.equal(calendarEvent.summary, `FR-${String(referral.id).padStart(6, '0')} - External review appointment`);
    assert.match(calendarEvent.description, /Item: Blue tumbler - ownership review case/);
    assert.match(calendarEvent.description, /Claimants: .*Allen Reyes/);
    assert.match(calendarEvent.description, /Claimants: .*Mark Villanueva/);
    assert.match(calendarEvent.description, /Examiner\/lab reference: LAB-1042/);
    assert.doesNotMatch(calendarEvent.description, /allen@example\.com|mark@example\.com|private answer|fingerprint|examiner finding/i);
    assert.equal(calendarEvent.start.dateTime, `${appointmentAt}:00`);
    assert.equal(calendarEvent.start.timeZone, 'Asia/Manila');
    const [, year, month, day, hour, minute] = appointmentAt.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
    const expectedEnd = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute) + 60))
      .toISOString()
      .slice(0, 19);
    assert.equal(calendarEvent.end.dateTime, expectedEnd);
    assert.equal(Object.hasOwn(calendarEvent, 'attendees'), false);
    assert.match(JSON.parse(calendarRequests[1].body).description, /Examiner\/lab reference: LAB-1043/);
    assert.equal(JSON.parse(calendarRequests[2].body).start.dateTime, `${rescheduledAt}:00`);
    const handoffEvent = JSON.parse(calendarRequests[4].body);
    assert.match(handoffEvent.description, /Examiner\/lab: Forensic Services Unit/);
    const pending = await call('GET', '/api/claims?status=pending', { as: 'staff' });
    assert.equal(pending.body.claims.some((claim) => claim.item_id === itemId), false);
    const schema = await queryOne("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'claims'");
    assert.equal(schema.sql.includes('sim_scan'), false);
  });

});
