// The forensic lab is a SIMULATION; these tests check its rules, not real biometrics.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  createRng, generateTemplate, fingerOf, scanFinger, makeLatentMark, makeLatentMarkDetailed, markMatches, markSimilarity,
  matchedPairs, isUsableMark, verdictFor, runLift, resolveTouchers, templateId, MIN_MARK_POINTS
} from '../src/services/forensics.js';
import { initDb, closeDb, query, queryOne } from '../src/db/index.js';
import { deleteFingerprints, findFingerprints } from '../src/models/forensicLabModel.js';
import { seedDatabase, SAMPLE_PASSWORD } from '../src/db/seed.js';
import { createApp } from '../src/app.js';
import { activeExamination, captureClaimantPrint, runExamination } from '../src/services/forensicLab.js';

describe('seeded random numbers and templates', () => {
  test('the same seed gives the same numbers; a different seed differs', () => {
    const a = createRng('x');
    const b = createRng('x');
    assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
    assert.notEqual(createRng('y')(), createRng('x')());
  });
  test('every person has a fixed, different finger of 40 points', () => {
    assert.deepEqual(fingerOf('user:1'), fingerOf('user:1'));
    assert.notDeepEqual(fingerOf('user:1'), fingerOf('user:2'));
    assert.equal(fingerOf('user:1').length, 40);
  });
  test('template ids look like FP-XXXXXXXX', () => {
    assert.match(templateId(generateTemplate('a')), /^FP-[0-9A-F]{8}$/);
  });
});

describe('matching a lifted mark to a scan', () => {
  const rng = createRng('mark-tests');
  const allenScan = scanFinger('user:1', rng);
  const markScan = scanFinger('user:2', rng);

  test('positive: marks left by Allen match Allen\'s scan', () => {
    let hits = 0;
    let usable = 0;
    for (let i = 0; i < 30; i++) {
      const mark = makeLatentMark(fingerOf('user:1'), rng);
      if (!isUsableMark(mark)) continue;
      usable += 1;
      if (markMatches(mark, allenScan)) hits += 1;
    }
    assert.ok(usable > 10);
    assert.ok(hits / usable > 0.9, `expected >90% to match, got ${hits}/${usable}`);
  });
  test('negative: Allen\'s marks do not match Mark\'s scan', () => {
    for (let i = 0; i < 30; i++) assert.equal(markMatches(makeLatentMark(fingerOf('user:1'), rng), markScan), false);
  });
  test('boundary: 7 points is too smudged, 8 points is usable', () => {
    const points = fingerOf('user:1');
    assert.equal(markMatches(points.slice(0, MIN_MARK_POINTS - 1), allenScan), false);
    assert.equal(isUsableMark(points.slice(0, MIN_MARK_POINTS)), true);
    assert.equal(markSimilarity([], allenScan), 0);
  });
  test('matchedPairs joins each mark point to the scan point it lines up with', () => {
    const detail = makeLatentMarkDetailed(fingerOf('user:1'), rng);
    const pairs = matchedPairs(detail.points, allenScan);
    assert.ok(pairs.length > 0);
    assert.ok(pairs.every(([i, j]) => i < detail.points.length && j < allenScan.length));
    assert.ok(typeof detail.cx === 'number' && detail.radius === 120);
  });
});

describe('verdictFor', () => {
  const ranking = (a, b) => [{ claim_id: 1, pct: a }, { claim_id: 2, pct: b }];
  test('strong when the leader has 40%+ and leads by 15+', () => {
    assert.deepEqual(verdictFor(ranking(40, 25), 20), { verdict: 'strong', leader_claim_id: 1 });
  });
  test('boundary: 39% or a lead of 14 is only inconclusive', () => {
    assert.equal(verdictFor(ranking(39, 0), 20).verdict, 'inconclusive');
    assert.equal(verdictFor(ranking(50, 36), 20).verdict, 'inconclusive');
  });
  test('boundary: fewer than 6 usable marks is insufficient evidence', () => {
    assert.equal(verdictFor(ranking(100, 0), 5).verdict, 'insufficient_evidence');
    assert.equal(verdictFor(ranking(100, 0), 6).verdict, 'strong');
  });
});

describe('runLift', () => {
  const rng = createRng('lift-tests');
  const claimants = [
    { claimId: 1, name: 'Allen', template: scanFinger('user:1', rng) },
    { claimId: 2, name: 'Mark', template: scanFinger('user:2', rng) }
  ];
  const touchProfile = [{ type: 'user', userId: 1, weight: 70 }, { type: 'user', userId: 2, weight: 5 }, { type: 'finder', weight: 10 }, { type: 'staff', weight: 5 }, { type: 'unknown', weight: 10 }];
  const touchers = resolveTouchers(touchProfile, { itemId: 9, finderId: 3, staffId: 4 });
  const eliminations = [{ label: 'Finder', key: 'user:3' }, { label: 'Staff', key: 'user:4' }];
  const run = () => runLift({ touchers, claimants, eliminations, seed: 'lab:9:1-2' });

  test('the heavy toucher ranks first with a strong verdict', () => {
    const { summary } = run();
    assert.equal(summary.ranking[0].claim_id, 1);
    assert.equal(summary.verdict, 'strong');
    assert.equal(summary.leader_claim_id, 1);
  });
  test('finder and staff prints are eliminated and the counts add up', () => {
    const { summary, marks } = run();
    assert.ok(summary.eliminated_marks > 0);
    assert.equal(summary.usable_marks, summary.total_marks - summary.unusable_marks - summary.eliminated_marks);
    assert.equal(marks.length, summary.total_marks);
    assert.equal(marks.filter((m) => m.status === 'eliminated').length, summary.eliminated_marks);
  });
  test('every mark carries what the lab page draws: art seed, centre, points, comparisons', () => {
    const { marks } = run();
    for (const m of marks) {
      assert.ok(m.art_seed.startsWith('user:') || m.art_seed.startsWith('unknown:'));
      assert.equal(m.comparisons.length, 2);
      assert.ok(Array.isArray(m.points) && Array.isArray(m.matched_pairs));
    }
    assert.ok(marks.some((m) => m.status === 'claimant' && m.claim_id === 1 && m.matched_pairs.length > 0));
  });
  test('the same seed gives the same result (repeatable demo)', () => {
    assert.deepEqual(run(), run());
  });
  test('resolveTouchers maps finder and staff to real user ids', () => {
    assert.deepEqual(touchers.map((t) => t.key), ['user:1', 'user:2', 'user:3', 'user:4', 'unknown:9']);
  });
});

describe('the lab through the API (Mark vs Allen)', () => {
  let server;
  let base;
  const token = {};
  const claimId = {};
  let itemId;

  async function call(method, path, { as, body } = {}) {
    const headers = {};
    if (as) headers.Authorization = `Bearer ${token[as]}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }

  before(async () => {
    await initDb({ file: ':memory:' });
    await seedDatabase();
    server = createApp().listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
    for (const who of ['staff', 'allen', 'mark', 'student']) {
      token[who] = (await call('POST', '/api/auth/login', { body: { email: `${who}@example.com`, password: SAMPLE_PASSWORD } })).body.token;
    }
    const pending = (await call('GET', '/api/claims?status=pending', { as: 'staff' })).body.claims;
    for (const who of ['allen', 'mark']) {
      const claim = pending.find((c) => c.claimant_email === `${who}@example.com`);
      claimId[who] = claim.id;
      itemId = claim.item_id;
    }
  });
  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await closeDb();
  });

  test('only staff can open the lab (403/401) and a missing item is 404', async () => {
    assert.equal((await call('GET', `/api/items/${itemId}/lab`, { as: 'student' })).status, 403);
    assert.equal((await call('GET', `/api/items/${itemId}/lab`)).status, 401);
    assert.equal((await call('GET', '/api/items/99999/lab', { as: 'staff' })).status, 404);
    assert.equal((await call('POST', `/api/items/${itemId}/lab/examine`, { as: 'allen' })).status, 403);
  });

  test('the overview shows the tie, nobody captured yet, and no simulation', async () => {
    const { status, body } = await call('GET', `/api/items/${itemId}/lab`, { as: 'staff' });
    assert.equal(status, 200);
    assert.equal(body.tie.tied, true);
    assert.deepEqual(body.claimants.map((c) => c.captured), [false, false]);
    assert.equal(body.can_examine, false);
    assert.equal(body.has_touch_history, true);
    assert.equal(body.simulation, null);
  });

  test('simulated prints are isolated between items for the same claimant', async () => {
    const claimant = await queryOne('SELECT claimant_id FROM claims WHERE id = $1', [claimId.allen]);
    const staff = await queryOne("SELECT id FROM users WHERE role = 'staff' LIMIT 1");
    const otherItem = await queryOne('SELECT id FROM items WHERE id <> $1 LIMIT 1', [itemId]);
    const timestamp = new Date().toISOString();
    await query(
      'INSERT INTO lab_fingerprints (item_id, user_id, template, template_id, captured_by, consent_at, created_at) VALUES ($1, $2, $3, $4, $5, $6, $6)',
      [otherItem.id, claimant.claimant_id, '[]', 'FP-OTHER01', staff.id, timestamp]
    );
    try {
      assert.equal((await findFingerprints(itemId, [claimant.claimant_id])).has(claimant.claimant_id), false);
      assert.equal((await findFingerprints(otherItem.id, [claimant.claimant_id])).has(claimant.claimant_id), true);
    } finally {
      await deleteFingerprints(otherItem.id, [claimant.claimant_id]);
    }
  });

  test('examining before every claimant is captured is refused (409)', async () => {
    assert.equal((await call('POST', `/api/items/${itemId}/lab/examine`, { as: 'staff' })).status, 409);
  });

  test('capturing needs consent (400) and a real tied claim (404 / 409)', async () => {
    assert.equal((await call('POST', `/api/items/${itemId}/lab/capture/${claimId.allen}`, { as: 'staff', body: {} })).status, 400);
    assert.equal((await call('POST', `/api/items/${itemId}/lab/capture/99999`, { as: 'staff', body: { consent: true } })).status, 404);
  });

  test('staff capture both claimants (201), then examine (201): Allen ranks first with a strong verdict', async () => {
    for (const who of ['allen', 'mark']) {
      const res = await call('POST', `/api/items/${itemId}/lab/capture/${claimId[who]}`, { as: 'staff', body: { consent: true } });
      assert.equal(res.status, 201);
      assert.match(res.body.template_id, /^FP-[0-9A-F]{8}$/);
      assert.equal(res.body.template.length, 40);
    }
    const res = await call('POST', `/api/items/${itemId}/lab/examine`, { as: 'staff' });
    assert.equal(res.status, 201);
    assert.equal(res.body.latest.verdict, 'strong');
    assert.equal(res.body.latest.leader_claim_id, claimId.allen);
    assert.equal(res.body.latest.ranking[0].claimant_name, 'Allen Reyes');
    assert.ok(res.body.simulation.marks.length === 24);
    assert.ok(res.body.simulation.eliminations.length === 2);
  });

  test('replaying rebuilds the identical simulation from the stored seed', async () => {
    const first = (await call('GET', `/api/items/${itemId}/lab`, { as: 'staff' })).body;
    const second = (await call('GET', `/api/items/${itemId}/lab`, { as: 'staff' })).body;
    assert.deepEqual(first.simulation, second.simulation);
    assert.equal(first.latest.ranking[0].claim_id, claimId.allen);
  });

  test('approving Mark against the evidence needs a reason (400); with a reason it works', async () => {
    const blocked = await call('PATCH', `/api/claims/${claimId.mark}/decision`, { as: 'staff', body: { decision: 'approve' } });
    assert.equal(blocked.status, 400);
    assert.match(blocked.body.error, /fingerprint/);
    const allowed = await call('PATCH', `/api/claims/${claimId.mark}/decision`, { as: 'staff', body: { decision: 'approve', notes: 'Allen confirmed in person that Mark owns it.' } });
    assert.equal(allowed.status, 200);
  });

  test('fake fingerprints are deleted after the decision', async () => {
    const row = await queryOne('SELECT CAST(COUNT(*) AS INTEGER) AS total FROM lab_fingerprints');
    assert.equal(row.total, 0);
    assert.equal(await activeExamination(itemId), null);
    const overview = await call('GET', `/api/items/${itemId}/lab`, { as: 'staff' });
    assert.equal(overview.body.tie.tied, false);
    assert.equal(overview.body.latest, null);
  });

  test('service rules reject (async): no touch history and unknown items', async () => {
    await assert.rejects(runExamination(99999, { id: 1 }), (err) => err.status === 404);
    await assert.rejects(captureClaimantPrint(99999, 1, { id: 1 }, true), (err) => err.status === 404);
    const other = await queryOne("SELECT id FROM items WHERE lab_touch_profile IS NULL LIMIT 1");
    await assert.rejects(runExamination(other.id, { id: 1 }), (err) => err.status === 409);
    assert.ok((await query('SELECT id FROM lab_examinations')).length >= 1);
  });
});
