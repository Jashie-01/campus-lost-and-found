import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { detectTie } from '../src/services/forensics.js';

describe('exact top-score tie detection', () => {
  const claim = (id, match_score) => ({ id, match_score });

  test('flags all claims tied at the highest pending score', () => {
    assert.deepEqual(detectTie([claim(1, 100), claim(2, 100), claim(3, 95)]), {
      tied: true,
      claimIds: [1, 2],
      score: 100
    });
  });

  test('does not flag near ties or a single pending claim', () => {
    assert.deepEqual(detectTie([claim(1, 100), claim(2, 99)]), {
      tied: false,
      claimIds: [],
      score: 100
    });
    assert.deepEqual(detectTie([claim(1, 100)]), { tied: false, claimIds: [], score: null });
  });
});
