// External calls are mocked so the tests never need the internet.
import { describe, test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getQrPng, clearQrCache } from '../src/services/qr.js';
import { emailIntegrationStatus, sendEmail } from '../src/services/email.js';
import { buildClaimApprovedEmail, buildForensicReferralEmail, buildForensicAppointmentEmail } from '../src/services/events.js';
import { config } from '../src/config.js';

const pngResponse = () => new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { 'Content-Type': 'image/png' } });

describe('getQrPng (goQR)', () => {
  beforeEach(() => clearQrCache());
  afterEach(() => mock.restoreAll());

  test('resolves with PNG bytes and caches the result', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => pngResponse());
    const first = await getQrPng('LF-1A2B3C4D');
    const second = await getQrPng('LF-1A2B3C4D');
    assert.equal(first[0], 137);
    assert.equal(second, first);
    assert.equal(fetchMock.mock.callCount(), 1); // second call came from the cache
    assert.match(fetchMock.mock.calls[0].arguments[0], /data=LF-1A2B3C4D/);
  });

  test('rejects with a friendly 502 when the service is down', async () => {
    mock.method(globalThis, 'fetch', async () => {
      throw new TypeError('fetch failed');
    });
    await assert.rejects(getQrPng('LF-AAAAAAAA'), (err) => err.status === 502 && /could not be reached/.test(err.message));
  });

  test('rejects when the service answers with an error status', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('busy', { status: 429 }));
    await assert.rejects(getQrPng('LF-BBBBBBBB'), /returned 429/);
  });

  test('rejects empty text without calling the API', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => pngResponse());
    await assert.rejects(getQrPng(''), /required/);
    assert.equal(fetchMock.mock.callCount(), 0);
  });
});

describe('sendEmail (Brevo)', () => {
  afterEach(() => {
    mock.restoreAll();
    delete process.env.BREVO_API_KEY;
    delete process.env.EMAIL_FROM;
  });

  test('does not simulate email when the Brevo API key is missing', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => Response.json({ messageId: 'email_1' }));
    await assert.rejects(
      sendEmail({ to: 'a@example.com', subject: 'Hi', text: 'x' }),
      /BREVO_API_KEY must be configured/
    );
    assert.equal(emailIntegrationStatus(), 'misconfigured (set BREVO_API_KEY)');
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  test('calls the Brevo API with the configured sender when a key is set', async () => {
    process.env.BREVO_API_KEY = 'test-key';
    process.env.EMAIL_FROM = 'Lost and Found <verified@example.com>';
    const fetchMock = mock.method(globalThis, 'fetch', async () => Response.json({ messageId: 'email_1' }, { status: 201 }));
    const text = 'Body <script>&';
    const result = await sendEmail({ to: 'a@example.com', subject: 'Hi', text });
    const [url, options] = fetchMock.mock.calls[0].arguments;
    assert.equal(result.messageId, 'email_1');
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(options.headers['api-key'], 'test-key');
    assert.deepEqual(JSON.parse(options.body), {
      sender: { name: 'Lost and Found', email: 'verified@example.com' },
      to: [{ email: 'a@example.com' }],
      subject: 'Hi',
      htmlContent: '<div style="font-family:Arial,sans-serif;white-space:pre-wrap">Body &lt;script&gt;&amp;</div>',
      textContent: text
    });
  });

  test('sends provided HTML content with the plain-text alternative', async () => {
    process.env.BREVO_API_KEY = 'test-key';
    process.env.EMAIL_FROM = 'verified@example.com';
    const fetchMock = mock.method(globalThis, 'fetch', async () => Response.json({ messageId: 'email_2' }, { status: 201 }));
    await sendEmail({ to: 'a@example.com', subject: 'Hi', text: 'Plain link: https://example.com', html: '<a href="https://example.com">Open</a>' });
    const [, options] = fetchMock.mock.calls[0].arguments;
    const body = JSON.parse(options.body);
    assert.equal(body.htmlContent, '<a href="https://example.com">Open</a>');
    assert.equal(body.textContent, 'Plain link: https://example.com');
  });

  test('approval email includes a safe My Activities CTA and plain-text link', () => {
    const message = buildClaimApprovedEmail({
      claimant: { name: '<Ian>', email: 'ian@example.com' },
      item: { title: '<Wallet>' },
      claim: { claim_code: 'LF-1A2B3C4D' }
    }, 'https://campus.example/');
    assert.match(message.html, /href="https:\/\/campus\.example\/my-claims"/);
    assert.match(message.html, />Open My Activities<\/a>/);
    assert.match(message.html, /&lt;Ian&gt;/);
    assert.match(message.html, /&lt;Wallet&gt;/);
    assert.match(message.text, /LF-1A2B3C4D/);
    assert.match(message.text, /https:\/\/campus\.example\/my-claims/);
  });

  test('external referral appointment email includes readable time, office directions, contact, and My Activities link', () => {
    const claim = { claimant_name: 'Allen Reyes', claimant_email: 'allen@example.com' };
    const item = { title: 'Blue tumbler' };
    const referral = { id: 7, appointment_at: '2026-12-20T14:30' };
    const created = buildForensicReferralEmail({ claim, item, referral });
    const appointment = buildForensicAppointmentEmail({ claim, item, referral }, 'https://campus.example/');
    assert.equal(created.to, claim.claimant_email);
    assert.match(created.text, /FR-000007/);
    assert.match(created.text, /does not send case materials to an examiner/);
    assert.match(appointment.text, /December/);
    assert.match(appointment.text, /2:30 PM Philippine Time/);
    assert.doesNotMatch(appointment.text, /2026-12-20T14:30/);
    assert.match(appointment.text, /Please report to the PSU Lost and Found Office/);
    assert.match(appointment.text, /Pangasinan State University - Lingayen Campus/);
    assert.match(appointment.text, /campuslostnfound10@gmail\.com \| 09123456789/);
    assert.match(appointment.html, /href="https:\/\/campus\.example\/my-claims"/);
    assert.match(appointment.html, />Open My Activities<\/a>/);
    assert.match(appointment.text, /do not send fingerprint images or biometric data/i);
  });

  test('uses the public Render URL when APP_URL is unset', () => {
    const previousAppUrl = process.env.APP_URL;
    const previousRenderUrl = process.env.RENDER_EXTERNAL_URL;
    delete process.env.APP_URL;
    process.env.RENDER_EXTERNAL_URL = 'https://campus.example';
    try {
      assert.equal(config.appUrl, 'https://campus.example');
    } finally {
      if (previousAppUrl === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = previousAppUrl;
      if (previousRenderUrl === undefined) delete process.env.RENDER_EXTERNAL_URL;
      else process.env.RENDER_EXTERNAL_URL = previousRenderUrl;
    }
  });

  test('requires a sender when a Brevo key is configured', async () => {
    process.env.BREVO_API_KEY = 'test-key';
    const fetchMock = mock.method(globalThis, 'fetch', async () => Response.json({ messageId: 'email_1' }));
    await assert.rejects(sendEmail({ to: 'a@example.com', subject: 'Hi', text: 'x' }), /EMAIL_FROM/);
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  test('rejects when the Brevo API fails', async () => {
    process.env.BREVO_API_KEY = 'test-key';
    process.env.EMAIL_FROM = 'verified@example.com';
    mock.method(globalThis, 'fetch', async () => new Response('error', { status: 500 }));
    await assert.rejects(sendEmail({ to: 'a@example.com', subject: 'Hi', text: 'x' }), /Brevo API returned 500/);
  });

  test('rejects without a recipient', async () => {
    await assert.rejects(sendEmail({ subject: 'Hi' }), /recipient/);
  });
});
