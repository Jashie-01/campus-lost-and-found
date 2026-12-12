// Advisory ownership score: how many of the staff's private keywords appear in the claimant's answers.
// Staff always make the final decision; the score only helps them review faster.
import { keywords } from '../utils/text.js';

export function scoreClaim(answers, privateDetails) {
  if (!Array.isArray(answers)) throw new TypeError('answers must be an array');
  const expected = keywords(privateDetails || '');
  if (expected.length === 0) return { score: 0, matched: [], missing: [], total: 0 };

  const given = new Set(answers.flatMap((a) => keywords(typeof a === 'string' ? a : a?.answer || '')));
  const matched = expected.filter((word) => given.has(word));
  const missing = expected.filter((word) => !given.has(word));
  const score = Math.round((matched.length / expected.length) * 100);
  return { score, matched, missing, total: expected.length };
}

// Label shown next to the score.
export function scoreLabel(score) {
  if (score >= 60) return 'strong';
  if (score >= 30) return 'partial';
  return 'weak';
}
