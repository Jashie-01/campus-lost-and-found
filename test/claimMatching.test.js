import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreClaim, scoreLabel } from '../src/services/claimMatching.js';

const PRIVATE = 'Blue silicone cover with a cat sticker. Left earbud missing.';

describe('scoreClaim', () => {
  test('gives a high score when the answers match the private details', () => {
    const result = scoreClaim(['Blue silicone cover', 'cat sticker on it', 'one earbud is missing'], PRIVATE);
    assert.ok(result.score >= 80, `expected >= 80, got ${result.score}`);
    assert.ok(result.matched.includes('sticker'));
  });
  test('gives a low score for unrelated answers', () => {
    const result = scoreClaim(['It is black', 'no marks', 'lost it last week'], PRIVATE);
    assert.equal(result.score, 0);
    assert.equal(result.missing.length, result.total);
  });
  test('boundary: no private details means score 0 and nothing to compare', () => {
    assert.deepEqual(scoreClaim(['anything'], ''), { score: 0, matched: [], missing: [], total: 0 });
  });
  test('accepts { question, answer } objects', () => {
    const result = scoreClaim([{ question: 'Marks?', answer: 'cat sticker' }], PRIVATE);
    assert.ok(result.matched.includes('cat'));
  });
  test('rejects answers that are not an array', () => {
    assert.throws(() => scoreClaim('cat sticker', PRIVATE), TypeError);
  });
});

describe('scoreLabel', () => {
  test('labels strong, partial and weak scores at the boundaries', () => {
    assert.equal(scoreLabel(60), 'strong');
    assert.equal(scoreLabel(59), 'partial');
    assert.equal(scoreLabel(30), 'partial');
    assert.equal(scoreLabel(29), 'weak');
  });
});
