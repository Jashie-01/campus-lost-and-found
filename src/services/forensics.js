export function detectTie(claims) {
  if (claims.length < 2) return { tied: false, claimIds: [], score: null };
  const topScore = Math.max(...claims.map((claim) => claim.match_score));
  const topClaims = claims.filter((claim) => claim.match_score === topScore);
  if (topClaims.length < 2) return { tied: false, claimIds: [], score: topScore };
  return { tied: true, claimIds: topClaims.map((claim) => claim.id), score: topScore };
}

// ===========================================================================================
// SIMULATED fingerprint lab. No real biometric data is ever captured or compared.
//
// The lab imitates the real process so it can be shown and explained:
//   1. a (simulated) scanner captures each tied claimant's fingerprint  -> a fake "template"
//   2. a (simulated) blue-light sweep over the item reveals latent prints -> partial, noisy "marks"
//   3. an examiner step compares every mark with the finder, the staff and the claimants
// A fingerprint is modelled as 40 minutiae points (x, y, angle) built from the person's user id.
// A scan is that pattern plus small noise; a latent mark is a small, noisy, partial piece of it.
// A seeded random generator makes every run repeatable, which keeps the demo and the tests stable.
// ===========================================================================================
import crypto from 'node:crypto';

export const GRID = 300;
export const POINTS_PER_PRINT = 40;
export const TOLERANCE = { distance: 8, angle: 15 };
export const MIN_MARK_POINTS = 8; // fewer points than this = smudged, unusable mark
export const MARK_MATCH_RATIO = 0.6; // share of a mark's points that must line up
export const TOTAL_MARKS = 24;
export const MIN_USABLE_MARKS = 6;
export const STRONG_MIN_SHARE = 40; // leader must own at least this % of usable marks...
export const STRONG_MIN_LEAD = 15; // ...and lead the runner-up by at least this many points

// ---------- seeded random numbers (mulberry32) ----------
export function createRng(seed) {
  let state = crypto.createHash('sha256').update(String(seed)).digest().readUInt32LE(0);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const randInt = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));
const clamp = (n) => Math.min(GRID, Math.max(0, n));
const angleGap = (a, b) => {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
};
const randomPoint = (rng) => ({ x: randInt(rng, 0, GRID), y: randInt(rng, 0, GRID), angle: randInt(rng, 0, 359) });
const jitter = (p, rng, d, a) => ({ x: clamp(p.x + randInt(rng, -d, d)), y: clamp(p.y + randInt(rng, -d, d)), angle: (p.angle + randInt(rng, -a, a) + 360) % 360 });

// ---------- fake fingers, scans and marks ----------
export function generateTemplate(seed, count = POINTS_PER_PRINT) {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => randomPoint(rng));
}

// A person key looks like "user:12". Their "real finger" is always the same pattern.
export const fingerOf = (personKey) => generateTemplate(`finger:${personKey}`);

// What the (simulated) scanner records when a person places their finger on it.
export const scanFinger = (personKey, rng) => fingerOf(personKey).map((p) => jitter(p, rng, 2, 4));

// A partial, noisy print left on an object: only points near a random spot survive.
export function makeLatentMarkDetailed(template, rng, radius = 120) {
  const cx = randInt(rng, 0, GRID);
  const cy = randInt(rng, 0, GRID);
  const kept = template
    .filter((p) => Math.hypot(p.x - cx, p.y - cy) <= radius && rng() > 0.1)
    .map((p) => jitter(p, rng, 3, 8));
  const smudges = Array.from({ length: randInt(rng, 0, 2) }, () => randomPoint(rng));
  return { points: [...kept, ...smudges], cx, cy, radius };
}
export const makeLatentMark = (template, rng, radius = 120) => makeLatentMarkDetailed(template, rng, radius).points;

export const templateId = (template) => `FP-${crypto.createHash('sha256').update(JSON.stringify(template)).digest('hex').slice(0, 8).toUpperCase()}`;

// ---------- matching ----------
const pointsAgree = (a, b) =>
  Math.abs(a.x - b.x) <= TOLERANCE.distance && Math.abs(a.y - b.y) <= TOLERANCE.distance && angleGap(a.angle, b.angle) <= TOLERANCE.angle;

export function markSimilarity(mark, template) {
  if (mark.length === 0) return 0;
  return mark.filter((point) => template.some((t) => pointsAgree(point, t))).length / mark.length;
}

// Which mark point lines up with which template point (used to draw the match lines).
export const matchedPairs = (mark, template) =>
  mark.flatMap((point, i) => {
    const j = template.findIndex((t) => pointsAgree(point, t));
    return j >= 0 ? [[i, j]] : [];
  });

export const isUsableMark = (mark) => mark.length >= MIN_MARK_POINTS;
export const markMatches = (mark, template) => isUsableMark(mark) && markSimilarity(mark, template) >= MARK_MATCH_RATIO;

// ---------- the simulated lift ----------
const pickToucher = (touchers, rng) => {
  const total = touchers.reduce((sum, t) => sum + t.weight, 0);
  let roll = rng() * total;
  return touchers.find((t) => (roll -= t.weight) < 0) ?? touchers[touchers.length - 1];
};

// Turns the item's preset touch history into person keys, e.g. { type: 'finder' } -> "user:7".
export function resolveTouchers(touchProfile, { itemId, finderId, staffId }) {
  const keyFor = (t) => {
    if (t.type === 'user') return `user:${t.userId}`;
    if (t.type === 'finder') return finderId ? `user:${finderId}` : `unknown:finder-${itemId}`;
    if (t.type === 'staff') return `user:${staffId}`;
    return `unknown:${itemId}`;
  };
  return touchProfile.map((t) => ({ key: keyFor(t), weight: t.weight }));
}

// claimants: [{ claimId, name, template }]
// eliminations: [{ label, key }] people whose own prints are expected on the item (finder, staff).
export function runLift({ touchers, claimants, eliminations, seed, totalMarks = TOTAL_MARKS }) {
  const rng = createRng(seed);
  const lifted = Array.from({ length: totalMarks }, () => {
    const toucher = pickToucher(touchers, rng);
    return { source: toucher.key, ...makeLatentMarkDetailed(fingerOf(toucher.key), rng) };
  });
  const eliminationPrints = eliminations.map((e) => ({ label: e.label, art_seed: e.key, template: scanFinger(e.key, rng) }));

  const counts = new Map(claimants.map((c) => [c.claimId, 0]));
  const counters = { unusable: 0, eliminated: 0, unidentified: 0 };

  const marks = lifted.map((lift, index) => {
    const mark = lift.points;
    const comparisons = claimants.map((c) => ({ claim_id: c.claimId, similarity: Number(markSimilarity(mark, c.template).toFixed(2)) }));
    const detail = { id: index + 1, art_seed: lift.source, cx: lift.cx, cy: lift.cy, radius: lift.radius, points: mark, comparisons, status: 'unidentified', claim_id: null, eliminated_as: null, similarity: 0, matched_pairs: [] };

    if (!isUsableMark(mark)) {
      counters.unusable += 1;
      return { ...detail, status: 'unusable' };
    }
    const eliminatedBy = eliminationPrints.find((e) => markMatches(mark, e.template));
    if (eliminatedBy) {
      counters.eliminated += 1;
      return { ...detail, status: 'eliminated', eliminated_as: eliminatedBy.label, similarity: Number(markSimilarity(mark, eliminatedBy.template).toFixed(2)), matched_pairs: matchedPairs(mark, eliminatedBy.template) };
    }
    // A mark counts for at most one claimant: the one it resembles most.
    const best = claimants
      .map((c) => ({ c, similarity: markSimilarity(mark, c.template) }))
      .sort((a, b) => b.similarity - a.similarity)[0];
    if (best && best.similarity >= MARK_MATCH_RATIO) {
      counts.set(best.c.claimId, counts.get(best.c.claimId) + 1);
      return { ...detail, status: 'claimant', claim_id: best.c.claimId, similarity: Number(best.similarity.toFixed(2)), matched_pairs: matchedPairs(mark, best.c.template) };
    }
    counters.unidentified += 1;
    return { ...detail, similarity: Number((best?.similarity ?? 0).toFixed(2)), matched_pairs: best ? matchedPairs(mark, best.c.template) : [], compared_with: best?.c.claimId ?? null };
  });

  const usable = marks.length - counters.unusable - counters.eliminated;
  const ranking = claimants
    .map((c) => ({ claim_id: c.claimId, claimant_name: c.name, matched: counts.get(c.claimId), pct: usable ? Math.round((counts.get(c.claimId) / usable) * 100) : 0 }))
    .sort((a, b) => b.pct - a.pct);

  return {
    summary: { total_marks: marks.length, unusable_marks: counters.unusable, eliminated_marks: counters.eliminated, unidentified_marks: counters.unidentified, usable_marks: usable, ranking, ...verdictFor(ranking, usable) },
    marks,
    eliminations: eliminationPrints
  };
}

export function verdictFor(ranking, usable) {
  if (usable < MIN_USABLE_MARKS || ranking.length === 0) return { verdict: 'insufficient_evidence', leader_claim_id: null };
  const [top, second] = ranking;
  const lead = top.pct - (second?.pct ?? 0);
  if (top.pct >= STRONG_MIN_SHARE && lead >= STRONG_MIN_LEAD) return { verdict: 'strong', leader_claim_id: top.claim_id };
  return { verdict: 'inconclusive', leader_claim_id: null };
}
