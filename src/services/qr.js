// External API: goQR (api.qrserver.com). Free, no key. Called from the server, cached, 5-second timeout.
import { HttpError } from '../utils/httpError.js';

const QR_ENDPOINT = 'https://api.qrserver.com/v1/create-qr-code/';
const cache = new Map();
const MAX_CACHE = 200;

export const clearQrCache = () => cache.clear();

export async function getQrPng(text) {
  if (typeof text !== 'string' || text.trim() === '') throw new HttpError(400, 'QR text is required.');
  if (cache.has(text)) return cache.get(text);

  const url = `${QR_ENDPOINT}?size=240x240&margin=8&data=${encodeURIComponent(text)}`;
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  } catch (err) {
    const reason = err.name === 'TimeoutError' ? 'timed out' : 'could not be reached';
    throw new HttpError(502, `The QR code service ${reason}. Show your claim code to staff instead.`);
  }
  if (!response.ok) {
    throw new HttpError(502, `The QR code service returned ${response.status}. Show your claim code to staff instead.`);
  }

  const png = Buffer.from(await response.arrayBuffer());
  cache.set(text, png);
  if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value); // drop the oldest entry
  return png;
}
