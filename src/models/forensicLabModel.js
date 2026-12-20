import { query, queryOne } from '../db/index.js';
import { nowIso } from '../utils/dates.js';

// ----- captured (fake) fingerprints; deleted after the decision -----
export async function saveFingerprint(itemId, userId, template, templateId, capturedBy) {
  await query('DELETE FROM lab_fingerprints WHERE item_id = $1 AND user_id = $2', [itemId, userId]);
  const now = nowIso();
  return queryOne(
    'INSERT INTO lab_fingerprints (item_id, user_id, template, template_id, captured_by, consent_at, created_at) VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING template_id, created_at',
    [itemId, userId, JSON.stringify(template), templateId, capturedBy, now]
  );
}

export async function findFingerprints(itemId, userIds) {
  if (userIds.length === 0) return new Map();
  const placeholders = userIds.map((_, i) => `$${i + 2}`).join(', ');
  const rows = await query(`SELECT user_id, template, template_id FROM lab_fingerprints WHERE item_id = $1 AND user_id IN (${placeholders})`, [itemId, ...userIds]);
  return new Map(rows.map((r) => [r.user_id, { template: JSON.parse(r.template), template_id: r.template_id }]));
}

export const deleteFingerprints = (itemId, userIds) =>
  userIds.length ? query(`DELETE FROM lab_fingerprints WHERE item_id = $1 AND user_id IN (${userIds.map((_, i) => `$${i + 2}`).join(', ')})`, [itemId, ...userIds]) : Promise.resolve([]);

// ----- the item's preset (demo) touch history -----
export async function getTouchProfile(itemId) {
  const row = await queryOne('SELECT lab_touch_profile FROM items WHERE id = $1', [itemId]);
  return row?.lab_touch_profile ? JSON.parse(row.lab_touch_profile) : null;
}

// ----- examinations -----
export async function saveExamination(itemId, performedBy, seed, summary) {
  await query(
    'INSERT INTO lab_examinations (item_id, performed_by, seed, verdict, leader_claim_id, summary, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [itemId, performedBy, seed, summary.verdict, summary.leader_claim_id, JSON.stringify(summary), nowIso()]
  );
  return findLatestExamination(itemId);
}

export async function findLatestExamination(itemId) {
  const row = await queryOne('SELECT * FROM lab_examinations WHERE item_id = $1 ORDER BY id DESC LIMIT 1', [itemId]);
  return row ? { ...JSON.parse(row.summary), id: row.id, seed: row.seed, performed_by: row.performed_by, created_at: row.created_at } : null;
}

export const deleteExaminations = (itemId) => query('DELETE FROM lab_examinations WHERE item_id = $1', [itemId]);
