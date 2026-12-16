import { listCategories, listLocations } from '../models/lookupModel.js';
import { ITEM_STATUSES } from '../services/itemStatus.js';
import { isCloudinaryEnabled } from '../services/photoStorage.js';
import { emailIntegrationStatus } from '../services/email.js';
import { googleCalendarConfigStatus } from '../services/googleCalendar.js';
import { dialect } from '../db/index.js';

export const getCategories = async (req, res) => res.json({ categories: await listCategories() });
export const getLocations = async (req, res) => res.json({ locations: await listLocations() });
export const getStatuses = (req, res) =>
  res.json({ statuses: Object.entries(ITEM_STATUSES).map(([value, label]) => ({ value, label })) });

export function getSystemStatus(req, res) {
  res.json({
    status: 'ok',
    database: dialect() === 'pg' ? 'PostgreSQL' : 'SQLite',
    integrations: {
      qr: { provider: 'goQR (api.qrserver.com)', status: 'live' },
      photos: { provider: 'Cloudinary', status: isCloudinaryEnabled() ? 'live' : 'inactive (saving to local uploads folder)' },
      email: { provider: 'Brevo', status: emailIntegrationStatus() },
      calendar: { provider: 'Google Calendar', ...googleCalendarConfigStatus() }
    }
  });
}
