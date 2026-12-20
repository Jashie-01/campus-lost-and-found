import * as Claims from '../models/claimModel.js';
import { findItemById, setItemStatus } from '../models/itemModel.js';
import { findCategory } from '../models/lookupModel.js';
import { findUserById } from '../models/userModel.js';
import { logActivity } from '../models/activityModel.js';
import { validateClaimInput, validateDecision } from '../services/validation.js';
import { scoreClaim, scoreLabel } from '../services/claimMatching.js';
import { generateClaimCode, isClaimCodeFormat } from '../services/claimCode.js';
import { CLAIMABLE_STATUSES } from '../services/itemStatus.js';
import { claimEvents } from '../services/events.js';
import { getQrPng } from '../services/qr.js';
import { isStaff } from '../middleware/auth.js';
import { config } from '../config.js';
import { activeExamination, discardFingerprints } from '../services/forensicLab.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/httpError.js';
import { parseId, withoutKeys } from './helpers.js';

// Claimants never see the score, so they cannot tune their answers to it.
const forClaimant = (claim) => withoutKeys(claim, ['match_score']);

async function loadClaimFor(user, id) {
  const claim = await Claims.findClaimById(id);
  if (!claim) throw notFound('Claim not found.');
  if (!isStaff(user) && claim.claimant_id !== user.id) throw notFound('Claim not found.');
  return claim;
}

// If no pending claims remain on an item, it goes back to plain custody.
async function releasePendingHold(itemId) {
  const item = await findItemById(itemId);
  if (item?.status === 'claim_pending' && (await Claims.countPendingForItem(itemId)) === 0) {
    await setItemStatus(itemId, 'in_custody');
  }
}

// POST /api/items/:id/claims (student, faculty)
export async function createClaim(req, res) {
  const itemId = parseId(req.params.id, 'item id');
  const item = await findItemById(itemId);
  if (!item) throw notFound('Item not found.');
  if (!CLAIMABLE_STATUSES.includes(item.status)) throw conflict('This item cannot be claimed right now.');
  if (item.reported_by === req.user.id) throw conflict('You reported this item, so you cannot claim it.');
  if (await Claims.findActiveClaim(itemId, req.user.id)) throw conflict('You already have an active claim for this item.');
  if ((await Claims.countPendingByClaimant(req.user.id)) >= config.maxPendingClaimsPerUser) {
    throw conflict(`You can have at most ${config.maxPendingClaimsPerUser} pending claims at a time.`);
  }

  const category = await findCategory(item.category_id);
  const input = validateClaimInput(req.body, category.questions);
  const { score } = scoreClaim(input.answers, item.private_answers, item.private_details);

  const claim = await Claims.createClaim({ itemId, claimantId: req.user.id, ...input, matchScore: score });
  if (item.status === 'in_custody') await setItemStatus(itemId, 'claim_pending');
  await logActivity(itemId, req.user.id, 'claim_submitted', `Claim #${claim.id}`);
  res.status(201).json({ claim: forClaimant(claim) });
}

// GET /api/claims?status=
export async function listClaims(req, res) {
  const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
  if (isStaff(req.user)) return res.json({ claims: await Claims.listClaims({ status }) });
  const claims = await Claims.listClaims({ claimantId: req.user.id, status });
  res.json({ claims: claims.map(forClaimant) });
}

// GET /api/claims/:id
export async function getClaim(req, res) {
  const claim = await loadClaimFor(req.user, parseId(req.params.id, 'claim id'));
  if (!isStaff(req.user)) return res.json({ claim: forClaimant(claim) });

  const item = await findItemById(claim.item_id);
  const match = scoreClaim(claim.answers, item.private_answers, item.private_details);
  res.json({ claim, item, match: { ...match, label: scoreLabel(match.score) } });
}

// PATCH /api/claims/:id/decision (staff) body: { decision: "approve" | "reject", notes }
export async function decideClaim(req, res) {
  const id = parseId(req.params.id, 'claim id');
  const { decision, notes } = validateDecision(req.body);
  const claim = await Claims.findClaimById(id);
  if (!claim) throw notFound('Claim not found.');
  if (claim.status !== 'pending') throw conflict(`This claim is already ${claim.status}.`);
  const exam = await activeExamination(claim.item_id);
  const override = decision === 'approve' && exam?.verdict === 'strong' && exam.leader_claim_id !== id;
  if (override && (notes ?? '').length < 10) {
    throw badRequest('The simulated fingerprint examination favours another claimant. Write a reason (10+ characters) to approve this claim anyway.');
  }
  const claimantIds = (await Claims.listClaims({ itemId: claim.item_id })).map((entry) => entry.claimant_id);

  const item = await findItemById(claim.item_id);
  const claimant = await findUserById(claim.claimant_id);
  let updated;

  if (decision === 'approve') {
    updated = await Claims.updateClaimStatus(id, { status: 'approved', claimCode: generateClaimCode(), decidedBy: req.user.id, notes });
    await Claims.rejectOtherPending(claim.item_id, id, req.user.id);
    await setItemStatus(claim.item_id, 'awaiting_pickup');
    await logActivity(claim.item_id, req.user.id, 'claim_approved', override ? `Claim #${id} approved against the simulated fingerprint ranking: ${notes}` : `Claim #${id} approved`);
    await discardFingerprints(claim.item_id, claimantIds);
    claimEvents.emit('claim:approved', { claim: updated, item, claimant });
  } else {
    updated = await Claims.updateClaimStatus(id, { status: 'rejected', decidedBy: req.user.id, notes });
    await releasePendingHold(claim.item_id);
    await discardFingerprints(claim.item_id, [claim.claimant_id]);
    await logActivity(claim.item_id, req.user.id, 'claim_rejected', `Claim #${id}: ${notes}`);
    claimEvents.emit('claim:rejected', { claim: updated, item, claimant, notes });
  }
  res.json({ claim: updated });
}

// POST /api/claims/release (staff) body: { claimCode }
export async function releaseByCode(req, res) {
  const code = typeof req.body?.claimCode === 'string' ? req.body.claimCode.trim().toUpperCase() : '';
  if (!isClaimCodeFormat(code)) throw badRequest('Enter a claim code like LF-1A2B3C4D.');
  const claim = await Claims.findClaimByCode(code);
  if (!claim) throw notFound('No claim has this code.');
  if (claim.status !== 'approved') throw conflict(`This claim is ${claim.status}, not approved for pickup.`);

  const updated = await Claims.updateClaimStatus(claim.id, { status: 'completed' });
  await setItemStatus(claim.item_id, 'released');
  await logActivity(claim.item_id, req.user.id, 'released', `Released to ${claim.claimant_name} (code ${code})`);
  res.json({ claim: updated });
}

// DELETE /api/claims/:id (claimant withdraws a pending claim)
export async function withdrawClaim(req, res) {
  const id = parseId(req.params.id, 'claim id');
  const claim = await Claims.findClaimById(id);
  if (!claim || claim.claimant_id !== req.user.id) throw notFound('Claim not found.');
  if (claim.status !== 'pending') throw conflict('Only pending claims can be withdrawn.');
  await Claims.updateClaimStatus(id, { status: 'withdrawn' });
  await releasePendingHold(claim.item_id);
  await logActivity(claim.item_id, req.user.id, 'claim_withdrawn', `Claim #${id}`);
  await discardFingerprints(claim.item_id, [claim.claimant_id]);
  res.status(204).end();
}

// GET /api/claims/:id/qr: PNG of the claim code (from goQR)
export async function getClaimQr(req, res) {
  const claim = await loadClaimFor(req.user, parseId(req.params.id, 'claim id'));
  if (claim.status !== 'approved' || !claim.claim_code) throw forbidden('A QR code is only available for approved claims.');
  const png = await getQrPng(claim.claim_code);
  res.set('Cache-Control', 'private, max-age=86400').type('png').send(png);
}
