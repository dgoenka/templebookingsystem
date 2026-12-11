import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from './password.util';

describe('password.util', () => {
  it('hashes in salt:hash hex format with a 16-byte salt and 64-byte key', async () => {
    const hash = await hashPassword('correct horse battery staple');
    const [salt, key] = hash.split(':');
    assert.equal(salt.length, 32);
    assert.equal(key.length, 128);
    assert.match(salt, /^[0-9a-f]+$/);
    assert.match(key, /^[0-9a-f]+$/);
  });

  it('verifies the correct password and rejects wrong ones', async () => {
    const hash = await hashPassword('s3cret!');
    assert.equal(await verifyPassword('s3cret!', hash), true);
    assert.equal(await verifyPassword('s3cret?', hash), false);
    assert.equal(await verifyPassword('', hash), false);
  });

  it('uses a fresh random salt per hash (same password, different hashes)', async () => {
    const a = await hashPassword('same-password');
    const b = await hashPassword('same-password');
    assert.notEqual(a, b);
    assert.equal(await verifyPassword('same-password', a), true);
    assert.equal(await verifyPassword('same-password', b), true);
  });

  it('supports unicode and long passwords', async () => {
    const pw = 'pässwörd-🔑-' + 'x'.repeat(200);
    const hash = await hashPassword(pw);
    assert.equal(await verifyPassword(pw, hash), true);
    assert.equal(await verifyPassword(pw + '!', hash), false);
  });

  it('rejects malformed stored hashes without throwing', async () => {
    const malformed = ['', 'no-colon-here', ':deadbeef', 'abcd:', 'zz:zz', 'abcd:abc'];
    for (const stored of malformed) {
      assert.equal(await verifyPassword('whatever', stored), false, `stored=${stored}`);
    }
  });

  it('rejects a tampered hash of the correct length', async () => {
    const hash = await hashPassword('hunter2');
    const [salt, key] = hash.split(':');
    const flipped = (key[0] === '0' ? '1' : '0') + key.slice(1);
    assert.equal(await verifyPassword('hunter2', `${salt}:${flipped}`), false);
  });

  it('DUMMY_PASSWORD_HASH has the exact shape verifyPassword expects (timing parity)', async () => {
    const [salt, key] = DUMMY_PASSWORD_HASH.split(':');
    assert.equal(salt.length, 32);
    assert.equal(key.length, 128);
    // Must run the full derivation path and simply not match.
    assert.equal(await verifyPassword('anything', DUMMY_PASSWORD_HASH), false);
    assert.equal(await verifyPassword('', DUMMY_PASSWORD_HASH), false);
  });
});
