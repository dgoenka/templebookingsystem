import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isUniqueViolation } from './pg-errors.util';

describe('isUniqueViolation deep edges', () => {
  it('detects code-carrying Error instances', () => {
    const err = new Error('duplicate key') as Error & { code?: string };
    err.code = '23505';
    assert.equal(isUniqueViolation(err), true);
  });

  it('does not crash on null/undefined driverError or nested shapes', () => {
    assert.equal(isUniqueViolation({ driverError: null }), false);
    assert.equal(isUniqueViolation({ driverError: undefined }), false);
    assert.equal(isUniqueViolation({ driverError: {} }), false);
    assert.equal(isUniqueViolation({}), false);
    assert.equal(isUniqueViolation([]), false);
  });

  it('requires the SQLSTATE as a string (numeric 23505 does not match)', () => {
    assert.equal(isUniqueViolation({ code: 23505 }), false);
    assert.equal(isUniqueViolation({ code: '23505 ' }), false);
  });

  it('prioritises driverError when the wrapper itself has a different code', () => {
    assert.equal(
      isUniqueViolation({ code: '40001', driverError: { code: '23505' } }),
      true,
    );
    assert.equal(
      isUniqueViolation({ code: '23505', driverError: { code: '40P01' } }),
      true,
    );
  });
});
