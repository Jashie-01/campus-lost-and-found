// Endpoint tests: start the real app on a random port with an in-memory SQLite database.
import { describe, test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { initDb, closeDb, query, queryOne } from '../src/db/index.js';
import { ensureCategoryOptions, ensureLocationOptions, seedDatabase, SAMPLE_PASSWORD } from '../src/db/seed.js';
import { LOCATIONS, OTHER_LOCATION } from '../src/data/locations.js';
import { createApp } from '../src/app.js';

let server;

// Finds an item the given user is allowed to claim.
async function claimableItem(token, excludeId) {
  const list = await call('GET', '/api/items?status=in_custody&limit=50', { token });
  for (const item of list.body.items) {
    if (item.id === excludeId) continue;
    const detail = await call('GET', `/api/items/${item.id}`, { token });
    if (detail.body.can_claim) return detail.body;
  }
  throw new Error('No claimable item in the sample data');
}
let base;
const tokens = {};

async function call(method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, body: json };
}

before(async () => {
  await initDb({ file: ':memory:' });
  await seedDatabase();
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const role of ['student', 'faculty', 'staff']) {
    const { body } = await call('POST', '/api/auth/login', { body: { email: `${role}@example.com`, password: SAMPLE_PASSWORD } });
    tokens[role] = body.token;
  }
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await closeDb();
});

describe('auth', () => {
  test('POST /api/auth/register creates a user (201)', async () => {
    const res = await call('POST', '/api/auth/register', {
      body: { name: 'New Student', email: 'new.student@example.com', password: 'abcd1234', role: 'student', idNumber: '24-UR-9999' }
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.role, 'student');
    assert.equal(res.body.user.password_hash, undefined);
  });
  test('register rejects a duplicate email (409) and bad input (400)', async () => {
    const dup = await call('POST', '/api/auth/register', {
      body: { name: 'Again', email: 'student@example.com', password: 'abcd1234', role: 'student', idNumber: '24-UR-0001' }
    });
    assert.equal(dup.status, 409);
    const bad = await call('POST', '/api/auth/register', { body: { email: 'x' } });
    assert.equal(bad.status, 400);
    assert.ok(bad.body.error);
  });
  test('login with a wrong password returns 401', async () => {
    const res = await call('POST', '/api/auth/login', { body: { email: 'student@example.com', password: 'wrong123' } });
    assert.equal(res.status, 401);
  });
  test('all roles can update only their own profile details', async () => {
    for (const role of ['student', 'faculty', 'staff']) {
      const email = `${role}.profile@example.com`;
      const res = await call('PATCH', '/api/auth/profile', {
        token: tokens[role],
        body: { name: `${role} updated`, email, idNumber: '24-UR-9001', role: 'staff' }
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.user.name, `${role} updated`);
      assert.equal(res.body.user.email, email);
      assert.equal(res.body.user.id_number, '24-UR-9001');
      assert.equal(res.body.user.role, role);
      assert.equal(res.body.user.password_hash, undefined);
    }
  });
  test('profile rejects duplicate emails and requires authentication', async () => {
    const duplicate = await call('PATCH', '/api/auth/profile', {
      token: tokens.student,
      body: { name: 'Student Updated', email: 'faculty.profile@example.com', idNumber: '24-UR-9001' }
    });
    assert.equal(duplicate.status, 409);
    assert.equal((await call('PATCH', '/api/auth/profile', { body: {} })).status, 401);
    assert.equal((await call('PATCH', '/api/auth/password', { body: {} })).status, 401);
  });
  test('profile page is served by the static app', async () => {
    const redirect = await fetch(`${base}/profile`, { redirect: 'manual' });
    assert.equal(redirect.status, 302);
    assert.equal(redirect.headers.get('location'), '/login?next=%2Fprofile');
    const res = await fetch(`${base}/profile`, { headers: { Cookie: `lf_token=${tokens.student}` } });
    assert.equal(res.status, 200);
    assert.match(await res.text(), /\/js\/profile\.js/);

    const appointments = await fetch(`${base}/appointments`, {
      headers: { Cookie: `lf_token=${tokens.staff}` }
    });
    assert.equal(appointments.status, 200);
    assert.match(await appointments.text(), /id="google-calendar-frame"/);
    assert.match(appointments.headers.get('content-security-policy'), /frame-src 'self' https:\/\/calendar\.google\.com/);
  });
  test('password change verifies the current password and enforces the new one', async () => {
    const wrongCurrent = await call('PATCH', '/api/auth/password', {
      token: tokens.student,
      body: { currentPassword: 'wrong123', newPassword: 'Newpass456' }
    });
    assert.equal(wrongCurrent.status, 401);

    const changed = await call('PATCH', '/api/auth/password', {
      token: tokens.student,
      body: { currentPassword: SAMPLE_PASSWORD, newPassword: 'Newpass456' }
    });
    assert.equal(changed.status, 200);
    assert.equal((await call('POST', '/api/auth/login', { body: { email: 'student.profile@example.com', password: SAMPLE_PASSWORD } })).status, 401);
    assert.equal((await call('POST', '/api/auth/login', { body: { email: 'student.profile@example.com', password: 'Newpass456' } })).status, 200);
  });
  test('protected routes need a login (401)', async () => {
    assert.equal((await call('GET', '/api/items')).status, 401);
  });
  test('protected pages redirect before serving HTML and preserve the return URL', async () => {
    const unauthenticated = await fetch(`${base}/staff-claims?tab=approved`, { redirect: 'manual' });
    assert.equal(unauthenticated.status, 302);
    assert.equal(unauthenticated.headers.get('location'), '/login?next=%2Fstaff-claims%3Ftab%3Dapproved');

    const wrongRole = await fetch(`${base}/staff-claims`, {
      headers: { Cookie: `lf_token=${tokens.student}` },
      redirect: 'manual'
    });
    assert.equal(wrongRole.status, 302);
    assert.equal(wrongRole.headers.get('location'), '/');

    const referralWrongRole = await fetch(`${base}/referral-cases`, {
      headers: { Cookie: `lf_token=${tokens.student}` },
      redirect: 'manual'
    });
    assert.equal(referralWrongRole.status, 302);
    assert.equal(referralWrongRole.headers.get('location'), '/');

    const appointmentWrongRole = await fetch(`${base}/appointments`, {
      headers: { Cookie: `lf_token=${tokens.student}` },
      redirect: 'manual'
    });
    assert.equal(appointmentWrongRole.status, 302);
    assert.equal(appointmentWrongRole.headers.get('location'), '/');

    const staff = await fetch(`${base}/staff-claims`, {
      headers: { Cookie: `lf_token=${tokens.staff}` },
      redirect: 'manual'
    });
    assert.equal(staff.status, 200);
    assert.match(await staff.text(), /Claims/);

    const referrals = await fetch(`${base}/referral-cases`, {
      headers: { Cookie: `lf_token=${tokens.staff}` },
      redirect: 'manual'
    });
    assert.equal(referrals.status, 200);
    assert.match(await referrals.text(), /External referral cases/);

    const appointments = await fetch(`${base}/appointments`, {
      headers: { Cookie: `lf_token=${tokens.staff}` },
      redirect: 'manual'
    });
    assert.equal(appointments.status, 200);
    assert.match(await appointments.text(), /Scheduled appointments/);
  });
});

describe('locations', () => {
  test('GET /api/locations returns the configured choices and hides legacy options', async () => {
    await query('INSERT INTO locations (name, building) VALUES ($1, $2)', ['Legacy Gym', 'Gym']);
    await ensureLocationOptions();
    const res = await call('GET', '/api/locations', { token: tokens.staff });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.locations.map(({ name }) => name).sort(), [...LOCATIONS].sort());
    assert.equal(res.body.locations.at(-1).name, OTHER_LOCATION);
    assert.ok(await queryOne('SELECT id FROM locations WHERE name = $1', ['Legacy Gym']));
  });
});

describe('categories', () => {
  test('category list includes the fallback category and its verification questions', async () => {
    const res = await call('GET', '/api/categories', { token: tokens.student });
    assert.equal(res.status, 200);
    const other = res.body.categories.find((category) => category.name === 'Other / not listed');
    assert.equal(other.questions.length, 3);
    assert.equal(res.body.categories.at(-1).name, 'Other / not listed');

    await query('DELETE FROM categories WHERE name = $1', ['Other / not listed']);
    await ensureCategoryOptions();
    assert.ok(await queryOne('SELECT id FROM categories WHERE name = $1', ['Other / not listed']));
  });
});

describe('items', () => {
  test('GET /api/items lists claimable items without private details', async () => {
    const res = await call('GET', '/api/items?limit=50', { token: tokens.student });
    assert.equal(res.status, 200);
    assert.ok(res.body.total >= 20);
    assert.ok(res.body.items.every((i) => ['reported', 'in_custody', 'claim_pending'].includes(i.status)));
    assert.ok(res.body.items.every((i) => i.private_details === undefined));
    assert.ok(res.body.items.every((i) => i.private_answers === undefined));
  });
  test('reporter answers stay private and claimants receive the same category questions', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const categories = (await call('GET', '/api/categories', { token: tokens.student })).body.categories;
    const category = categories.find((entry) => entry.name === 'Other / not listed');
    const answers = ['Leather wallet', 'Brown, small', 'Silver star sticker'];
    const created = await call('POST', '/api/items', {
      token: tokens.student,
      body: {
        title: 'Unusual wallet',
        description: 'Small brown wallet found beside the library',
        categoryId: category.id,
        locationId: 1,
        dateFound: today,
        privateAnswers: answers,
        privateDetails: 'Extra clue for staff'
      }
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.item.private_answers, undefined);
    assert.equal(created.body.item.private_details, undefined);

    const claimantView = await call('GET', `/api/items/${created.body.item.id}`, { token: tokens.faculty });
    assert.equal(claimantView.body.item.private_answers, undefined);
    assert.deepEqual(claimantView.body.questions, category.questions);

    const staffView = await call('GET', `/api/items/${created.body.item.id}`, { token: tokens.staff });
    assert.deepEqual(staffView.body.item.private_answers, category.questions.map((question, index) => ({ question, answer: answers[index] })));
    assert.equal(staffView.body.item.private_details, 'Extra clue for staff');
  });
  test('custom location is required, searchable, editable, and not added as a shared choice', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const locations = (await call('GET', '/api/locations', { token: tokens.staff })).body.locations;
    const other = locations.find(({ name }) => name === OTHER_LOCATION);
    const standard = locations.find(({ name }) => name !== OTHER_LOCATION);
    const category = (await call('GET', '/api/categories', { token: tokens.staff })).body.categories[0];
    const item = {
      title: 'Custom location test item',
      description: 'Item reported from an unlisted campus location',
      categoryId: category.id,
      locationId: other.id,
      dateFound: today
    };

    const missingDetails = await call('POST', '/api/items', { token: tokens.staff, body: item });
    assert.equal(missingDetails.status, 400);
    assert.match(missingDetails.body.error, /specific location/);

    const created = await call('POST', '/api/items', {
      token: tokens.staff,
      body: { ...item, locationDetails: 'Campus clinic, second floor' }
    });
    assert.equal(created.status, 201);
    const id = created.body.item.id;
    assert.equal(created.body.item.location_details, 'Campus clinic, second floor');
    assert.equal(created.body.item.location, `${OTHER_LOCATION}: Campus clinic, second floor`);

    const search = await call('GET', '/api/items?q=campus%20clinic', { token: tokens.staff });
    assert.ok(search.body.items.some(({ id: foundId }) => foundId === id));

    const edited = await call('PUT', `/api/items/${id}`, {
      token: tokens.staff,
      body: { ...item, locationId: standard.id }
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.item.location, standard.name);
    assert.equal(edited.body.item.location_details, null);
    assert.ok((await call('GET', '/api/locations', { token: tokens.staff })).body.locations.every(({ name }) => !name.includes('Campus clinic')));
    assert.equal((await call('DELETE', `/api/items/${id}`, { token: tokens.staff })).status, 204);
  });
  test('a student report appears in Found Items but cannot be claimed until received', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const created = await call('POST', '/api/items', {
      token: tokens.student,
      body: { title: 'Blue water bottle', description: 'Blue water bottle found by the library', categoryId: 10, locationId: 9, dateFound: today, privateDetails: 'Star sticker' }
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.item.status, 'reported');
    assert.equal(created.body.item.private_details, undefined);

    const list = await call('GET', '/api/items?limit=50', { token: tokens.faculty });
    const listedItem = list.body.items.find((item) => item.id === created.body.item.id);
    assert.equal(listedItem?.title, 'Blue water bottle');

    const detail = await call('GET', `/api/items/${created.body.item.id}`, { token: tokens.faculty });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.item.private_details, undefined);
    assert.equal(detail.body.can_claim, false);
  });
  test('search filter narrows the list', async () => {
    const res = await call('GET', '/api/items?q=umbrella', { token: tokens.student });
    assert.ok(res.body.items.every((i) => /umbrella/i.test(i.title + i.description + i.category)));
  });
  test('GET /api/items/:id returns 404 for a missing item and 400 for a bad id', async () => {
    assert.equal((await call('GET', '/api/items/99999', { token: tokens.student })).status, 404);
    assert.equal((await call('GET', '/api/items/abc', { token: tokens.student })).status, 400);
  });
  test('POST /api/items validates input (400)', async () => {
    const res = await call('POST', '/api/items', { token: tokens.student, body: { title: 'x' } });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /Title/);
  });
  test('staff create (201), edit (200) and delete (204) an item; students cannot delete (403)', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const created = await call('POST', '/api/items', {
      token: tokens.staff,
      body: { title: 'Red umbrella', description: 'Red umbrella found at the gate', categoryId: 10, locationId: 9, dateFound: today, privateDetails: 'Hello sticker' }
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.item.status, 'in_custody');
    const id = created.body.item.id;
    const edited = await call('PUT', `/api/items/${id}`, {
      token: tokens.staff,
      body: { title: 'Red folding umbrella', description: 'Red umbrella found at the gate', categoryId: 10, locationId: 9, dateFound: today }
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.item.title, 'Red folding umbrella');
    assert.equal((await call('DELETE', `/api/items/${id}`, { token: tokens.student })).status, 403);
    assert.equal((await call('DELETE', `/api/items/${id}`, { token: tokens.staff })).status, 204);
    assert.equal((await call('GET', `/api/items/${id}`, { token: tokens.staff })).status, 404);
  });
  test('PATCH status refuses an invalid change (409)', async () => {
    const list = await call('GET', '/api/items?status=released', { token: tokens.staff });
    const res = await call('PATCH', `/api/items/${list.body.items[0].id}/status`, { token: tokens.staff, body: { status: 'in_custody' } });
    assert.equal(res.status, 409);
  });
});

describe('claim workflow', () => {
  let itemId;
  let claimId;

  test('a faculty member submits a claim (201) and cannot submit twice (409)', async () => {
    const detail = await claimableItem(tokens.faculty);
    itemId = detail.item.id;
    const answers = detail.questions.map(() => 'Some honest answer');
    const res = await call('POST', `/api/items/${itemId}/claims`, { token: tokens.faculty, body: { answers } });
    assert.equal(res.status, 201);
    assert.equal(res.body.claim.status, 'pending');
    assert.equal(res.body.claim.match_score, undefined); // hidden from claimants
    claimId = res.body.claim.id;
    const again = await call('POST', `/api/items/${itemId}/claims`, { token: tokens.faculty, body: { answers } });
    assert.equal(again.status, 409);
  });

  test('claims with missing answers are rejected (400)', async () => {
    const other = await claimableItem(tokens.student, itemId);
    const res = await call('POST', `/api/items/${other.item.id}/claims`, { token: tokens.student, body: { answers: ['only one'] } });
    assert.equal(res.status, 400);
  });

  test('staff cannot submit claims and students cannot decide (403)', async () => {
    assert.equal((await call('POST', `/api/items/${itemId}/claims`, { token: tokens.staff, body: { answers: [] } })).status, 403);
    assert.equal((await call('PATCH', `/api/claims/${claimId}/decision`, { token: tokens.student, body: { decision: 'approve' } })).status, 403);
  });

  test('staff see the match score and approve the claim', async () => {
    const view = await call('GET', `/api/claims/${claimId}`, { token: tokens.staff });
    assert.equal(view.status, 200);
    assert.equal(typeof view.body.match.score, 'number');
    const res = await call('PATCH', `/api/claims/${claimId}/decision`, { token: tokens.staff, body: { decision: 'approve' } });
    assert.equal(res.status, 200);
    assert.match(res.body.claim.claim_code, /^LF-[0-9A-F]{8}$/);
    const again = await call('PATCH', `/api/claims/${claimId}/decision`, { token: tokens.staff, body: { decision: 'approve' } });
    assert.equal(again.status, 409);
  });

  test('the owner gets a QR code (goQR mocked)', async () => {
    const realFetch = globalThis.fetch;
    mock.method(globalThis, 'fetch', async (url, options) =>
      String(url).startsWith('https://api.qrserver.com') ? new Response(new Uint8Array([137, 80, 78, 71]), { status: 200 }) : realFetch(url, options)
    );
    let res;
    try {
      res = await fetch(`${base}/api/claims/${claimId}/qr`, { headers: { Authorization: `Bearer ${tokens.faculty}` } });
    } finally {
      mock.restoreAll();
    }
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');
  });

  test('releasing with an unknown code is 404, a bad code is 400, the right code releases the item', async () => {
    assert.equal((await call('POST', '/api/claims/release', { token: tokens.staff, body: { claimCode: 'LF-00000000' } })).status, 404);
    assert.equal((await call('POST', '/api/claims/release', { token: tokens.staff, body: { claimCode: 'hello' } })).status, 400);
    const claim = await call('GET', `/api/claims/${claimId}`, { token: tokens.staff });
    const res = await call('POST', '/api/claims/release', { token: tokens.staff, body: { claimCode: claim.body.claim.claim_code } });
    assert.equal(res.status, 200);
    assert.equal(res.body.claim.status, 'completed');
    const item = await call('GET', `/api/items/${itemId}`, { token: tokens.staff });
    assert.equal(item.body.item.status, 'released');
  });

  test('another user cannot see someone else\'s claim (404)', async () => {
    assert.equal((await call('GET', `/api/claims/${claimId}`, { token: tokens.student })).status, 404);
  });
});

describe('reports and errors', () => {
  test('staff get the aging report; students get 403', async () => {
    const res = await call('GET', '/api/reports/aging', { token: tokens.staff });
    assert.equal(res.status, 200);
    assert.ok(res.body.total > 0);
    assert.equal((await call('GET', '/api/reports/aging', { token: tokens.student })).status, 403);
  });
  test('unknown API routes return a JSON 404', async () => {
    const res = await call('GET', '/api/nothing-here');
    assert.equal(res.status, 404);
    assert.ok(res.body.error);
  });
  test('invalid JSON returns a clean 400', async () => {
    const res = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'Request body is not valid JSON.' });
  });
});
