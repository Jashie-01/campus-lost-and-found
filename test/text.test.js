import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, keywords, isBlank } from '../src/utils/text.js';
import { toCsv } from '../src/utils/csv.js';
import { daysBetween } from '../src/utils/dates.js';

describe('normalize', () => {
  test('lowercases, removes punctuation and extra spaces', () => {
    assert.equal(normalize('  Blue LANYARD, cracked!  '), 'blue lanyard cracked');
  });
  test('returns an empty string for non-strings', () => {
    assert.equal(normalize(null), '');
    assert.equal(normalize(42), '');
  });
  test('boundary: empty string stays empty', () => {
    assert.equal(normalize(''), '');
  });
});

describe('keywords', () => {
  test('keeps meaningful unique words and stems plurals', () => {
    assert.deepEqual(keywords('Two stickers and the stickers'), ['two', 'sticker']);
  });
  test('drops stopwords and short words', () => {
    assert.deepEqual(keywords('it is on the'), []);
  });
  test('boundary: keeps numbers of any length', () => {
    assert.deepEqual(keywords('ends in 3392'), ['ends', '3392']);
  });
});

describe('isBlank', () => {
  test('detects blank and non-blank text', () => {
    assert.equal(isBlank('   '), true);
    assert.equal(isBlank('x'), false);
    assert.equal(isBlank(undefined), true);
  });
});

describe('toCsv', () => {
  const columns = [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }];
  test('builds a header and rows', () => {
    assert.equal(toCsv([{ a: 1, b: 'x' }], columns), 'A,B\n1,x\n');
  });
  test('quotes cells with commas and quotes', () => {
    assert.equal(toCsv([{ a: 'x, y', b: 'say "hi"' }], columns), 'A,B\n"x, y","say ""hi"""\n');
  });
  test('boundary: no rows gives only the header', () => {
    assert.equal(toCsv([], columns), 'A,B\n');
  });
});

describe('daysBetween', () => {
  test('counts whole days', () => {
    assert.equal(daysBetween('2026-12-01', '2026-12-10'), 9);
  });
  test('throws on an invalid date', () => {
    assert.throws(() => daysBetween('not a date'), /Invalid date/);
  });
  test('boundary: a future date gives 0, not a negative number', () => {
    assert.equal(daysBetween('2026-12-20', '2026-12-10'), 0);
  });
});
