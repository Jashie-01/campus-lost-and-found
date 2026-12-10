// Unclaimed-item aging report: groups items by how long they have been in the office.
import { daysBetween } from '../utils/dates.js';

export const AGING_BUCKETS = [
  { label: '0-30 days', min: 0, max: 30 },
  { label: '31-60 days', min: 31, max: 60 },
  { label: '61-90 days', min: 61, max: 90 },
  { label: 'Over 90 days', min: 91, max: Infinity }
];

export const DONATION_AFTER_DAYS = 90;

// Synchronous helper: pure computation, no I/O, so it is fine to call inside a request.
export function agingBucket(days) {
  if (!Number.isInteger(days) || days < 0) throw new RangeError('days must be a whole number 0 or more');
  return AGING_BUCKETS.find((b) => days >= b.min && days <= b.max).label;
}

export function buildAgingReport(items, now = new Date()) {
  const rows = items
    .map((item) => {
      const ageDays = daysBetween(item.date_found, now);
      return { ...item, age_days: ageDays, bucket: agingBucket(ageDays), eligible_for_donation: ageDays > DONATION_AFTER_DAYS };
    })
    .sort((a, b) => b.age_days - a.age_days);

  const buckets = Object.fromEntries(AGING_BUCKETS.map((b) => [b.label, 0]));
  rows.forEach((row) => {
    buckets[row.bucket] += 1;
  });

  const totalDays = rows.reduce((sum, row) => sum + row.age_days, 0);
  return {
    generated_at: new Date(now).toISOString(),
    total: rows.length,
    average_age_days: rows.length ? Math.round(totalDays / rows.length) : 0,
    eligible_for_donation: rows.filter((r) => r.eligible_for_donation).length,
    buckets,
    items: rows
  };
}
