// Date helpers. Dates are stored as ISO strings in the database.
export const nowIso = () => new Date().toISOString();

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Whole days between two dates (ISO strings or Date objects). Never negative.
export function daysBetween(from, to = new Date()) {
  const start = new Date(from);
  const end = new Date(to);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new Error('Invalid date');
  return Math.max(0, Math.floor((end - start) / MS_PER_DAY));
}

export const isoDateOnly = (date) => new Date(date).toISOString().slice(0, 10);

export const daysAgoIso = (days, base = new Date()) => new Date(base.getTime() - days * MS_PER_DAY).toISOString();
