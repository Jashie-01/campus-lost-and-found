// The simulated forensic lab: capture claimant prints, dust the item, examine, report.
// Checks the rules, then runs the pure engine in forensics.js. Everything here is a SIMULATION.
import crypto from 'node:crypto';
import * as Claims from '../models/claimModel.js';
import { findItemById } from '../models/itemModel.js';
import * as Lab from '../models/forensicLabModel.js';
import { logActivity } from '../models/activityModel.js';
import { createRng, detectTie, resolveTouchers, runLift, scanFinger, templateId } from './forensics.js';
import { badRequest, conflict, notFound } from '../utils/httpError.js';

async function pendingFor(itemId) {
  const claims = await Claims.listClaims({ itemId, status: 'pending' });
  return { claims, tie: detectTie(claims) };
}

// Only tied claimants are asked for a fingerprint; everyone else is decided on their answers.
function tiedClaims(claims, tie) {
  return claims.filter((c) => tie.claimIds.includes(c.id));
}

async function loadItem(itemId) {
  const item = await findItemById(itemId);
  if (!item) throw notFound('Item not found.');
  return item;
}

// Deterministic: same item + same claimants + same lab operator = same examination (a repeatable demo).
const seedFor = (itemId, claimIds) => `lab:${itemId}:${[...claimIds].sort((a, b) => a - b).join('-')}`;

async function simulate(item, staffId, claims, prints) {
  const touch = await Lab.getTouchProfile(item.id);
  const claimants = claims.map((c) => ({ claimId: c.id, userId: c.claimant_id, name: c.claimant_name, template: prints.get(c.claimant_id).template }));
  const eliminations = [
    ...(item.reported_by ? [{ label: 'Finder', key: `user:${item.reported_by}` }] : []),
    { label: 'Staff', key: `user:${staffId}` }
  ];
  const seed = seedFor(item.id, claims.map((c) => c.id));
  const result = runLift({ touchers: resolveTouchers(touch, { itemId: item.id, finderId: item.reported_by, staffId }), claimants, eliminations, seed });
  return { seed, ...result };
}

// What the lab page needs to draw everything. `simulation` (marks and match lines) is rebuilt from the
// stored seed, so replays work without storing any fingerprint data.
export async function getLabOverview(itemId) {
  const item = await loadItem(itemId);
  const { claims, tie } = await pendingFor(itemId);
  const tied = tiedClaims(claims, tie);
  const prints = await Lab.findFingerprints(itemId, tied.map((c) => c.claimant_id));
  const touch = await Lab.getTouchProfile(itemId);
  const storedLatest = await Lab.findLatestExamination(itemId);
  const latest = tie.tied && storedLatest?.seed === seedFor(itemId, tie.claimIds) ? storedLatest : null;

  const claimants = tied.map((c) => ({
    claim_id: c.id,
    claimant_name: c.claimant_name,
    claimant_role: c.claimant_role,
    match_score: c.match_score,
    art_seed: `user:${c.claimant_id}`,
    captured: prints.has(c.claimant_id),
    template_id: prints.get(c.claimant_id)?.template_id ?? null,
    template: prints.get(c.claimant_id)?.template ?? null
  }));
  const captured = claimants.filter((c) => c.captured).length;

  let simulation = null;
  if (latest && captured === tied.length && tied.length >= 2 && touch) {
    const rebuilt = await simulate(item, latest.performed_by, tied, prints);
    if (rebuilt.seed === latest.seed) simulation = { marks: rebuilt.marks, eliminations: rebuilt.eliminations };
  }
  return {
    item: { id: item.id, title: item.title, category: item.category, status: item.status },
    tie,
    claimants,
    has_touch_history: Boolean(touch),
    can_examine: Boolean(touch) && tie.tied && captured === tied.length,
    latest,
    simulation
  };
}

// The simulated scanner: staff capture a claimant's print at the desk, with the claimant's consent.
export async function captureClaimantPrint(itemId, claimId, staff, consent) {
  await loadItem(itemId);
  const { claims, tie } = await pendingFor(itemId);
  const claim = claims.find((c) => c.id === claimId);
  if (!claim) throw notFound('That claim is not pending on this item.');
  if (!tie.claimIds.includes(claimId)) throw conflict('Only claimants who are tied on their answers need a fingerprint check.');
  if (consent !== true) throw badRequest('The claimant must be present and agree to the (simulated) fingerprint scan.');

  const template = scanFinger(`user:${claim.claimant_id}`, createRng(crypto.randomUUID()));
  const saved = await Lab.saveFingerprint(itemId, claim.claimant_id, template, templateId(template), staff.id);
  await logActivity(itemId, staff.id, 'fingerprint_captured', `Simulated scan of ${claim.claimant_name} for claim #${claimId}`);
  return { captured: true, claim_id: claimId, template_id: saved.template_id, template };
}

// The simulated examination: dust the item, find latent prints, compare them with everyone.
export async function runExamination(itemId, staff) {
  const item = await loadItem(itemId);
  const touch = await Lab.getTouchProfile(itemId);
  if (!touch) throw conflict('This item has no simulated touch history, so the demo cannot lift prints from it.');
  const { claims, tie } = await pendingFor(itemId);
  if (!tie.tied) throw conflict('There is no tie on this item, so no fingerprint examination is needed.');
  const tied = tiedClaims(claims, tie);
  const prints = await Lab.findFingerprints(itemId, tied.map((c) => c.claimant_id));
  if (prints.size < tied.length) throw conflict('Capture a fingerprint from every tied claimant first.');

  const result = await simulate(item, staff.id, tied, prints);
  await Lab.saveExamination(itemId, staff.id, result.seed, result.summary);
  await logActivity(itemId, staff.id, 'fingerprint_examination', `Simulated examination: ${result.summary.verdict}`);
  return getLabOverview(itemId);
}

// Start over (demo): forget the captured prints and results for this item.
export async function resetLab(itemId, staff) {
  await loadItem(itemId);
  const claims = await Claims.listClaims({ itemId });
  await Lab.deleteFingerprints(itemId, claims.map((c) => c.claimant_id));
  await Lab.deleteExaminations(itemId);
  await logActivity(itemId, staff.id, 'fingerprint_lab_reset', 'Simulated lab data cleared');
  return getLabOverview(itemId);
}

// After a decision the fake fingerprints are not kept.
export const discardFingerprints = (itemId, userIds) => Lab.deleteFingerprints(itemId, userIds);
export const latestExamination = (itemId) => Lab.findLatestExamination(itemId);
export async function activeExamination(itemId) {
  const { tie } = await pendingFor(itemId);
  if (!tie.tied) return null;
  const latest = await latestExamination(itemId);
  return latest?.seed === seedFor(itemId, tie.claimIds) ? latest : null;
}
