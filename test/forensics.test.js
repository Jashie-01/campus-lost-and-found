import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng, detectTie, resolveTouchers, runLift } from '../src/services/forensics.js';

describe('simulated evidence tie detection', () => {
  const claim = (id, match_score) => ({ id, match_score });

  test('flags only claims tied at the exact highest score', () => {
    assert.deepEqual(detectTie([claim(1, 100), claim(2, 100), claim(3, 95)]), {
      tied: true,
      claimIds: [1, 2],
      score: 100
    });
    assert.deepEqual(detectTie([claim(1, 100), claim(2, 99)]), {
      tied: false,
      claimIds: [],
      score: 100
    });
    assert.deepEqual(detectTie([claim(1, 100)]), { tied: false, claimIds: [], score: null });
  });
});

describe('deterministic simulated comparison', () => {
  const claimants = [
    { id: 11, claimant_id: 1, claimant_name: 'Allen Reyes' },
    { id: 12, claimant_id: 2, claimant_name: 'Mark Villanueva' }
  ];
  const profile = [
    { type: 'claimant', claimantId: 1, weight: 70 },
    { type: 'claimant', claimantId: 2, weight: 5 },
    { type: 'finder', weight: 10 },
    { type: 'staff', weight: 5 },
    { type: 'unknown', weight: 10 }
  ];
  const touchers = resolveTouchers(profile, { itemId: 9, finderId: 3, staffId: 4, claimants });
  const run = () =>
    runLift({
      touchers,
      claimants,
      eliminationKeys: ['user:3', 'user:4'],
      seed: 'simulated-lift:9:11-12'
    });

  test('the same fixture and seed produce the same result, favoring the preset demo owner', () => {
    assert.deepEqual(createRng('stable')(), createRng('stable')());
    const first = run();
    assert.deepEqual(first, run());
    assert.equal(first.simulated, true);
    assert.equal(first.verdict, 'illustrative_match');
    assert.equal(first.leader_claim_id, 11);
  });

  test('synthetic counts are bounded by the number of usable marks', () => {
    const result = run();
    assert.equal(result.usable_marks, result.total_marks - result.unusable_marks - result.eliminated_marks);
    assert.ok(result.ranking.every((entry) => entry.matched_marks <= result.usable_marks));
    assert.equal(result.ranking.some((entry) => 'pct' in entry), false);
  });
});
