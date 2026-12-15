import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { initDb, closeDb, queryOne } from '../src/db/index.js';
import { seedDatabase, SAMPLE_PASSWORD } from '../src/db/seed.js';
import { createApp } from '../src/app.js';

let server;
let base;
const tokens = {};
const claims = {};
let itemId;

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
    const claim = body.claims.find((entry) => entry.claimant_email === `${user}@example.com` && entry.item_title === 'Blue tumbler tie-break demo');
    claims[user] = claim.id;
    itemId = claim.item_id;
  }
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await closeDb();
});

describe('simulated tie-break API', () => {
  test('shows the seeded equal-score scenario to staff only', async () => {
    const staffView = await call('GET', `/api/items/${itemId}/forensics`, { as: 'staff' });
    assert.equal(staffView.status, 200);
    assert.equal(staffView.body.tie.tied, true);
    assert.equal(staffView.body.tie.score, 100);
    assert.deepEqual(staffView.body.claims.map((claim) => claim.match_score), [100, 100]);
    assert.equal(staffView.body.simulation_available, true);
    assert.equal(staffView.body.latest, null);
    assert.equal((await call('GET', `/api/items/${itemId}/forensics`, { as: 'student' })).status, 403);
    assert.equal((await call('GET', `/api/items/${itemId}/forensics`)).status, 401);
    assert.equal((await call('GET', '/api/items/999999/forensics', { as: 'staff' })).status, 404);
  });

  test('requires a staff request and each claimant acknowledgement before running', async () => {
    assert.equal((await call('POST', `/api/claims/${claims.allen}/simulated-scan`, { as: 'allen', body: { acknowledged: true } })).status, 409);
    assert.equal((await call('POST', `/api/items/${itemId}/forensics/request`, { as: 'allen' })).status, 403);
    assert.equal((await call('POST', `/api/items/${itemId}/forensics/lift`, { as: 'staff' })).status, 409);

    const requested = await call('POST', `/api/items/${itemId}/forensics/request`, { as: 'staff' });
    assert.equal(requested.status, 200);
    assert.deepEqual(requested.body.claim_ids.slice().sort(), [claims.allen, claims.mark].sort());
    assert.equal((await call('POST', `/api/claims/${claims.allen}/simulated-scan`, { as: 'allen', body: {} })).status, 400);
    assert.equal((await call('POST', `/api/claims/${claims.allen}/simulated-scan`, { as: 'mark', body: { acknowledged: true } })).status, 404);

    assert.equal((await call('POST', `/api/claims/${claims.allen}/simulated-scan`, { as: 'allen', body: { acknowledged: true } })).status, 201);
    assert.equal((await call('POST', `/api/items/${itemId}/forensics/lift`, { as: 'staff' })).status, 409);
    assert.equal((await call('POST', `/api/claims/${claims.mark}/simulated-scan`, { as: 'mark', body: { acknowledged: true } })).status, 201);
  });

  test('returns a deterministic illustrative result without deciding either claim', async () => {
    const response = await call('POST', `/api/items/${itemId}/forensics/lift`, { as: 'staff' });
    assert.equal(response.status, 201);
    assert.equal(response.body.result.simulated, true);
    assert.equal(response.body.result.verdict, 'illustrative_match');
    assert.equal(response.body.result.ranking[0].claimant_name, 'Allen Reyes');
    assert.equal(response.body.result.ranking.some((entry) => 'pct' in entry), false);

    const overview = await call('GET', `/api/items/${itemId}/forensics`, { as: 'staff' });
    assert.deepEqual(overview.body.latest.claim_ids.slice().sort(), [claims.allen, claims.mark].sort());
    assert.equal(overview.body.claims.every((claim) => claim.scanned), true);

    const pending = await call('GET', `/api/claims?status=pending`, { as: 'staff' });
    assert.equal(pending.body.claims.filter((claim) => claim.item_id === itemId).length, 2);
    const claimantView = await call('GET', '/api/claims', { as: 'mark' });
    assert.equal(claimantView.body.claims.some((claim) => claim.sim_touch_profile || claim.template), false);
    const publicItem = await call('GET', `/api/items/${itemId}`, { as: 'student' });
    assert.equal(publicItem.body.item.sim_touch_profile, undefined);
    const templateTable = await queryOne("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'fingerprint_profiles'");
    assert.equal(templateTable, undefined);
    const resultCount = await queryOne('SELECT CAST(COUNT(*) AS INTEGER) AS total FROM forensic_results');
    assert.equal(resultCount.total, 1);
  });
});
