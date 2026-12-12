// Central place for settings. Getters read process.env when used (not when imported),
// so values from .env are seen even if this file was imported before .env was loaded.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = (name, fallback = '') => process.env[name] || fallback;

export const config = {
  get port() {
    return Number(env('PORT')) || 3000;
  },
  get isProduction() {
    return env('NODE_ENV') === 'production';
  },
  get jwtSecret() {
    return env('JWT_SECRET', 'dev-only-secret-change-me');
  },
  get databaseUrl() {
    return env('DATABASE_URL');
  },
  get sqliteFile() {
    return env('SQLITE_FILE', path.join(ROOT_DIR, 'data', 'lostfound.db'));
  },
  get appUrl() {
    return env('APP_URL', `http://localhost:${this.port}`);
  },
  get cloudinary() {
    return { cloudName: env('CLOUDINARY_CLOUD_NAME'), apiKey: env('CLOUDINARY_API_KEY'), apiSecret: env('CLOUDINARY_API_SECRET') };
  },
  get resend() {
    return { apiKey: env('RESEND_API_KEY'), from: env('EMAIL_FROM', 'Lost and Found <onboarding@resend.dev>') };
  },
  publicDir: path.join(ROOT_DIR, 'public'),
  uploadDir: path.join(ROOT_DIR, 'public', 'uploads'),
  logDir: path.join(ROOT_DIR, 'logs'),
  exportDir: path.join(ROOT_DIR, 'exports'),
  maxPendingClaimsPerUser: 3
};
