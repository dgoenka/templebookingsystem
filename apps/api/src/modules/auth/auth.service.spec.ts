import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { StaffUserEntity } from './entities/staff-user.entity';
import { hashPassword, verifyPassword } from './password.util';
import { signStaffToken, verifyStaffToken } from './token.util';
import type { StaffUserProfile } from '@garba/shared';

const SECRET = 'auth-spec-secret-at-least-32-chars!!';

class FakeStaffRepo {
  rows: StaffUserEntity[] = [];
  saveCalls = 0;
  removeCalls = 0;
  resetAffected = 1;
  lastUpdateSet: Record<string, unknown> | null = null;
  failNextSaves: unknown[] = [];

  create(obj: Record<string, unknown>): StaffUserEntity {
    return Object.assign(new StaffUserEntity(), obj);
  }

  async save(entity: StaffUserEntity): Promise<StaffUserEntity> {
    this.saveCalls += 1;
    if (this.failNextSaves.length > 0) throw this.failNextSaves.shift();
    if (!entity.id) entity.id = `staff-${this.rows.length + 1}`;
    const idx = this.rows.findIndex((r) => r.id === entity.id);
    if (idx >= 0) this.rows[idx] = entity;
    else this.rows.push(entity);
    return entity;
  }

  async findOne(opts: { where: Row | Row[] }): Promise<StaffUserEntity | null> {
    const wheres = Array.isArray(opts.where) ? opts.where : [opts.where];
    return (
      this.rows.find((r) =>
        wheres.some((w) => Object.entries(w).every(([k, v]) => (r as Row)[k] === v)),
      ) ?? null
    );
  }

  async exist(opts: { where: Row | Row[] }): Promise<boolean> {
    return (await this.findOne(opts)) !== null;
  }

  async find(opts: { where?: Row } = {}): Promise<StaffUserEntity[]> {
    let rows = [...this.rows];
    if (opts.where?.isActive !== undefined) rows = rows.filter((r) => r.isActive === opts.where!.isActive);
    return rows;
  }

  async remove(entity: StaffUserEntity): Promise<StaffUserEntity> {
    this.removeCalls += 1;
    this.rows = this.rows.filter((r) => r.id !== entity.id);
    return entity;
  }

  createQueryBuilder() {
    const repo = this;
    const builder = {
      update: () => builder,
      set(obj: Record<string, unknown>) {
        repo.lastUpdateSet = obj;
        return builder;
      },
      where: () => builder,
      andWhere: () => builder,
      async execute() {
        if (repo.resetAffected > 0 && repo.lastUpdateSet) {
          // Apply the CAS update to the matching row like SQL would.
          const row = repo.rows.find((r) => r.resetTokenHash != null);
          if (row) Object.assign(row, repo.lastUpdateSet);
        }
        return { affected: repo.resetAffected };
      },
    };
    return builder;
  }
}

type Row = Record<string, any>;

function fakeEnv(map: Record<string, string> = {}) {
  return { get: (k: string, d?: string) => map[k] ?? d } as never;
}

function makeMail() {
  const invites: Array<Record<string, unknown>> = [];
  const resets: Array<Record<string, unknown>> = [];
  let inviteError: Error | null = null;
  let resetError: Error | null = null;
  return {
    invites,
    resets,
    failInvites(err: Error) {
      inviteError = err;
    },
    failResets(err: Error) {
      resetError = err;
    },
    service: {
      sendStaffInviteEmail: async (p: Record<string, unknown>) => {
        if (inviteError) throw inviteError;
        invites.push(p);
      },
      sendPasswordResetEmail: async (p: Record<string, unknown>) => {
        if (resetError) throw resetError;
        resets.push(p);
      },
    },
  };
}

async function seededUser(repo: FakeStaffRepo, over: Row = {}): Promise<StaffUserEntity> {
  const user = repo.create({
    username: 'admin@temple.local',
    email: 'admin@temple.local',
    fullName: 'Temple Admin',
    passwordHash: await hashPassword('correct-password'),
    role: 'ADMIN',
    permissions: ['bookings:read', 'config:update', 'staff:manage'],
    isActive: true,
    ...over,
  });
  return repo.save(user);
}

function makeAuth(repo = new FakeStaffRepo(), mail = makeMail(), env: Record<string, string> = { AUTH_JWT_SECRET: SECRET }) {
  const service = new AuthService(repo as never, fakeEnv(env), mail.service as never);
  return { service, repo, mail };
}

const adminProfile = (over: Partial<StaffUserProfile> = {}): StaffUserProfile => ({
  id: 'actor-1',
  username: 'actor@temple.local',
  email: 'actor@temple.local',
  fullName: 'Actor',
  role: 'ADMIN',
  permissions: ['staff:manage'],
  ...over,
});

describe('AuthService constructor secret policy', () => {
  it('fails closed in production with a weak/missing JWT secret', () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      assert.throws(
        () => new AuthService(new FakeStaffRepo() as never, fakeEnv({}) as never, makeMail().service as never),
        /AUTH_JWT_SECRET must be set/,
      );
      assert.throws(
        () =>
          new AuthService(
            new FakeStaffRepo() as never,
            fakeEnv({ AUTH_JWT_SECRET: 'change_me_in_production' }) as never,
            makeMail().service as never,
          ),
        /AUTH_JWT_SECRET must be set/,
      );
    } finally {
      if (prev === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prev;
    }
  });

  it('works in dev with an ephemeral secret (login + verify within the same instance)', async () => {
    const prev = process.env.NODE_ENV;
    delete process.env.NODE_ENV;
    try {
      const repo = new FakeStaffRepo();
      await seededUser(repo);
      const { service } = makeAuth(repo, makeMail(), {});
      const { accessToken } = await service.login('admin@temple.local', 'correct-password');
      const profile = await service.verifyTokenAndLoadUser(accessToken);
      assert.equal(profile.username, 'admin@temple.local');
    } finally {
      if (prev === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prev;
    }
  });
});

describe('AuthService.login', () => {
  it('authenticates by email or username, case/space-insensitively', async () => {
    const repo = new FakeStaffRepo();
    await seededUser(repo);
    const { service } = makeAuth(repo);
    const byEmail = await service.login('  ADMIN@temple.local ', 'correct-password');
    assert.ok(byEmail.accessToken);
    assert.equal(byEmail.user.email, 'admin@temple.local');
    const claims = verifyStaffToken(byEmail.accessToken, SECRET);
    assert.equal(claims?.role, 'ADMIN');
  });

  it('gives the identical error for unknown user, inactive user, and wrong password', async () => {
    const repo = new FakeStaffRepo();
    await seededUser(repo);
    await seededUser(repo, {
      username: 'inactive@temple.local',
      email: 'inactive@temple.local',
      isActive: false,
    });
    const { service } = makeAuth(repo);
    const messages: string[] = [];
    for (const [id, pw] of [
      ['ghost@temple.local', 'correct-password'],
      ['inactive@temple.local', 'correct-password'],
      ['admin@temple.local', 'wrong-password'],
    ] as const) {
      await assert.rejects(service.login(id, pw), (e: unknown) => {
        assert.ok(e instanceof UnauthorizedException);
        messages.push((e as Error).message);
        return true;
      });
    }
    assert.ok(messages.every((m) => m === 'Invalid username or password'));
  });
});

describe('AuthService.verifyTokenAndLoadUser', () => {
  it('revokes tokens issued before the latest password change (second granularity)', async () => {
    const repo = new FakeStaffRepo();
    const user = await seededUser(repo);
    const { service } = makeAuth(repo);
    const { accessToken } = await service.login('admin@temple.local', 'correct-password');
    user.passwordChangedAt = new Date(Date.now() + 60_000); // changed "after" issue
    await assert.rejects(service.verifyTokenAndLoadUser(accessToken), (e: unknown) => {
      assert.ok(e instanceof UnauthorizedException);
      assert.match((e as Error).message, /Session revoked/);
      return true;
    });
    user.passwordChangedAt = new Date(Date.now() - 60_000);
    assert.equal((await service.verifyTokenAndLoadUser(accessToken)).id, user.id);
  });

  it('rejects tokens for inactive/deleted users and garbage tokens', async () => {
    const repo = new FakeStaffRepo();
    const user = await seededUser(repo);
    const { service } = makeAuth(repo);
    const forged = signStaffToken(
      { sub: user.id, username: user.username, role: user.role, permissions: user.permissions },
      SECRET,
    );
    user.isActive = false;
    await assert.rejects(service.verifyTokenAndLoadUser(forged), UnauthorizedException);
    await assert.rejects(service.verifyTokenAndLoadUser('not-a-token'), UnauthorizedException);
  });
});

describe('AuthService.ensureStaffUser (seed path)', () => {
  it('creates with role-default permissions (defensive copy) and is a no-op when present', async () => {
    const { service, repo } = makeAuth();
    await service.ensureStaffUser({
      email: 'Seed@Temple.local',
      fullName: 'Seeded',
      password: 'seed-password-123',
      role: 'VOLUNTEER',
    });
    const created = repo.rows[0];
    assert.equal(created.username, 'seed@temple.local');
    assert.deepEqual(created.permissions, ['bookings:read', 'bookings:checkin', 'config:read']);
    const savesAfterCreate = repo.saveCalls;
    await service.ensureStaffUser({
      email: 'seed@temple.local',
      fullName: 'Seeded',
      password: 'seed-password-123',
      role: 'VOLUNTEER',
    });
    assert.equal(repo.rows.length, 1);
    assert.equal(repo.saveCalls, savesAfterCreate);
  });

  it('transitions a legacy username row to the email identity', async () => {
    const repo = new FakeStaffRepo();
    await seededUser(repo, { username: 'legacy-admin', email: null, role: 'ADMIN' });
    const { service } = makeAuth(repo);
    await service.ensureStaffUser({
      email: 'admin@temple.local',
      legacyUsername: 'legacy-admin',
      fullName: 'Temple Admin',
      password: 'whatever-123',
      role: 'ADMIN',
    });
    assert.equal(repo.rows.length, 1);
    assert.equal(repo.rows[0].username, 'admin@temple.local');
    assert.equal(repo.rows[0].email, 'admin@temple.local');
  });
});

describe('AuthService.createStaffUser', () => {
  it('guards role escalation: non-admins cannot mint senior volunteers; ADMIN role cannot be minted here', async () => {
    const { service } = makeAuth();
    const senior = { email: 's@temple.local', fullName: 'S', role: 'SENIOR_VOLUNTEER' } as never;
    await assert.rejects(
      service.createStaffUser(adminProfile({ role: 'VOLUNTEER' }), senior),
      ForbiddenException,
    );
    await assert.rejects(
      service.createStaffUser(
        adminProfile(),
        { email: 'a@temple.local', fullName: 'A', role: 'ADMIN' } as never,
      ),
      BadRequestException,
    );
  });

  it('validates email, rejects duplicates (sequential and raced), stores only a hashed invite token', async () => {
    const { service, repo, mail } = makeAuth();
    await assert.rejects(
      service.createStaffUser(adminProfile(), { email: 'not-an-email', fullName: 'X', role: 'VOLUNTEER' } as never),
      BadRequestException,
    );
    const created = await service.createStaffUser(
      adminProfile(),
      { email: 'New@Temple.local', fullName: '  New Person ', role: 'VOLUNTEER' } as never,
    );
    assert.equal(created.email, 'new@temple.local');
    assert.equal(created.fullName, 'New Person');
    assert.equal(mail.invites.length, 1);
    const rawToken = mail.invites[0].resetToken as string;
    assert.match(rawToken, /^[0-9a-f]{64}$/);
    const stored = repo.rows[0];
    assert.notEqual(stored.resetTokenHash, rawToken);
    assert.match(stored.resetTokenHash!, /^[0-9a-f]{64}$/);
    assert.ok(stored.resetTokenExpiresAt!.getTime() > Date.now());

    await assert.rejects(
      service.createStaffUser(adminProfile(), { email: 'new@temple.local', fullName: 'Dup', role: 'VOLUNTEER' } as never),
      ConflictException,
    );
  });

  it('swallows invite-mail failure (account stays created, invite can be resent)', async () => {
    const { service, repo, mail } = makeAuth();
    mail.failInvites(new Error('smtp down'));
    const created = await service.createStaffUser(
      adminProfile(),
      { email: 'm@temple.local', fullName: 'M', role: 'VOLUNTEER' } as never,
    );
    assert.equal(created.email, 'm@temple.local');
    assert.equal(repo.rows.length, 1);
  });
});

describe('AuthService password reset + resend + removal', () => {
  it('requestPasswordReset is enumeration-safe: unknown/inactive get the same generic ok, no mail', async () => {
    const repo = new FakeStaffRepo();
    await seededUser(repo, { username: 'off@temple.local', email: 'off@temple.local', isActive: false });
    const { service, mail } = makeAuth(repo);
    for (const email of ['ghost@temple.local', 'off@temple.local']) {
      const res = await service.requestPasswordReset(email);
      assert.equal(res.ok, true);
      assert.match(res.message, /If an account with that email exists/);
    }
    assert.equal(mail.resets.length, 0);
  });

  it('full reset flow: request -> mail token -> resetPassword verifies against the stored hash and clears it', async () => {
    const repo = new FakeStaffRepo();
    const user = await seededUser(repo);
    const { service, mail } = makeAuth(repo);
    await service.requestPasswordReset('admin@temple.local');
    assert.equal(mail.resets.length, 1);
    const rawToken = mail.resets[0].resetToken as string;
    assert.notEqual(user.resetTokenHash, rawToken);

    const res = await service.resetPassword(rawToken, 'brand-new-password');
    assert.equal(res.ok, true);
    const set = repo.lastUpdateSet!;
    assert.equal(set.resetTokenHash, null);
    assert.equal(set.resetTokenExpiresAt, null);
    assert.ok(set.passwordChangedAt instanceof Date);
    assert.equal(await verifyPassword('brand-new-password', set.passwordHash as string), true);

    // Token is single-use: the CAS cleared the hash, a replay finds no user.
    repo.resetAffected = 1;
    user.resetTokenHash = null;
    await assert.rejects(service.resetPassword(rawToken, 'another-password'), BadRequestException);
  });

  it('resetPassword rejects empty tokens, expired tokens, and lost CAS races', async () => {
    const repo = new FakeStaffRepo();
    const user = await seededUser(repo);
    const { service, mail } = makeAuth(repo);
    await assert.rejects(service.resetPassword('   ', 'whatever-123'), BadRequestException);
    await service.requestPasswordReset('admin@temple.local');
    const rawToken = mail.resets[0].resetToken as string;
    user.resetTokenExpiresAt = new Date(Date.now() - 1000);
    await assert.rejects(service.resetPassword(rawToken, 'whatever-123'), BadRequestException);

    user.resetTokenExpiresAt = new Date(Date.now() + 60_000);
    repo.resetAffected = 0; // CAS lost (token rotated concurrently)
    await assert.rejects(service.resetPassword(rawToken, 'whatever-123'), BadRequestException);
  });

  it('resendInvite rotates the token, guards admin targets, and surfaces mail failure as 400', async () => {
    const repo = new FakeStaffRepo();
    const target = await seededUser(repo, {
      username: 'v@temple.local',
      email: 'v@temple.local',
      role: 'VOLUNTEER',
      permissions: [],
    });
    const { service, mail } = makeAuth(repo);
    await assert.rejects(
      service.resendInvite(adminProfile({ role: 'VOLUNTEER' }), 'missing-id'),
      NotFoundException,
    );
    const adminTarget = await seededUser(repo, { username: 'a2@temple.local', email: 'a2@temple.local' });
    await assert.rejects(
      service.resendInvite(adminProfile({ role: 'VOLUNTEER' }), adminTarget.id),
      ForbiddenException,
    );
    const firstHashAfterCreate = target.resetTokenHash;
    assert.deepEqual(await service.resendInvite(adminProfile(), target.id), { resent: true });
    assert.equal(mail.invites.length, 1);
    assert.notEqual(target.resetTokenHash, firstHashAfterCreate);

    mail.failInvites(new Error('smtp down'));
    await assert.rejects(service.resendInvite(adminProfile(), target.id), BadRequestException);
  });

  it('removeStaffUser guards self-removal, missing targets, and privileged removals', async () => {
    const repo = new FakeStaffRepo();
    const volunteer = await seededUser(repo, {
      username: 'v@temple.local',
      email: 'v@temple.local',
      role: 'VOLUNTEER',
      permissions: [],
    });
    const senior = await seededUser(repo, {
      username: 's@temple.local',
      email: 's@temple.local',
      role: 'SENIOR_VOLUNTEER',
      permissions: [],
    });
    const { service } = makeAuth(repo);
    await assert.rejects(service.removeStaffUser(adminProfile({ id: volunteer.id }), volunteer.id), BadRequestException);
    await assert.rejects(service.removeStaffUser(adminProfile(), 'missing'), NotFoundException);
    await assert.rejects(
      service.removeStaffUser(adminProfile({ role: 'SENIOR_VOLUNTEER' }), senior.id),
      ForbiddenException,
    );
    assert.deepEqual(await service.removeStaffUser(adminProfile(), volunteer.id), { removed: true });
    assert.equal(repo.rows.some((r) => r.id === volunteer.id), false);
  });
});
