import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { HttpException } from '@nestjs/common';
import { RateLimitGuard } from './rate-limit.guard';

function fakeContext(body: Record<string, unknown> = {}) {
  const headers: Record<string, string> = {};
  const req = { ip: '203.0.113.7', body };
  const res = {
    setHeader: (name: string, value: string) => {
      headers[name] = value;
    },
  };
  const handler = function fakeHandler() {};
  const context = {
    getHandler: () => handler,
    getClass: () => class FakeController {},
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
  };
  return { context: context as never, handler, headers };
}

function guardWithLimit(limit: number, windowMs = 60_000, accountKey = false) {
  const reflector = {
    getAllAndOverride: () => ({ limit, windowMs, accountKey }),
  };
  return new RateLimitGuard(reflector as never);
}

describe('RateLimitGuard', () => {
  it('allows requests without metadata', () => {
    const reflector = { getAllAndOverride: () => undefined };
    const guard = new RateLimitGuard(reflector as never);
    const { context } = fakeContext();
    assert.equal(guard.canActivate(context), true);
  });

  it('allows up to the limit, then rejects with 429 + Retry-After', () => {
    const guard = guardWithLimit(3);
    const { context, headers } = fakeContext();
    assert.equal(guard.canActivate(context), true);
    assert.equal(guard.canActivate(context), true);
    assert.equal(guard.canActivate(context), true);
    assert.throws(
      () => guard.canActivate(context),
      (err: unknown) => err instanceof HttpException && err.getStatus() === 429,
    );
    assert.ok(Number(headers['Retry-After']) >= 1);
  });

  it('buckets by account identifier when accountKey is enabled', () => {
    const guard = guardWithLimit(1, 60_000, true);
    const alice = fakeContext({ username: 'alice@example.com' });
    const bob = fakeContext({ username: 'bob@example.com' });
    assert.equal(guard.canActivate(alice.context), true);
    assert.equal(guard.canActivate(bob.context), true);
    assert.throws(() => guard.canActivate(alice.context), HttpException);
  });
});
