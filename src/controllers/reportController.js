import fs from 'node:fs/promises';
import path from 'node:path';
import { listItemsByStatuses, countItemsByStatus } from '../models/itemModel.js';
import { countClaimsByStatus } from '../models/claimModel.js';
import { countUsersByRole } from '../models/userModel.js';
import { buildAgingReport } from '../services/aging.js';
import { UNCLAIMED_STATUSES } from '../services/itemStatus.js';
import { toCsv } from '../utils/csv.js';
import { isoDateOnly } from '../utils/dates.js';
import { config } from '../config.js';

const CSV_COLUMNS = [
  { key: 'id', label: 'Item ID' },
  { key: 'title', label: 'Title' },
  { key: 'category', label: 'Category' },
  { key: 'location', label: 'Location found' },
  { key: 'date_found', label: 'Date found' },
  { key: 'status', label: 'Status' },
  { key: 'age_days', label: 'Age (days)' },
  { key: 'bucket', label: 'Age group' },
  { key: 'eligible_for_donation', label: 'Eligible for donation' }
];

// GET /api/reports/aging[?format=csv] (staff)
export async function agingReport(req, res) {
  const items = await listItemsByStatuses(UNCLAIMED_STATUSES);
  const report = buildAgingReport(items.map(({ private_details, private_answers, ...rest }) => rest));

  if (req.query.format !== 'csv') return res.json(report);

  // Save a copy in exports/ (built-in fs and path), then send it as a download.
  const fileName = `aging-report-${isoDateOnly(new Date())}.csv`;
  const filePath = path.join(config.exportDir, fileName);
  await fs.mkdir(config.exportDir, { recursive: true });
  await fs.writeFile(filePath, toCsv(report.items, CSV_COLUMNS));
  res.download(filePath, fileName);
}

// GET /api/reports/summary (staff)
export async function summary(req, res) {
  const [items, claims, users] = await Promise.all([countItemsByStatus(), countClaimsByStatus(), countUsersByRole()]);
  res.json({ items, claims, users });
}
