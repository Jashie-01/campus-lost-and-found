// Item photos. Uses the Cloudinary free tier when keys are set; otherwise saves to public/uploads (fs).
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { HttpError } from '../utils/httpError.js';

export const isCloudinaryEnabled = () =>
  Boolean(config.cloudinary.cloudName && config.cloudinary.apiKey && config.cloudinary.apiSecret);

const EXTENSIONS = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

async function uploadToCloudinary(file) {
  const { cloudName, apiKey, apiSecret } = config.cloudinary;
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = 'campus-lost-and-found';
  // Cloudinary signs requests with SHA-1 of the sorted params plus the secret.
  const signature = crypto.createHash('sha1').update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`).digest('hex');

  const form = new FormData();
  form.append('file', new Blob([file.buffer], { type: file.mimetype }), file.originalname || 'photo');
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('signature', signature);

  let response;
  try {
    response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw new HttpError(502, 'The photo service is not responding. Try again, or save the item without a photo.');
  }
  if (!response.ok) throw new HttpError(502, `The photo service returned ${response.status}. Try again later.`);
  const data = await response.json();
  return data.secure_url;
}

async function saveLocally(file) {
  await fs.mkdir(config.uploadDir, { recursive: true });
  const name = `${crypto.randomUUID()}${EXTENSIONS[file.mimetype] || '.jpg'}`;
  await fs.writeFile(path.join(config.uploadDir, name), file.buffer);
  return `/uploads/${name}`;
}

// Returns the public URL of the saved photo, or null when there is no file.
export async function savePhoto(file) {
  if (!file) return null;
  return isCloudinaryEnabled() ? uploadToCloudinary(file) : saveLocally(file);
}
