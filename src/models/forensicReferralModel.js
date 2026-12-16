import { query, queryOne } from '../db/index.js';
import { nowIso } from '../utils/dates.js';

const parse = (row) => row && ({ ...row, claim_ids: JSON.parse(row.claim_ids) });

export async function createReferral({ itemId, claimIds, reason, requestedBy, externalCaseId }) {
  const now = nowIso();
  const row = await queryOne(
    `INSERT INTO forensic_referrals (item_id, claim_ids, reason, external_case_id, status, requested_by, updated_by, created_at, updated_at)
     VALUES ($1, $2, $3, $4, 'referred', $5, $5, $6, $6) RETURNING id`,
    [itemId, JSON.stringify(claimIds), reason, externalCaseId, requestedBy, now]
  );
  return findReferralById(row.id);
}

export async function listReferrals(itemId) {
  return (await query('SELECT * FROM forensic_referrals WHERE item_id = $1 ORDER BY id DESC', [itemId])).map(parse);
}

export async function listAllReferrals() {
  return (
    await query(
      `SELECT fr.*, i.title AS item_title
       FROM forensic_referrals fr
       JOIN items i ON i.id = fr.item_id
       ORDER BY fr.updated_at DESC, fr.id DESC`
    )
  ).map(parse);
}

export const findReferralById = async (id) => parse(await queryOne('SELECT * FROM forensic_referrals WHERE id = $1', [id]));
export const findActiveReferral = async (itemId) =>
  parse(await queryOne("SELECT * FROM forensic_referrals WHERE item_id = $1 AND status NOT IN ('closed', 'cancelled') ORDER BY id DESC LIMIT 1", [itemId]));

export async function updateReferral(id, {
  externalCaseId,
  appointmentAt,
  itemHandoffAt,
  handoffRecipient,
  itemHandoffBy,
  finding,
  findingClaimId,
  reportReference,
  examinerNotes,
  status,
  cancelReason,
  updatedBy
}) {
  const now = nowIso();
  await query(
    `UPDATE forensic_referrals
     SET external_case_id = COALESCE($2, external_case_id),
         appointment_at = COALESCE($3, appointment_at),
         item_handoff_at = COALESCE($4, item_handoff_at),
     handoff_recipient = COALESCE($5, handoff_recipient),
     item_handoff_by = COALESCE($6, item_handoff_by),
     finding = COALESCE($7, finding),
     finding_claim_id = COALESCE($8, finding_claim_id),
     report_reference = COALESCE($9, report_reference),
     examiner_notes = COALESCE($10, examiner_notes),
     status = $11,
     cancel_reason = COALESCE($12, cancel_reason),
     updated_by = $13,
     updated_at = $14
     WHERE id = $1`,
    [id, externalCaseId, appointmentAt, itemHandoffAt, handoffRecipient, itemHandoffBy, finding, findingClaimId, reportReference, examinerNotes, status, cancelReason, updatedBy, now]
  );
  return findReferralById(id);
}

export async function updateCalendarSync(id, { eventId, status, error = null, syncedAt = null }) {
  await query(
    `UPDATE forensic_referrals
     SET google_calendar_event_id = $2,
         calendar_sync_status = $3,
         calendar_sync_error = $4,
         calendar_synced_at = $5
     WHERE id = $1`,
    [id, eventId, status, error, syncedAt]
  );
  return findReferralById(id);
}

export async function finishReferral(id, status, updatedBy, cancelReason = null) {
  const now = nowIso();
  await query(
    `UPDATE forensic_referrals SET status = $1, cancel_reason = COALESCE($2, cancel_reason), updated_by = $3, updated_at = $4
     WHERE id = $5`,
    [status, cancelReason, updatedBy, now, id]
  );
  return findReferralById(id);
}
