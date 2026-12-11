import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { MailService } from './mail.service';

function fakeEnv(map: Record<string, string> = {}) {
  return { get: (k: string, d?: string) => map[k] ?? d } as never;
}

describe('MailService dev fallback (no SMTP_HOST)', () => {
  let tmp: string;
  let prevNodeEnv: string | undefined;

  before(async () => {
    prevNodeEnv = process.env.NODE_ENV;
    delete process.env.NODE_ENV;
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'garba-mail-test-'));
  });

  after(async () => {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    await fs.rm(tmp, { recursive: true, force: true });
  });

  const readLatestEmail = async () => {
    const dir = path.join(tmp, 'emails');
    const files = (await fs.readdir(dir)).sort();
    assert.ok(files.length > 0, 'expected a dev email file');
    return JSON.parse(await fs.readFile(path.join(dir, files[files.length - 1]), 'utf8'));
  };

  it('writes the message as JSON under LOCAL_STORAGE_PATH/emails with a sanitised recipient filename', async () => {
    const service = new MailService(fakeEnv({ LOCAL_STORAGE_PATH: tmp }));
    await service.sendMail({ to: 'a+b@c.com', subject: 'Hi there', text: 'Body text', html: '<p>Body text</p>' });
    const files = await fs.readdir(path.join(tmp, 'emails'));
    assert.equal(files.length, 1);
    assert.match(files[0], /^.*-a_b_c\.com\.json$/);
    const saved = await readLatestEmail();
    assert.equal(saved.to, 'a+b@c.com');
    assert.equal(saved.subject, 'Hi there');
    assert.equal(saved.text, 'Body text');
    assert.equal(saved.from, 'Temple Events <noreply@templeevents.local>');
    assert.ok(saved.createdAt);
  });

  it('invite email carries role, inviter, sign-in email and a 48h reset link', async () => {
    const service = new MailService(fakeEnv({ LOCAL_STORAGE_PATH: tmp, ADMIN_PORTAL_URL: 'https://admin.example.test/' }));
    await service.sendStaffInviteEmail({
      to: 'new@temple.local',
      fullName: 'New Person',
      roleLabel: 'Senior Volunteer',
      invitedBy: 'Temple Admin',
      resetToken: 'tok+/=',
    });
    const saved = await readLatestEmail();
    assert.equal(saved.subject, 'You are invited to the Temple Staff Portal');
    assert.ok(saved.text.includes('New Person'));
    assert.ok(saved.text.includes('Senior Volunteer'));
    assert.ok(saved.text.includes('Temple Admin'));
    assert.ok(
      saved.text.includes(
        'https://admin.example.test/reset-password?token=tok%2B%2F%3D&invite=1',
      ),
      saved.text,
    );
  });

  it('invite/reset HTML escapes user-controlled fields (no raw markup injection)', async () => {
    const service = new MailService(fakeEnv({ LOCAL_STORAGE_PATH: tmp }));
    await service.sendStaffInviteEmail({
      to: 'x@temple.local',
      fullName: '<script>alert(1)</script>',
      roleLabel: 'Volunteer',
      invitedBy: '<img src=x>',
      resetToken: 'abc123',
    });
    const saved = await readLatestEmail();
    assert.ok(!saved.html.includes('<script>alert(1)</script>'));
    assert.ok(saved.html.includes('&lt;script&gt;'));
    assert.ok(!saved.html.includes('<img src=x>'));
  });

  it('password reset email links to the portal with the raw token and 1-hour copy', async () => {
    const service = new MailService(fakeEnv({ LOCAL_STORAGE_PATH: tmp, ADMIN_PORTAL_URL: 'https://admin.example.test' }));
    await service.sendPasswordResetEmail({ to: 'u@temple.local', fullName: 'User', resetToken: 'deadbeef' });
    const saved = await readLatestEmail();
    assert.equal(saved.subject, 'Temple Staff Portal — Password Recovery');
    assert.ok(saved.text.includes('https://admin.example.test/reset-password?token=deadbeef'));
    assert.ok(saved.text.includes('valid for 1 hour'));
  });

  it('strips trailing slashes from ADMIN_PORTAL_URL and defaults it', async () => {
    const custom = new MailService(fakeEnv({ ADMIN_PORTAL_URL: 'https://admin.example.test///' }));
    assert.equal(custom.getAdminPortalUrl(), 'https://admin.example.test');
    const dflt = new MailService(fakeEnv({}));
    assert.equal(dflt.getAdminPortalUrl(), 'http://localhost:5174');
  });
});

describe('MailService production fail-closed + SMTP path', () => {
  it('throws instead of writing token-bearing mail to disk when SMTP is missing in production', async () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'garba-mail-prod-'));
    try {
      const service = new MailService(fakeEnv({ LOCAL_STORAGE_PATH: tmp }));
      await assert.rejects(
        service.sendMail({ to: 'u@temple.local', subject: 'Reset', text: 'secret token link', html: '<p>x</p>' }),
        /SMTP is not configured/,
      );
      await assert.rejects(() => fs.readdir(path.join(tmp, 'emails')));
    } finally {
      if (prev === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prev;
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('propagates SMTP connection failures when a host is configured (unreachable localhost port)', async () => {
    const service = new MailService(
      fakeEnv({
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: '1',
        SMTP_USER: 'u',
        SMTP_PASS: 'p',
      }),
    );
    await assert.rejects(service.sendMail({ to: 'u@temple.local', subject: 'S', text: 'T', html: '<p>T</p>' }));
  });
});
