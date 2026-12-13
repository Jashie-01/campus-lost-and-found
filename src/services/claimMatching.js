// Advisory ownership score: how many of the staff's private keywords appear in the claimant's answers.
// Staff always make the final decision; the score only helps them review faster.
import { keywords } from '../utils/text.js';

function scoreAgainstLegacyDetails(answers, privateDetails) {
  const expected = keywords(privateDetails || '');
  if (expected.length === 0) return { score: 0, matched: [], missing: [], total: 0 };
  const given = new Set(answers.flatMap((answer) => keywords(typeof answer === 'string' ? answer : answer?.answer || '')));
  const matched = expected.filter((word) => given.has(word));
  const missing = expected.filter((word) => !given.has(word));
  return { score: Math.round((matched.length / expected.length) * 100), matched, missing, total: expected.length };
}

export function scoreClaim(answers, privateAnswersOrDetails, legacyPrivateDetails = '') {
  if (!Array.isArray(answers)) throw new TypeError('answers must be an array');

  if (Array.isArray(privateAnswersOrDetails)) {
    const privateAnswers = privateAnswersOrDetails.filter((entry) => typeof entry?.answer === 'string' && entry.answer.trim());
    if (privateAnswers.length > 0) {
      const claimantAnswers = new Map(
        answers
          .filter((entry) => typeof entry?.question === 'string')
          .map((entry) => [entry.question, typeof entry.answer === 'string' ? entry.answer : ''])
      );
      const matched = [];
      const missing = [];

      for (const entry of privateAnswers) {
        const expected = keywords(entry.answer);
        const given = new Set(keywords(claimantAnswers.get(entry.question) || ''));
        expected.forEach((word) => (given.has(word) ? matched : missing).push(word));
      }

      const total = matched.length + missing.length;
      return { score: total ? Math.round((matched.length / total) * 100) : 0, matched, missing, total };
    }

    return scoreAgainstLegacyDetails(answers, legacyPrivateDetails);
  }

  return scoreAgainstLegacyDetails(answers, privateAnswersOrDetails);
}

// Label shown next to the score.
export function scoreLabel(score) {
  if (score >= 60) return 'strong';
  if (score >= 30) return 'partial';
  return 'weak';
}
