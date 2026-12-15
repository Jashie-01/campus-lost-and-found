import * as Claims from '../models/claimModel.js';
import { findItemById } from '../models/itemModel.js';
import * as Forensics from '../models/forensicModel.js';
import { logActivity } from '../models/activityModel.js';
import { detectTie, resolveTouchers, runLift } from './forensics.js';
import { badRequest, conflict, notFound } from '../utils/httpError.js';

const hasDemoProfile = (profile) => Array.isArray(profile) && profile.length > 0;

export async function requestSimulatedCheck(itemId, staffId) {
  const item = await findItemById(itemId);
  if (!item) throw notFound('Item not found.');
  const tie = detectTie(await Claims.listClaims({ itemId, status: 'pending' }));
  if (!tie.tied) throw conflict('There is no exact tie among the top pending claims.');
  if (!hasDemoProfile(await Forensics.getSimulatedTouchProfile(itemId))) {
    throw conflict('This item has no preset simulated evidence scenario. Use in-person verification instead.');
  }

  await Claims.requestSimulatedScans(itemId, tie.claimIds);
  await logActivity(itemId, staffId, 'simulated_check_requested', `Simulated comparison requested for claims ${tie.claimIds.map((id) => `#${id}`).join(', ')}`);
  return { claim_ids: tie.claimIds };
}

export async function recordSimulatedScan(claimId, user, acknowledged) {
  const claim = await Claims.findClaimById(claimId);
  if (!claim || claim.claimant_id !== user.id) throw notFound('Claim not found.');
  if (claim.status !== 'pending') throw conflict('Only pending claims can complete this simulated check.');
  if (!claim.sim_scan_requested_at) throw conflict('Staff have not requested a simulated check for this claim.');
  const tie = detectTie(await Claims.listClaims({ itemId: claim.item_id, status: 'pending' }));
  if (!tie.tied || !tie.claimIds.includes(claim.id)) throw conflict('This claim is no longer part of the current top-score tie.');
  if (acknowledged !== true) throw badRequest('Acknowledge that this is a simulation with no real fingerprint scan.');
  if (claim.sim_scan_at) return { scanned: true, scanned_at: claim.sim_scan_at };

  const scannedAt = await Claims.recordSimulatedScan(claimId);
  if (!scannedAt) throw conflict('This claim is no longer eligible for the simulated check.');
  await logActivity(claim.item_id, user.id, 'simulated_scan_completed', `Simulated scan acknowledged for claim #${claimId}`);
  return { scanned: true, scanned_at: scannedAt };
}

export async function getForensicsOverview(itemId) {
  const item = await findItemById(itemId);
  if (!item) throw notFound('Item not found.');
  const pending = await Claims.listClaims({ itemId, status: 'pending' });
  const tie = detectTie(pending);
  const profile = await Forensics.getSimulatedTouchProfile(itemId);
  const claims = pending.map((claim) => ({
    claim_id: claim.id,
    claimant_name: claim.claimant_name,
    match_score: claim.match_score,
    in_tie: tie.claimIds.includes(claim.id),
    requested: Boolean(claim.sim_scan_requested_at),
    scanned: Boolean(claim.sim_scan_at)
  }));
  const latestResult = await Forensics.findLatestResult(itemId);
  const latest =
    tie.tied && latestResult && sameIds(latestResult.claim_ids, tie.claimIds)
      ? latestResult
      : null;

  return {
    tie,
    claims,
    simulation_available: hasDemoProfile(profile),
    can_run: tie.tied && hasDemoProfile(profile) && tie.claimIds.every((id) => {
      const claim = claims.find((entry) => entry.claim_id === id);
      return claim?.requested && claim.scanned;
    }),
    latest
  };
}

export async function performSimulatedLift(itemId, staff) {
  const item = await findItemById(itemId);
  if (!item) throw notFound('Item not found.');
  const touchProfile = await Forensics.getSimulatedTouchProfile(itemId);
  if (!hasDemoProfile(touchProfile)) {
    throw conflict('This item has no preset simulated evidence scenario. Use in-person verification instead.');
  }

  const pending = await Claims.listClaims({ itemId, status: 'pending' });
  const tie = detectTie(pending);
  if (!tie.tied) throw conflict('There is no exact tie among the top pending claims.');
  const claimants = pending.filter((claim) => tie.claimIds.includes(claim.id));
  if (!claimants.every((claim) => claim.sim_scan_requested_at && claim.sim_scan_at)) {
    throw conflict('Every tied claimant must acknowledge the simulation before staff can run it.');
  }

  const touchers = resolveTouchers(touchProfile, {
    itemId,
    finderId: item.reported_by,
    staffId: staff.id,
    claimants
  });
  const eliminationKeys = [...new Set([item.reported_by && `user:${item.reported_by}`, `user:${staff.id}`].filter(Boolean))];
  const claimIds = tie.claimIds.slice().sort((a, b) => a - b);
  const result = runLift({
    touchers,
    claimants,
    eliminationKeys,
    seed: `simulated-lift:${itemId}:${claimIds.join('-')}`
  });
  const saved = await Forensics.saveResult(itemId, staff.id, claimIds, result);
  await logActivity(itemId, staff.id, 'simulated_check_completed', `Synthetic comparison completed (${result.verdict})`);
  return saved;
}

function sameIds(left, right) {
  const sortedLeft = left.slice().sort((a, b) => a - b);
  const sortedRight = right.slice().sort((a, b) => a - b);
  return sortedLeft.length === sortedRight.length && sortedLeft.every((id, index) => id === sortedRight[index]);
}
