import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { agingBucket, buildAgingReport } from '../src/services/aging.js';

describe('agingBucket', () => {
  test('puts days into the right group', () => {
    assert.equal(agingBucket(10), '0-30 days');
    assert.equal(agingBucket(45), '31-60 days');
    assert.equal(agingBucket(200), 'Over 90 days');
  });
  test('boundary: 30/31, 60/61 and 90/91 days', () => {
    assert.equal(agingBucket(0), '0-30 days');
    assert.equal(agingBucket(30), '0-30 days');
    assert.equal(agingBucket(31), '31-60 days');
    assert.equal(agingBucket(61), '61-90 days');
    assert.equal(agingBucket(90), '61-90 days');
    assert.equal(agingBucket(91), 'Over 90 days');
  });
  test('rejects negative or non-whole days', () => {
    assert.throws(() => agingBucket(-1), RangeError);
    assert.throws(() => agingBucket(1.5), RangeError);
  });
});

describe('buildAgingReport', () => {
  const now = new Date('2026-12-10T00:00:00Z');
  test('counts buckets, sorts oldest first and flags donation', () => {
    const report = buildAgingReport(
      [
        { id: 1, date_found: '2026-12-05' },
        { id: 2, date_found: '2026-08-01' },
        { id: 3, date_found: '2026-10-20' }
      ],
      now
    );
    assert.deepEqual(report.items.map((i) => i.id), [2, 3, 1]);
    assert.equal(report.buckets['Over 90 days'], 1);
    assert.equal(report.eligible_for_donation, 1);
    assert.equal(report.total, 3);
  });
  test('boundary: an empty list gives zeros', () => {
    const report = buildAgingReport([], now);
    assert.equal(report.total, 0);
    assert.equal(report.average_age_days, 0);
  });
});
