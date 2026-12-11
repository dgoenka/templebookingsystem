import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isProduction, isWeakSecret } from './secrets.util';

describe('isWeakSecret', () => {
  it('flags missing and whitespace-only values', () => {
    assert.equal(isWeakSecret(undefined), true);
    assert.equal(isWeakSecret(null), true);
    assert.equal(isWeakSecret(''), true);
    assert.equal(isWeakSecret('   '), true);
  });

  it('enforces the minimum length boundary (31 weak, 32 strong)', () => {
    assert.equal(isWeakSecret('a'.repeat(31)), true);
    assert.equal(isWeakSecret('a'.repeat(32)), false);
    assert.equal(isWeakSecret('a'.repeat(64)), false);
  });

  it('honours a custom minimum length', () => {
    assert.equal(isWeakSecret('short', 4), false);
    assert.equal(isWeakSecret('abc', 4), true);
  });

  it('flags every shipped placeholder even when padded to length', () => {
    const placeholders = [
      'replace_with_a_long_random_secret_at_least_32_chars',
      'replace_admin_password',
      'replace_volunteer_password',
      'replace_postgres_password',
      'change_me_in_production',
      'garba_local_dev_pw',
      'garba_local_dev_password',
    ];
    for (const p of placeholders) assert.equal(isWeakSecret(p), true, p);
    // Trimmed before comparison, so padded placeholders must not slip through.
    assert.equal(isWeakSecret('  change_me_in_production  '), true);
  });

  it('flags replace-/change-me style values case-insensitively', () => {
    assert.equal(isWeakSecret('REPLACE_ME_WITH_A_REAL_SECRET_VALUE'), true);
    assert.equal(isWeakSecret('ChangeMePlease123456789012345'), true);
    // Strict by design: an embedded change-me substring anywhere flags it.
    assert.equal(isWeakSecret('please-change-me-now-1234567890'), true);
  });

  it('accepts a long random-looking secret', () => {
    assert.equal(isWeakSecret('9f3ka87dh29skmz71hdh3kad92meoiwj39dks'), false);
  });
});

describe('isProduction', () => {
  it('reflects NODE_ENV exactly', () => {
    const prev = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      assert.equal(isProduction(), true);
      process.env.NODE_ENV = 'development';
      assert.equal(isProduction(), false);
      delete process.env.NODE_ENV;
      assert.equal(isProduction(), false);
    } finally {
      if (prev === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prev;
    }
  });
});
