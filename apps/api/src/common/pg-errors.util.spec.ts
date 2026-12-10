import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isUniqueViolation } from './pg-errors.util';

describe('isUniqueViolation', () => {
  it('detects a bare Postgres 23505 error', () => {
    assert.equal(isUniqueViolation({ code: '23505' }), true);
  });

  it('detects TypeORM QueryFailedError wrapping (driverError.code)', () => {
    assert.equal(
      isUniqueViolation({
        name: 'QueryFailedError',
        driverError: { code: '23505', constraint: 'IDX_abc' },
      }),
      true,
    );
  });

  it('rejects other errors and non-objects', () => {
    assert.equal(isUniqueViolation({ code: '22P02' }), false);
    assert.equal(isUniqueViolation(new Error('boom')), false);
    assert.equal(isUniqueViolation(null), false);
    assert.equal(isUniqueViolation(undefined), false);
    assert.equal(isUniqueViolation('23505'), false);
  });
});
