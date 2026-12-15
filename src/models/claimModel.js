import { query, queryOne } from '../db/index.js';
import { nowIso } from '../utils/dates.js';

const SELECT_CLAIM = `
  SELECT cl.id, cl.item_id, cl.claimant_id, cl.answers, cl.lost_details, cl.match_score, cl.status,
         cl.claim_code, cl.sim_scan_requested_at, cl.sim_scan_at, cl.decided_by, cl.decided_at, cl.decision_notes, cl.created_at, cl.updated_at,
         i.title AS item_title, i.status AS item_status, i.photo_url AS item_photo_url,
         u.name AS claimant_name, u.email AS claimant_email, u.role AS claimant_role, u.id_number AS claimant_id_number,
         d.name AS decided_by_name
  FROM claims cl
  JOIN items i ON i.id = cl.item_id
  JOIN users u ON u.id = cl.claimant_id
  LEFT JOIN users d ON d.id = cl.decided_by`;

const parse = (row) => row && { ...row, answers: JSON.parse(row.answers) };

export async function listClaims({ claimantId, status, itemId } = {}) {
  const where = [];
  const params = [];
  if (claimantId) where.push(`cl.claimant_id = $${params.push(claimantId)}`);
  if (status) where.push(`cl.status = $${params.push(status)}`);
  if (itemId) where.push(`cl.item_id = $${params.push(itemId)}`);
  const sql = `${SELECT_CLAIM} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY cl.created_at DESC, cl.id DESC`;
  return (await query(sql, params)).map(parse);
}

export const findClaimById = async (id) => parse(await queryOne(`${SELECT_CLAIM} WHERE cl.id = $1`, [id]));
export const findClaimByCode = async (code) => parse(await queryOne(`${SELECT_CLAIM} WHERE cl.claim_code = $1`, [code]));

export const findActiveClaim = (itemId, claimantId) =>
  queryOne(
    `SELECT id, status FROM claims WHERE item_id = $1 AND claimant_id = $2 AND status IN ('pending', 'approved')`,
    [itemId, claimantId]
  );

export async function countPendingByClaimant(claimantId) {
  const row = await queryOne(`SELECT CAST(COUNT(*) AS INTEGER) AS total FROM claims WHERE claimant_id = $1 AND status = 'pending'`, [claimantId]);
  return Number(row.total);
}

export async function countPendingForItem(itemId) {
  const row = await queryOne(`SELECT CAST(COUNT(*) AS INTEGER) AS total FROM claims WHERE item_id = $1 AND status = 'pending'`, [itemId]);
  return Number(row.total);
}

export async function createClaim({ itemId, claimantId, answers, lostDetails, matchScore, createdAt }) {
  const when = createdAt ?? nowIso();
  const row = await queryOne(
    `INSERT INTO claims (item_id, claimant_id, answers, lost_details, match_score, status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7) RETURNING id`,
    [itemId, claimantId, JSON.stringify(answers), lostDetails, matchScore, when, when]
  );
  return findClaimById(row.id);
}

export async function updateClaimStatus(id, { status, claimCode = null, decidedBy = null, notes = null }) {
  const now = nowIso();
  await query(
    `UPDATE claims SET status = $1, claim_code = COALESCE($2, claim_code), decided_by = COALESCE($3, decided_by),
            decided_at = CASE WHEN $3 IS NULL THEN decided_at ELSE $4 END,
            decision_notes = COALESCE($5, decision_notes), updated_at = $4
     WHERE id = $6`,
    [status, claimCode, decidedBy, now, notes, id]
  );
  return findClaimById(id);
}

// When one claim is approved, the other pending claims on the same item are closed.
export const rejectOtherPending = (itemId, exceptId, decidedBy) =>
  query(
    `UPDATE claims SET status = 'rejected', decided_by = $1, decided_at = $2, updated_at = $2,
            decision_notes = 'Another claim for this item was approved.'
     WHERE item_id = $3 AND id <> $4 AND status = 'pending'`,
    [decidedBy, nowIso(), itemId, exceptId]
  );

export async function countClaimsByStatus() {
  const rows = await query('SELECT status, CAST(COUNT(*) AS INTEGER) AS total FROM claims GROUP BY status');
  return Object.fromEntries(rows.map((r) => [r.status, Number(r.total)]));
}

export const requestSimulatedScans = (itemId, claimIds) => {
  const placeholders = claimIds.map((_, index) => `$${index + 3}`).join(', ');
  const now = nowIso();
  return query(
    `UPDATE claims
     SET sim_scan_requested_at = CASE WHEN id IN (${placeholders}) THEN $1 ELSE NULL END,
         sim_scan_at = CASE WHEN id IN (${placeholders}) THEN sim_scan_at ELSE NULL END,
         updated_at = $1
     WHERE item_id = $2 AND status = 'pending'`,
    [now, itemId, ...claimIds]
  );
};

export async function recordSimulatedScan(claimId) {
  const now = nowIso();
  const row = await queryOne(
    `UPDATE claims SET sim_scan_at = COALESCE(sim_scan_at, $1), updated_at = $1
     WHERE id = $2 AND status = 'pending' AND sim_scan_requested_at IS NOT NULL
     RETURNING sim_scan_at`,
    [now, claimId]
  );
  return row?.sim_scan_at ?? null;
}
