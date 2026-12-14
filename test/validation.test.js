import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateRegister,
  validateProfile,
  validatePasswordChange,
  validateItemInput,
  validateClaimInput,
  validateDecision
} from '../src/services/validation.js';
import { generateClaimCode, isClaimCodeFormat } from '../src/services/claimCode.js';

const now = new Date('2026-12-10T12:00:00Z');
const item = { title: 'Gray backpack', description: 'Gray backpack beside the court', categoryId: '3', locationId: '4', dateFound: '2026-12-01' };

describe('validateRegister', () => {
  const good = { name: 'Ana Reyes', email: 'ANA@example.com ', password: 'secret123', role: 'student', idNumber: '21-UR-0457' };
  test('accepts valid input and cleans the email', () => {
    assert.equal(validateRegister(good).email, 'ana@example.com');
  });
  test('rejects a weak password and staff self-sign-up', () => {
    assert.throws(() => validateRegister({ ...good, password: 'password' }), /Password/);
    assert.throws(() => validateRegister({ ...good, role: 'staff' }), /Role/);
  });
  test('boundary: password of exactly 8 characters is allowed', () => {
    assert.equal(validateRegister({ ...good, password: 'abcdefg1' }).password, 'abcdefg1');
  });
});

describe('validateProfile', () => {
  const good = { name: 'Ana Reyes', email: 'ANA@example.com ', idNumber: '21-UR-0457' };

  test('cleans profile values and permits staff without an ID number', () => {
    assert.deepEqual(validateProfile(good, 'student'), {
      name: 'Ana Reyes',
      email: 'ana@example.com',
      idNumber: '21-UR-0457'
    });
    assert.equal(validateProfile({ ...good, idNumber: '' }, 'staff').idNumber, null);
  });

  test('requires a valid ID for students and faculty', () => {
    assert.throws(() => validateProfile({ ...good, idNumber: '' }, 'student'), /ID number/);
    assert.throws(() => validateProfile({ ...good, email: 'invalid' }, 'faculty'), /email/);
  });
});

describe('validatePasswordChange', () => {
  test('requires the current password and a strong new password', () => {
    assert.deepEqual(validatePasswordChange({ currentPassword: 'Current123', newPassword: 'Newpass456' }), {
      currentPassword: 'Current123',
      newPassword: 'Newpass456'
    });
    assert.throws(() => validatePasswordChange({ newPassword: 'Newpass456' }), /current password/);
    assert.throws(() => validatePasswordChange({ currentPassword: 'Current123', newPassword: 'weakpass' }), /New password/);
  });
});

describe('validateItemInput', () => {
  test('accepts a valid item and converts ids to numbers', () => {
    const result = validateItemInput(item, now);
    assert.equal(result.categoryId, 3);
    assert.equal(result.privateDetails, null);
  });
  test('pairs optional private answers with category questions', () => {
    const questions = ['What color is it?', 'Describe its marks.'];
    const result = validateItemInput({ ...item, privateAnswers: JSON.stringify([' Blue ', '']) }, now, questions);
    assert.deepEqual(result.privateAnswers, [
      { question: questions[0], answer: 'Blue' },
      { question: questions[1], answer: '' }
    ]);
    assert.throws(() => validateItemInput({ ...item, privateAnswers: ['Blue'] }, now, questions), /one private answer/);
    assert.throws(() => validateItemInput({ ...item, privateAnswers: ['x'.repeat(301), ''] }, now, questions), /300 characters/);
  });
  test('requires a bounded custom location only when Other is selected', () => {
    const custom = validateItemInput({ ...item, locationDetails: ' Room 204 ' }, now, null, true);
    assert.equal(custom.locationDetails, 'Room 204');
    assert.throws(() => validateItemInput(item, now, null, true), /specific location/);
    assert.throws(() => validateItemInput({ ...item, locationDetails: 'Room 204' }, now), /Select Other/);
    assert.throws(() => validateItemInput({ ...item, locationDetails: 'x'.repeat(161) }, now, null, true), /160 characters/);
  });
  test('rejects a future date and lists every error', () => {
    assert.throws(() => validateItemInput({ ...item, dateFound: '2026-12-25' }, now), /future/);
    try {
      validateItemInput({}, now);
    } catch (err) {
      assert.equal(err.status, 400);
      assert.ok(err.details.length >= 4);
    }
  });
  test('boundary: today is allowed, a 3-character title is allowed', () => {
    assert.equal(validateItemInput({ ...item, title: 'Pen', dateFound: '2026-12-10' }, now).title, 'Pen');
  });
});

describe('validateClaimInput', () => {
  const questions = ['Q1?', 'Q2?'];
  test('pairs answers with questions', () => {
    const { answers } = validateClaimInput({ answers: [' Blue ', 'Cat sticker'] }, questions);
    assert.deepEqual(answers[0], { question: 'Q1?', answer: 'Blue' });
  });
  test('rejects a missing answer', () => {
    assert.throws(() => validateClaimInput({ answers: ['only one'] }, questions), /Answer all 2/);
  });
  test('boundary: a 1-character answer is too short, 2 is enough', () => {
    assert.throws(() => validateClaimInput({ answers: ['x', 'ok'] }, questions), /Answer 1/);
    assert.equal(validateClaimInput({ answers: ['ok', 'ok'] }, questions).answers.length, 2);
  });
});

describe('validateDecision', () => {
  test('approve needs no notes', () => {
    assert.deepEqual(validateDecision({ decision: 'approve' }), { decision: 'approve', notes: null });
  });
  test('reject needs a reason and unknown decisions fail', () => {
    assert.throws(() => validateDecision({ decision: 'reject', notes: 'no' }), /reason/);
    assert.throws(() => validateDecision({ decision: 'maybe' }), /approve or reject/);
  });
});

describe('claim codes', () => {
  test('generated codes have the LF-XXXXXXXX format and differ', () => {
    const a = generateClaimCode();
    assert.equal(isClaimCodeFormat(a), true);
    assert.notEqual(a, generateClaimCode());
  });
  test('rejects badly formed codes', () => {
    assert.equal(isClaimCodeFormat('LF-123'), false);
    assert.equal(isClaimCodeFormat(null), false);
  });
});
