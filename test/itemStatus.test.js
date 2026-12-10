import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { canTransition, manualNextStatuses, isValidStatus } from '../src/services/itemStatus.js';

describe('canTransition', () => {
  test('allows the normal claim path', () => {
    assert.equal(canTransition('in_custody', 'claim_pending'), true);
    assert.equal(canTransition('claim_pending', 'awaiting_pickup'), true);
    assert.equal(canTransition('awaiting_pickup', 'released'), true);
  });
  test('blocks skipping steps and leaving final states', () => {
    assert.equal(canTransition('in_custody', 'released'), false);
    assert.equal(canTransition('released', 'in_custody'), false);
  });
  test('boundary: unknown statuses are never allowed', () => {
    assert.equal(canTransition('lost', 'in_custody'), false);
    assert.equal(canTransition('in_custody', ''), false);
  });
});

describe('manualNextStatuses', () => {
  test('staff can receive a reported item or donate an item in custody', () => {
    assert.deepEqual(manualNextStatuses('reported'), ['in_custody', 'disposed']);
    assert.deepEqual(manualNextStatuses('in_custody'), ['donated', 'disposed']);
  });
  test('claim statuses cannot be changed by hand', () => {
    assert.deepEqual(manualNextStatuses('claim_pending'), []);
    assert.deepEqual(manualNextStatuses('awaiting_pickup'), []);
  });
  test('boundary: unknown status gives no options', () => {
    assert.deepEqual(manualNextStatuses('nope'), []);
    assert.equal(isValidStatus('nope'), false);
  });
});
