import { query, queryOne } from '../db/index.js';
import { nowIso } from '../utils/dates.js';

export async function getSimulatedTouchProfile(itemId) {
  const row = await queryOne('SELECT sim_touch_profile FROM items WHERE id = $1', [itemId]);
  return row?.sim_touch_profile ? JSON.parse(row.sim_touch_profile) : null;
}

export async function saveResult(itemId, performedBy, claimIds, summary) {
  const row = await queryOne(
    `INSERT INTO forensic_results (item_id, performed_by, claim_ids, summary, created_at)
     VALUES ($1, $2, $3, $4, $5) RETURNING id, created_at`,
    [itemId, performedBy, JSON.stringify(claimIds), JSON.stringify(summary), nowIso()]
  );
  return { ...summary, id: row.id, claim_ids: claimIds, created_at: row.created_at, performed_by: performedBy };
}

export async function findLatestResult(itemId) {
  const row = await queryOne('SELECT * FROM forensic_results WHERE item_id = $1 ORDER BY id DESC LIMIT 1', [itemId]);
  return row
    ? {
        ...JSON.parse(row.summary),
        id: row.id,
        claim_ids: JSON.parse(row.claim_ids),
        created_at: row.created_at,
        performed_by: row.performed_by
      }
    : null;
}
