import { query, queryOne } from '../db/index.js';
import { nowIso } from '../utils/dates.js';

const SELECT_ITEM = `
  SELECT i.id, i.title, i.description, i.date_found, i.photo_url, i.private_details, i.private_answers, i.status,
         i.reported_by, i.released_at, i.created_at, i.updated_at,
         i.category_id, c.name AS category, i.location_id, i.location_details,
         CASE WHEN i.location_details IS NOT NULL AND i.location_details <> ''
              THEN l.name || ': ' || i.location_details ELSE l.name END AS location,
         u.name AS reported_by_name
  FROM items i
  JOIN categories c ON c.id = i.category_id
  JOIN locations l ON l.id = i.location_id
  LEFT JOIN users u ON u.id = i.reported_by`;
const parseItem = (item) => item && { ...item, private_answers: item.private_answers ? JSON.parse(item.private_answers) : [] };

// Builds the WHERE clause for search and filters. Returns SQL text plus its parameter list.
function buildFilters({ q, categoryId, locationId, statuses, from, to, reportedBy }) {
  const where = [];
  const params = [];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`;
  };
  if (q) {
    const p = add(`%${q.toLowerCase()}%`);
    where.push(`(LOWER(i.title) LIKE ${p} OR LOWER(i.description) LIKE ${p} OR LOWER(c.name) LIKE ${p} OR LOWER(i.location_details) LIKE ${p})`);
  }
  if (categoryId) where.push(`i.category_id = ${add(categoryId)}`);
  if (locationId) where.push(`i.location_id = ${add(locationId)}`);
  if (statuses?.length) where.push(`i.status IN (${statuses.map((s) => add(s)).join(', ')})`);
  if (from) where.push(`i.date_found >= ${add(from)}`);
  if (to) where.push(`i.date_found <= ${add(`${to}T23:59:59.999Z`)}`);
  if (reportedBy) where.push(`i.reported_by = ${add(reportedBy)}`);
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export async function listItems(filters = {}, { limit = 12, offset = 0 } = {}) {
  const { sql, params } = buildFilters(filters);
  const countRow = await queryOne(
    `SELECT CAST(COUNT(*) AS INTEGER) AS total FROM items i JOIN categories c ON c.id = i.category_id ${sql}`,
    params
  );
  const rows = await query(
    `${SELECT_ITEM} ${sql} ORDER BY i.date_found DESC, i.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );
  return { total: Number(countRow.total), rows: rows.map(parseItem) };
}

export const findItemById = async (id) => parseItem(await queryOne(`${SELECT_ITEM} WHERE i.id = $1`, [id]));

export async function createItem(data) {
  const now = nowIso();
  const row = await queryOne(
    `INSERT INTO items (title, description, category_id, location_id, location_details, date_found, photo_url, private_details, private_answers,
                        status, reported_by, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
    [
      data.title,
      data.description,
      data.categoryId,
      data.locationId,
      data.locationDetails,
      data.dateFound,
      data.photoUrl ?? null,
      data.privateDetails ?? null,
      JSON.stringify(data.privateAnswers ?? []),
      data.status,
      data.reportedBy ?? null,
      data.createdAt ?? now,
      data.createdAt ?? now
    ]
  );
  return findItemById(row.id);
}

export async function updateItem(id, data) {
  await query(
    `UPDATE items SET title = $1, description = $2, category_id = $3, location_id = $4, location_details = $5, date_found = $6,
            private_details = $7, private_answers = COALESCE($8, private_answers),
            photo_url = COALESCE($9, photo_url), updated_at = $10
     WHERE id = $11`,
    [
      data.title,
      data.description,
      data.categoryId,
      data.locationId,
      data.locationDetails,
      data.dateFound,
      data.privateDetails,
      data.privateAnswers == null ? null : JSON.stringify(data.privateAnswers),
      data.photoUrl ?? null,
      nowIso(),
      id
    ]
  );
  return findItemById(id);
}

export async function setItemStatus(id, status) {
  const releasedAt = status === 'released' ? nowIso() : null;
  await query('UPDATE items SET status = $1, released_at = COALESCE($2, released_at), updated_at = $3 WHERE id = $4', [
    status,
    releasedAt,
    nowIso(),
    id
  ]);
  return findItemById(id);
}

export const deleteItem = (id) => query('DELETE FROM items WHERE id = $1', [id]);

export const listItemsByStatuses = (statuses) =>
  query(`${SELECT_ITEM} WHERE i.status IN (${statuses.map((_, i) => `$${i + 1}`).join(', ')})`, statuses).then((rows) => rows.map(parseItem));

export async function countItemsByStatus() {
  const rows = await query('SELECT status, CAST(COUNT(*) AS INTEGER) AS total FROM items GROUP BY status');
  return Object.fromEntries(rows.map((r) => [r.status, Number(r.total)]));
}
