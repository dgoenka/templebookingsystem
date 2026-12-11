import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { signStaffToken, verifyStaffToken } from './token.util';
import type { StaffTokenPayload } from './token.util';

const SECRET = 'test-secret-at-least-32-chars-long!!';
const basePayload = {
  sub: 'staff-1',
  username: 'admin@templeevents.local',
  role: 'ADMIN' as const,
  permissions: ['config:update', 'bookings:checkin'] as StaffTokenPayload['permissions'],
};

describe('signStaffToken / verifyStaffToken', () => {
  it('round-trips claims with iat/exp set from the default 12h TTL', () => {
    const before = Math.floor(Date.now() / 1000);
    const token = signStaffToken(basePayload, SECRET);
    const verified = verifyStaffToken(token, SECRET);
    assert.ok(verified);
    assert.equal(verified.sub, 'staff-1');
    assert.equal(verified.username, 'admin@templeevents.local');
    assert.equal(verified.role, 'ADMIN');
    assert.deepEqual(verified.permissions, ['config:update', 'bookings:checkin']);
    assert.ok(verified.iat >= before);
    assert.equal(verified.exp - verified.iat, 60 * 60 * 12);
  });

  it('produces a 3-part base64url JWT with HS256 header', () => {
    const token = signStaffToken(basePayload, SECRET, 60);
    const parts = token.split('.');
    assert.equal(parts.length, 3);
    const header = JSON.parse(
      Buffer.from(parts[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'),
    );
    assert.deepEqual(header, { alg: 'HS256', typ: 'JWT' });
    assert.ok(!/[=+/]/.test(token), 'token must be base64url without padding');
  });

  it('rejects a token signed with a different secret', () => {
    const token = signStaffToken(basePayload, 'another-secret-01234567890123456789');
    assert.equal(verifyStaffToken(token, SECRET), null);
  });

  it('rejects tampered payload and tampered signature', () => {
    const token = signStaffToken(basePayload, SECRET);
    const [h, b, s] = token.split('.');
    const forgedBody = Buffer.from(
      JSON.stringify({ ...basePayload, role: 'ADMIN', iat: 1, exp: 9999999999 }),
    )
      .toString('base64')
      .replace(/=/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
    assert.equal(verifyStaffToken(`${h}.${forgedBody}.${s}`, SECRET), null);
    const badSig = (s[0] === 'A' ? 'B' : 'A') + s.slice(1);
    assert.equal(verifyStaffToken(`${h}.${b}.${badSig}`, SECRET), null);
  });

  it('rejects expired tokens (negative TTL already elapsed)', () => {
    const token = signStaffToken(basePayload, SECRET, -10);
    assert.equal(verifyStaffToken(token, SECRET), null);
  });

  it('rejects malformed tokens without throwing', () => {
    for (const bad of ['', 'abc', 'a.b', 'a.b.c.d', '..', '!!!.@@@.###']) {
      assert.equal(verifyStaffToken(bad, SECRET), null, `token=${bad}`);
    }
  });

  it('round-trips unicode usernames', () => {
    const token = signStaffToken(
      { ...basePayload, username: 'देवी@temple.local' },
      SECRET,
    );
    assert.equal(verifyStaffToken(token, SECRET)?.username, 'देवी@temple.local');
  });
});
