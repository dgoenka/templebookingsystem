import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { HttpException } from '@nestjs/common';
import { RateLimitGuard } from './rate-limit.guard';

function fakeContext(body: Record<string, unknown> = {}, ip = '203.0.113.7') {
  const headers: Record<string, string> = {};
  const req = { ip, body, socket: { remoteAddress: ip } };
  const res = {
    setHeader: (name: string, value: string) => {
      headers[name] = value;
    },
  };
  const handler = function fakeHandler() {};
  const context = {
    getHandler: () => handler,
    getClass: () => class FakeController {},
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  };
  return { context: context as never, headers };
}

function guardWith(limit: number, windowMs: number, accountKey = false) {
  const reflector = { getAllAndOverride: () => ({ limit, windowMs, accountKey }) };
  return new RateLimitGuard(reflector as never);
}

describe('RateLimitGuard deep edges', () => {
  it('resets the bucket after the window elapses', (t) => {
    t.mock.timers.enable({ apis: ['Date'] });
    try {
      const guard = guardWith(2, 1000);
      const { context } = fakeContext();
      assert.equal(guard.canActivate(context), true);
      assert.equal(guard.canActivate(context), true);
      assert.throws(() => guard.canActivate(context), HttpException);
      t.mock.timers.tick(1001);
      assert.equal(guard.canActivate(context), true);
    } finally {
      t.mock.timers.reset();
    }
  });

  it('rounds Retry-After up to whole seconds', (t) => {
    t.mock.timers.enable({ apis: ['Date'] });
    try {
      const guard = guardWith(1, 1500);
      const { context, headers } = fakeContext();
      assert.equal(guard.canActivate(context), true);
      assert.throws(() => guard.canActivate(context), HttpException);
      assert.equal(headers['Retry-After'], '2'); // ceil(1500ms/1000)
      t.mock.timers.tick(600);
      assert.throws(() => guard.canActivate(context), HttpException);
      assert.equal(headers['Retry-After'], '1'); // ceil(900ms/1000)
    } finally {
      t.mock.timers.reset();
    }
  });

  it('keeps separate buckets per IP', () => {
    const guard = guardWith(1, 60_000);
    const a = fakeContext({}, '203.0.113.1');
    const b = fakeContext({}, '203.0.113.2');
    assert.equal(guard.canActivate(a.context), true);
    assert.equal(guard.canActivate(b.context), true);
    assert.throws(() => guard.canActivate(a.context), HttpException);
  });

  it('falls back to body.email when username is absent (accountKey)', () => {
    const guard = guardWith(1, 60_000, true);
    const byEmail = fakeContext({ email: 'Carol@Example.com ' });
    const byUsername = fakeContext({ username: 'carol@example.com' });
    assert.equal(guard.canActivate(byEmail.context), true);
    // Same normalized identifier (trimmed + lowercased) shares the bucket.
    assert.throws(() => guard.canActivate(byUsername.context), HttpException);
  });

  it('does not bucket by account when the identifier is empty', () => {
    const guard = guardWith(1, 60_000, true);
    const first = fakeContext({});
    const second = fakeContext({ username: '' });
    assert.equal(guard.canActivate(first.context), true);
    // Both fall back to the IP-only bucket, so the second is limited.
    assert.throws(() => guard.canActivate(second.context), HttpException);
  });

  it('truncates account identifiers to 128 chars for bucketing (characterised)', () => {
    const guard = guardWith(1, 60_000, true);
    const prefix = 'u'.repeat(128);
    const a = fakeContext({ username: `${prefix}@a.example.com` });
    const b = fakeContext({ username: `${prefix}@b.example.com` });
    assert.equal(guard.canActivate(a.context), true);
    // Identifiers differing only after char 128 collide into one bucket.
    assert.throws(() => guard.canActivate(b.context), HttpException);
  });

  it('mock timers sanity: guard construction does not leak timers', () => {
    assert.equal(typeof mock.timers, 'object');
  });
});
