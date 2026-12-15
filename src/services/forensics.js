import crypto from 'node:crypto';

const GRID = 300;
const POINTS_PER_PRINT = 40;
const TOTAL_MARKS = 24;
const MIN_MARK_POINTS = 8;
const MARK_MATCH_RATIO = 0.6;
const TOLERANCE = { distance: 8, angle: 15 };
const MIN_USABLE_MARKS = 6;

export function detectTie(claims) {
  if (claims.length < 2) return { tied: false, claimIds: [], score: null };
  const topScore = Math.max(...claims.map((claim) => claim.match_score));
  const topClaims = claims.filter((claim) => claim.match_score === topScore);
  if (topClaims.length < 2) return { tied: false, claimIds: [], score: topScore };
  return { tied: true, claimIds: topClaims.map((claim) => claim.id), score: topScore };
}

export function createRng(seed) {
  let state = crypto.createHash('sha256').update(String(seed)).digest().readUInt32LE(0);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const randInt = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));
const clamp = (value) => Math.min(GRID, Math.max(0, value));
const angleGap = (a, b) => {
  const difference = Math.abs(a - b) % 360;
  return Math.min(difference, 360 - difference);
};
const randomPoint = (rng) => ({ x: randInt(rng, 0, GRID), y: randInt(rng, 0, GRID), angle: randInt(rng, 0, 359) });
const jitter = (point, rng, distance, angle) => ({
  x: clamp(point.x + randInt(rng, -distance, distance)),
  y: clamp(point.y + randInt(rng, -distance, distance)),
  angle: (point.angle + randInt(rng, -angle, angle) + 360) % 360
});

export function generateTemplate(seed, count = POINTS_PER_PRINT) {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => randomPoint(rng));
}

export const fingerOf = (key) => generateTemplate(`simulated-finger:${key}`);

const scanFinger = (key) => {
  const template = fingerOf(key);
  const rng = createRng(`simulated-scan:${key}`);
  return template.map((point) => jitter(point, rng, 2, 4));
};

function makeLatentMark(template, rng, radius = 120) {
  const centerX = randInt(rng, 0, GRID);
  const centerY = randInt(rng, 0, GRID);
  const points = template
    .filter((point) => Math.hypot(point.x - centerX, point.y - centerY) <= radius && rng() > 0.1)
    .map((point) => jitter(point, rng, 3, 8));
  const smudges = Array.from({ length: randInt(rng, 0, 2) }, () => randomPoint(rng));
  return [...points, ...smudges];
}

const pointsAgree = (a, b) =>
  Math.abs(a.x - b.x) <= TOLERANCE.distance &&
  Math.abs(a.y - b.y) <= TOLERANCE.distance &&
  angleGap(a.angle, b.angle) <= TOLERANCE.angle;

function markSimilarity(mark, template) {
  const used = new Set();
  let matches = 0;
  for (const point of mark) {
    const matchIndex = template.findIndex((candidate, index) => !used.has(index) && pointsAgree(point, candidate));
    if (matchIndex !== -1) {
      used.add(matchIndex);
      matches += 1;
    }
  }
  return mark.length ? matches / mark.length : 0;
}

function markMatches(mark, template) {
  return mark.length >= MIN_MARK_POINTS && markSimilarity(mark, template) >= MARK_MATCH_RATIO;
}

function pickToucher(touchers, rng) {
  const totalWeight = touchers.reduce((sum, toucher) => sum + toucher.weight, 0);
  if (!Number.isFinite(totalWeight) || totalWeight <= 0) throw new TypeError('Simulation touch weights must add up to a positive number.');
  let roll = rng() * totalWeight;
  return touchers.find((toucher) => (roll -= toucher.weight) < 0) ?? touchers[touchers.length - 1];
}

export function resolveTouchers(touchProfile, { itemId, finderId, staffId, claimants }) {
  const claimByUserId = new Map(claimants.map((claim) => [claim.claimant_id, claim]));
  return touchProfile.map((toucher) => {
    if (toucher.type === 'claimant') {
      const claim = claimByUserId.get(toucher.claimantId);
      return { key: claim ? `claim:${claim.id}` : `unknown:claimant-${toucher.claimantId}`, weight: toucher.weight };
    }
    if (toucher.type === 'finder') return { key: finderId ? `user:${finderId}` : `unknown:finder-${itemId}`, weight: toucher.weight };
    if (toucher.type === 'staff') return { key: `user:${staffId}`, weight: toucher.weight };
    return { key: `unknown:${itemId}`, weight: toucher.weight };
  });
}

export function runLift({ touchers, claimants, eliminationKeys, seed, totalMarks = TOTAL_MARKS }) {
  if (!touchers.length || !claimants.length) throw new TypeError('A simulation needs touch sources and tied claims.');
  const rng = createRng(seed);
  const marks = Array.from({ length: totalMarks }, () => makeLatentMark(fingerOf(pickToucher(touchers, rng).key), rng));
  const eliminationScans = eliminationKeys.map(scanFinger);
  const claimantScans = claimants.map((claim) => ({
    claimId: claim.id,
    name: claim.claimant_name,
    template: scanFinger(`claim:${claim.id}`)
  }));
  const matchedByClaim = new Map(claimantScans.map((claim) => [claim.claimId, 0]));
  let unusableMarks = 0;
  let eliminatedMarks = 0;
  let unidentifiedMarks = 0;

  for (const mark of marks) {
    if (mark.length < MIN_MARK_POINTS) {
      unusableMarks += 1;
    } else if (eliminationScans.some((template) => markMatches(mark, template))) {
      eliminatedMarks += 1;
    } else {
      const matches = claimantScans
        .map((claim) => ({ id: claim.claimId, similarity: markSimilarity(mark, claim.template) }))
        .filter((claim) => claim.similarity >= MARK_MATCH_RATIO)
        .sort((a, b) => b.similarity - a.similarity || a.id - b.id);
      if (matches.length) matchedByClaim.set(matches[0].id, matchedByClaim.get(matches[0].id) + 1);
      else unidentifiedMarks += 1;
    }
  }

  const usableMarks = totalMarks - unusableMarks - eliminatedMarks;
  const ranking = claimants
    .map((claim) => ({ claim_id: claim.id, claimant_name: claim.claimant_name, matched_marks: matchedByClaim.get(claim.id), usable_marks: usableMarks }))
    .sort((a, b) => b.matched_marks - a.matched_marks || a.claim_id - b.claim_id);
  const top = ranking[0];
  const second = ranking[1];
  const verdict =
    usableMarks < MIN_USABLE_MARKS
      ? 'insufficient'
      : top && top.matched_marks > (second?.matched_marks ?? 0)
        ? 'illustrative_match'
        : 'inconclusive';

  return {
    simulated: true,
    total_marks: totalMarks,
    unusable_marks: unusableMarks,
    eliminated_marks: eliminatedMarks,
    unidentified_marks: unidentifiedMarks,
    usable_marks: usableMarks,
    ranking,
    verdict,
    leader_claim_id: verdict === 'illustrative_match' ? top.claim_id : null
  };
}
