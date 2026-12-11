import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SUPPORTED_LOCALES } from './locales';

describe('SUPPORTED_LOCALES integrity', () => {
  it('contains exactly the 8 supported locales with unique codes', () => {
    assert.equal(SUPPORTED_LOCALES.length, 8);
    const codes = SUPPORTED_LOCALES.map((l) => l.code);
    assert.equal(new Set(codes).size, 8);
    assert.deepEqual(codes, ['en', 'hi', 'bn', 'gu', 'ta', 'te', 'kn', 'ml']);
  });

  it('puts English first (the fallback/default UI language)', () => {
    assert.equal(SUPPORTED_LOCALES[0].code, 'en');
  });

  it('gives every locale a non-empty native and English name', () => {
    for (const l of SUPPORTED_LOCALES) {
      assert.ok(l.nativeName.trim().length > 0, `${l.code} nativeName`);
      assert.ok(l.englishName.trim().length > 0, `${l.code} englishName`);
    }
  });
});
