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

describe('sendEmail (Resend)', () => {
  afterEach(() => {
    mock.restoreAll();
    delete process.env.RESEND_API_KEY;
  });

  test('calls the Resend API when a key is set', async () => {
    process.env.RESEND_API_KEY = 'test-key';
    const fetchMock = mock.method(globalThis, 'fetch', async () => Response.json({ id: 'email_1' }));
    const result = await sendEmail({ to: 'a@example.com', subject: 'Hi', text: 'Body' });
    assert.equal(result.id, 'email_1');
    assert.equal(fetchMock.mock.calls[0].arguments[1].headers.Authorization, 'Bearer test-key');
  });

  test('rejects when the email API fails', async () => {
    process.env.RESEND_API_KEY = 'test-key';
    mock.method(globalThis, 'fetch', async () => new Response('error', { status: 500 }));
    await assert.rejects(sendEmail({ to: 'a@example.com', subject: 'Hi', text: 'x' }), /500/);
  });

  test('rejects without a recipient', async () => {
    await assert.rejects(sendEmail({ subject: 'Hi' }), /recipient/);
  });
});
