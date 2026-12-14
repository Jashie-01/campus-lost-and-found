// External calls are mocked so the tests never need the internet.
import { describe, test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getQrPng, clearQrCache } from '../src/services/qr.js';
import { sendEmail } from '../src/services/email.js';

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
