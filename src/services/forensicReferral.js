import * as Claims from '../models/claimModel.js';
import { findItemById } from '../models/itemModel.js';
import * as Referrals from '../models/forensicReferralModel.js';
import { logActivity } from '../models/activityModel.js';
import { cancelReferralCalendar } from './referralCalendarSync.js';
import { detectTie } from './forensics.js';
import { badRequest, conflict, notFound } from '../utils/httpError.js';

const FINDINGS = ['associated', 'excluded', 'inconclusive', 'not_suitable', 'no_usable_prints'];
const CLOSED_STATUSES = ['closed', 'cancelled'];

const text = (value) => (typeof value === 'string' ? value.trim() : '');

function validateCreateInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw badRequest('Referral details must be an object.');
  if (Object.keys(body).some((key) => !['reason', 'externalCaseId'].includes(key))) throw badRequest('Referral details contain an unknown field.');
  const reason = text(body?.reason);
  const externalCaseId = text(body?.externalCaseId);
  if (reason.length < 5 || reason.length > 500) throw badRequest('Explain why an external examination referral is appropriate (5 to 500 characters).');
  if (externalCaseId.length > 100) throw badRequest('External case reference must be 100 characters or fewer.');
  return { reason, externalCaseId: externalCaseId || null };
}

function validateUpdateInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw badRequest('Referral update must be an object.');
  const allowed = ['externalCaseId', 'appointmentAt', 'itemHandoff', 'handoffRecipient', 'finding', 'findingClaimId', 'reportReference', 'examinerNotes', 'cancel', 'cancelReason'];
  if (Object.keys(body).some((key) => !allowed.includes(key))) throw badRequest('Referral update contains an unknown field.');

  const input = {};
  if (Object.hasOwn(body, 'externalCaseId')) {
    const value = text(body.externalCaseId);
    if (!value || value.length > 100) throw badRequest('Enter an external case reference of 1 to 100 characters.');
    input.externalCaseId = value;
  }
  if (Object.hasOwn(body, 'appointmentAt')) {
    const value = text(body.appointmentAt);
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
    if (!match) throw badRequest('Enter a valid appointment date and time.');
    const [, year, month, day, hour, minute] = match.map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      Number.isNaN(date.getTime()) ||
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day ||
      hour > 23 ||
      minute > 59
    ) {
      throw badRequest('Enter a valid appointment date and time.');
    }
    input.appointmentAt = value;
  }
  if (Object.hasOwn(body, 'itemHandoff')) {
    if (body.itemHandoff !== true) throw badRequest('Confirm the item handoff by setting itemHandoff to true.');
    input.itemHandoff = true;
  }
  if (Object.hasOwn(body, 'handoffRecipient')) {
    const value = text(body.handoffRecipient);
    if (value.length < 2 || value.length > 160) throw badRequest('Enter the examiner or laboratory receiving the item (2 to 160 characters).');
    input.handoffRecipient = value;
  }
  if (Object.hasOwn(body, 'finding')) {
    if (!FINDINGS.includes(body.finding)) throw badRequest('Choose a valid examiner finding.');
    input.finding = body.finding;
  }
  if (Object.hasOwn(body, 'findingClaimId')) {
    const value = Number(body.findingClaimId);
    if (!Number.isInteger(value) || value <= 0) throw badRequest('Choose a valid claimant for the examiner finding.');
    input.findingClaimId = value;
  }
  if (Object.hasOwn(body, 'reportReference')) {
    const value = text(body.reportReference);
    if (!value || value.length > 160) throw badRequest('Report reference must be 1 to 160 characters.');
    input.reportReference = value;
  }
  if (Object.hasOwn(body, 'examinerNotes')) {
    const value = text(body.examinerNotes);
    if (value.length > 1000) throw badRequest('Examiner summary must be 1000 characters or fewer.');
    input.examinerNotes = value || null;
  }
  if (Object.hasOwn(body, 'cancel')) {
    if (body.cancel !== true) throw badRequest('Set cancel to true to cancel a referral.');
    const reason = text(body.cancelReason);
    if (reason.length < 5 || reason.length > 300) throw badRequest('Give a cancellation reason of 5 to 300 characters.');
    input.cancel = true;
    input.cancelReason = reason;
  }

  if (input.cancel && Object.keys(input).length !== 2) throw badRequest('Cancellation cannot be combined with other referral updates.');
  if (!Object.keys(input).length) throw badRequest('Provide at least one referral update.');
  if (input.itemHandoff && !input.handoffRecipient) throw badRequest('Record who received the item when confirming the handoff.');
  if (input.handoffRecipient && !input.itemHandoff) throw badRequest('Record the recipient together with the item handoff.');
  if (input.finding && !input.reportReference) throw badRequest('A report reference is required when recording an examiner finding.');
  if (input.findingClaimId && !['associated', 'excluded'].includes(input.finding)) {
    throw badRequest('Select a claimant only for an associated or excluded finding.');
  }
  if (['associated', 'excluded'].includes(input.finding) && !input.findingClaimId) {
    throw badRequest('Select the claimant named in the associated or excluded finding.');
  }
  return input;
}

function claimsArePending(referral, pendingClaims) {
  const pendingIds = new Set(pendingClaims.map((claim) => claim.id));
  return referral.claim_ids.length > 0 && referral.claim_ids.every((id) => pendingIds.has(id));
}

export async function getForensicsOverview(itemId) {
  const item = await findItemById(itemId);
  if (!item) throw notFound('Item not found.');
  const allClaims = await Claims.listClaims({ itemId });
  const pending = allClaims.filter((claim) => claim.status === 'pending');
  const tie = detectTie(pending);
  const referrals = await Referrals.listReferrals(itemId);
  return {
    tie,
    claims: allClaims.map((claim) => ({
      claim_id: claim.id,
      claimant_name: claim.claimant_name,
      match_score: claim.match_score,
      status: claim.status,
      in_tie: tie.claimIds.includes(claim.id)
    })),
    referrals: referrals.map((referral) => ({
      ...referral,
      current_claims_pending: claimsArePending(referral, pending)
    }))
  };
}

export async function createForensicReferral(itemId, staffId, body) {
  const item = await findItemById(itemId);
  if (!item) throw notFound('Item not found.');
  const { reason, externalCaseId } = validateCreateInput(body);
  const pending = await Claims.listClaims({ itemId, status: 'pending' });
  if (pending.length < 2) throw conflict('An external review requires at least two pending claims.');
  const includedClaimIds = pending.map((claim) => claim.id);
  if (await Referrals.findActiveReferral(itemId)) throw conflict('This item already has an active external review referral.');

  const referral = await Referrals.createReferral({
    itemId,
    claimIds: includedClaimIds,
    reason,
    requestedBy: staffId,
    externalCaseId
  });
  await logActivity(itemId, staffId, 'forensic_referral_created', `External review referral #${referral.id} created for claims ${includedClaimIds.map((id) => `#${id}`).join(', ')}`);
  return { referral, claimants: pending.filter((claim) => includedClaimIds.includes(claim.id)) };
}

export async function updateForensicReferral(itemId, referralId, staffId, body) {
  const item = await findItemById(itemId);
  if (!item) throw notFound('Item not found.');
  const referral = await Referrals.findReferralById(referralId);
  if (!referral || referral.item_id !== itemId) throw notFound('Referral not found.');
  if (CLOSED_STATUSES.includes(referral.status)) throw conflict(`This referral is already ${referral.status}.`);
  const input = validateUpdateInput(body);

  if (input.cancel) {
    if (referral.finding) throw conflict('A referral with an examiner finding cannot be cancelled; finish the staff claim decision.');
    const cancelled = await Referrals.finishReferral(referralId, 'cancelled', staffId, input.cancelReason);
    await logActivity(itemId, staffId, 'forensic_referral_cancelled', `External review referral #${referralId} cancelled`);
    return cancelled;
  }

  const pending = await Claims.listClaims({ itemId, status: 'pending' });
  if (!claimsArePending(referral, pending)) {
    throw conflict('One or more claims in this referral are no longer pending. Cancel the referral or finish the staff decision before updating it.');
  }
  if (input.itemHandoff && referral.item_handoff_at) throw conflict('The item handoff has already been recorded.');
  if (input.itemHandoff && !referral.appointment_at && !input.appointmentAt) {
    throw conflict('Record the examiner appointment before handing over the item.');
  }
  if (input.finding && !referral.item_handoff_at && !input.itemHandoff) {
    throw conflict('Record the item handoff before entering the examiner finding.');
  }
  if (input.findingClaimId && !referral.claim_ids.includes(input.findingClaimId)) {
    throw badRequest('The selected claimant is not part of this referral.');
  }

  const next = {
    externalCaseId: input.externalCaseId,
    appointmentAt: input.appointmentAt,
    itemHandoffAt: input.itemHandoff ? new Date().toISOString() : undefined,
    handoffRecipient: input.handoffRecipient,
    itemHandoffBy: input.itemHandoff ? staffId : undefined,
    finding: input.finding,
    findingClaimId: input.findingClaimId,
    reportReference: input.reportReference,
    examinerNotes: input.examinerNotes,
    status: input.finding || referral.finding
      ? 'finding_recorded'
      : input.itemHandoff || referral.item_handoff_at
        ? 'item_handed_off'
        : input.appointmentAt || referral.appointment_at
          ? 'appointment_scheduled'
          : 'referred',
    updatedBy: staffId
  };
  const updated = await Referrals.updateReferral(referralId, next);
  const changed = Object.keys(input).filter((key) => key !== 'cancel').join(', ');
  await logActivity(itemId, staffId, 'forensic_referral_updated', `External review referral #${referralId} updated (${changed})`);
  return updated;
}

export async function closeResolvedReferrals(itemId, staffId) {
  const pendingIds = new Set((await Claims.listClaims({ itemId, status: 'pending' })).map((claim) => claim.id));
  const active = (await Referrals.listReferrals(itemId)).filter((referral) => !CLOSED_STATUSES.includes(referral.status));
  for (const referral of active) {
    if (referral.claim_ids.some((claimId) => pendingIds.has(claimId))) continue;
    const status = referral.finding ? 'closed' : 'cancelled';
    const reason = status === 'cancelled' ? 'Claims were resolved before an examiner finding was recorded.' : null;
    await Referrals.finishReferral(referral.id, status, staffId, reason);
    await cancelReferralCalendar(referral.id);
    await logActivity(
      itemId,
      staffId,
      status === 'closed' ? 'forensic_referral_closed' : 'forensic_referral_cancelled',
      `External review referral #${referral.id} ${status} because its claims were resolved`
    );
  }
}
