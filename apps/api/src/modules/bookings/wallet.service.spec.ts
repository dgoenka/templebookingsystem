import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import { NotImplementedException, NotFoundException } from '@nestjs/common';
import { WalletService } from './wallet.service';
import { BookingEntity } from './entities/booking.entity';

type Row = Record<string, any>;

function makeBooking(over: Row = {}): BookingEntity {
  return Object.assign(new BookingEntity(), {
    id: 'bk-1',
    eventId: 'cfg-1',
    confirmationCode: 'GRB-TEST1234',
    status: 'PAID',
    paymentMethod: 'CARD_SIMULATED',
    payer: { fullName: 'Test User', email: 'test@example.com', phone: '5550100', age: 30 },
    selection: { allDaysAdults: 1, allDaysChildren: 0, allDaysInfants: 0, daySelections: [] },
    pricing: {
      lineItems: [{ key: 'all_days_adult', quantity: 1, unitPrice: 60, subtotal: 60 }],
      familyPassesApplied: 0,
      familyPassSavings: 0,
      totalHeadcountSummary: { allDaysPeople: 1, maxSingleDayPeople: 0, totalProductQty: 0 },
      totalAmount: 60,
      currency: 'USD',
      suggestAllDaysUpgrade: false,
    },
    createdAt: new Date('2026-10-12T00:00:00Z'),
    ...over,
  });
}

function makeService(
  env: Record<string, string> = {},
  bookings: BookingEntity[] = [makeBooking()],
) {
  const repo = {
    findOne: async (opts: { where: Row }) =>
      bookings.find((b) => b.confirmationCode === opts.where.confirmationCode) ?? null,
    update: async (id: string, partial: Row) => {
      const row = bookings.find((b) => b.id === id);
      if (row) Object.assign(row, partial);
      return { affected: row ? 1 : 0 };
    },
  };
  const configService = {
    getActiveConfig: async () => ({ festivalName: 'Test Festival' }),
    getEventBySlugOrId: async () => {
      throw new Error('event deleted');
    },
  };
  const envConfig = { get: (k: string) => env[k] } as never;
  const service = new WalletService(repo as never, configService as never, envConfig);
  return { service, repo, configService };
}

const notImpl = async (p: Promise<unknown>, part: string) =>
  assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof NotImplementedException, String(e));
    assert.ok((e as Error).message.includes(part), (e as Error).message);
    return true;
  });

describe('WalletService unconfigured platforms', () => {
  it('Apple: 501 naming every required env var when nothing is configured', async () => {
    const { service } = makeService();
    await notImpl(
      service.getApplePass('GRB-TEST1234'),
      'APPLE_PASS_TYPE_ID, APPLE_TEAM_ID, APPLE_PASS_CERT_PATH, APPLE_PASS_KEY_PATH, APPLE_WWDR_CERT_PATH',
    );
  });

  it('Apple: partial configuration still 501s (all five vars required)', async () => {
    const { service } = makeService({ APPLE_PASS_TYPE_ID: 'pass.example', APPLE_TEAM_ID: 'TEAM1' });
    await notImpl(service.getApplePass('GRB-TEST1234'), 'Apple Wallet is not configured');
  });

  it('Apple: unconfigured masks 404 (config check runs before booking lookup)', async () => {
    const { service } = makeService();
    await notImpl(service.getApplePass('GRB-DOESNOTEXIST'), 'not configured');
  });

  it('Apple: configured with bogus cert paths fails signing gracefully (501, no partial pass)', async () => {
    const { service } = makeService({
      APPLE_PASS_TYPE_ID: 'pass.example',
      APPLE_TEAM_ID: 'TEAM1',
      APPLE_PASS_CERT_PATH: '/nonexistent/pass-cert.pem',
      APPLE_PASS_KEY_PATH: '/nonexistent/pass-key.pem',
      APPLE_WWDR_CERT_PATH: '/nonexistent/wwdr.pem',
    });
    await notImpl(service.getApplePass('GRB-TEST1234'), 'signing failed');
  });

  it('Google: 501 naming the required env vars when unconfigured or partially configured', async () => {
    const { service } = makeService();
    await notImpl(
      service.getGoogleWalletSaveUrl('GRB-TEST1234'),
      'GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL, GOOGLE_WALLET_PRIVATE_KEY',
    );
    const partial = makeService({ GOOGLE_WALLET_ISSUER_ID: '12345' }).service;
    await notImpl(partial.getGoogleWalletSaveUrl('GRB-TEST1234'), 'not configured');
  });
});

describe('WalletService configured paths', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const googleEnv = {
    GOOGLE_WALLET_ISSUER_ID: '438502286123',
    GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL: 'wallet@temple-project.iam.gserviceaccount.com',
    // Real deployments pass the PEM with literal \n escapes.
    GOOGLE_WALLET_PRIVATE_KEY: pem.replace(/\n/g, '\\n'),
  };

  const decodeJwtPayload = (jwt: string): Row =>
    JSON.parse(
      Buffer.from(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'),
    );

  it('Google: mints a verifiably RS256-signed save URL with pass payload', async () => {
    const { service } = makeService(googleEnv);
    const { saveUrl } = await service.getGoogleWalletSaveUrl('grb-test1234'); // lowercase normalised
    assert.ok(saveUrl.startsWith('https://pay.google.com/gpay/save/'));
    const jwt = saveUrl.slice('https://pay.google.com/gpay/save/'.length);
    const [h, b, s] = jwt.split('.');
    const header = JSON.parse(
      Buffer.from(h.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'),
    );
    assert.deepEqual(header, { alg: 'RS256', typ: 'JWT' });
    const payload = decodeJwtPayload(jwt);
    assert.equal(payload.iss, googleEnv.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL);
    assert.equal(payload.aud, 'google');
    assert.equal(payload.payload.genericObject.id, '438502286123.GRB-TEST1234');
    assert.equal(payload.payload.genericObject.classId, '438502286123.temple_booking_pass');
    assert.equal(payload.payload.genericObject.state, 'ACTIVE');
    assert.equal(payload.payload.genericObject.barcode.value, 'GRB-TEST1234');
    assert.equal(payload.payload.genericObject.cardTitle.defaultMessage.text, 'Temple Festival');

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${h}.${b}`);
    const sig = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    assert.equal(verifier.verify(publicKey, sig), true);
  });

  it('Google: PENDING_COUNTER bookings mint EXPIRED objects', async () => {
    const { service } = makeService(googleEnv, [makeBooking({ status: 'PENDING_COUNTER' })]);
    const { saveUrl } = await service.getGoogleWalletSaveUrl('GRB-TEST1234');
    const jwt = saveUrl.slice('https://pay.google.com/gpay/save/'.length);
    assert.equal(decodeJwtPayload(jwt).payload.genericObject.state, 'EXPIRED');
  });

  it('Google: unknown confirmation code 404s once configured', async () => {
    const { service } = makeService(googleEnv);
    await assert.rejects(service.getGoogleWalletSaveUrl('GRB-MISSING123'), NotFoundException);
    await assert.rejects(service.getGoogleWalletSaveUrl('X'.repeat(30)), NotFoundException);
  });

  it('Google: malformed private key surfaces as a signing error (not a 501)', async () => {
    const { service } = makeService({
      ...googleEnv,
      GOOGLE_WALLET_PRIVATE_KEY: 'not-a-real-key',
    });
    await assert.rejects(service.getGoogleWalletSaveUrl('GRB-TEST1234'), (e: unknown) => {
      assert.ok(e instanceof Error);
      assert.ok(!(e instanceof NotImplementedException));
      return true;
    });
  });

  it('festival name falls back to the generic title when the event was deleted', async () => {
    const { service } = makeService(googleEnv);
    // Booking references cfg-1 whose lookup throws in the fixture above.
    const { saveUrl } = await service.getGoogleWalletSaveUrl('GRB-TEST1234');
    const jwt = saveUrl.slice('https://pay.google.com/gpay/save/'.length);
    assert.equal(
      decodeJwtPayload(jwt).payload.genericObject.cardTitle.defaultMessage.text,
      'Temple Festival',
    );
  });
});

describe('WalletWallet fallback (no own certificates)', () => {
  const restoreFetch = (orig: typeof fetch) => {
    globalThis.fetch = orig;
  };

  it('Apple: returns the vendor .pkpass bytes and posts the booking pass payload', async () => {
    const orig = globalThis.fetch;
    const calls: Array<{ url: string; init: RequestInit }> = [];
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return {
        ok: true,
        json: async () => ({
          serialNumber: 'ser-1',
          applePass: Buffer.from('PK-BYTES').toString('base64'),
          googleSaveUrl: 'https://pay.google.com/gpay/save/xyz',
        }),
      };
    }) as never;
    try {
      const { service } = makeService({ WALLETWALLET_API_KEY: 'ww_test_key' });
      const bytes = await service.getApplePass('GRB-TEST1234');
      assert.equal(bytes.toString(), 'PK-BYTES');
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, 'https://api.walletwallet.dev/api/passes');
      const headers = calls[0].init.headers as Record<string, string>;
      assert.equal(headers.Authorization, 'Bearer ww_test_key');
      const body = JSON.parse(calls[0].init.body as string);
      assert.equal(body.barcodeValue, 'GRB-TEST1234');
      assert.equal(body.barcodeFormat, 'QR');
      assert.equal(body.logoText, 'Temple Festival');
      assert.equal(body.primaryFields[0].value, 'GRB-TEST1234');
    } finally {
      restoreFetch(orig);
    }
  });

  it('Apple: vendor HTTP failure degrades to the graceful 501 (no crash)', async () => {
    const orig = globalThis.fetch;
    globalThis.fetch = (async () => ({ ok: false, status: 500, json: async () => ({}) })) as never;
    try {
      const { service } = makeService({ WALLETWALLET_API_KEY: 'ww_test_key' });
      await notImpl(
        service.getApplePass('GRB-TEST1234'),
        'could not be generated (wallet service error)',
      );
    } finally {
      restoreFetch(orig);
    }
  });

  it('Google: returns the vendor googleSaveUrl without any Google issuer envs', async () => {
    const orig = globalThis.fetch;
    globalThis.fetch = (async () => ({
      ok: true,
      json: async () => ({ googleSaveUrl: 'https://pay.google.com/gpay/save/vendor-link' }),
    })) as never;
    try {
      const { service } = makeService({ WALLETWALLET_API_KEY: 'ww_test_key' });
      const { saveUrl } = await service.getGoogleWalletSaveUrl('GRB-TEST1234');
      assert.equal(saveUrl, 'https://pay.google.com/gpay/save/vendor-link');
    } finally {
      restoreFetch(orig);
    }
  });

  it('Own Apple certificates take precedence: WalletWallet is never called', async () => {
    const orig = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      return { ok: true, json: async () => ({}) };
    }) as never;
    try {
      const { service } = makeService({
        WALLETWALLET_API_KEY: 'ww_test_key',
        APPLE_PASS_TYPE_ID: 'pass.example',
        APPLE_TEAM_ID: 'TEAM1',
        APPLE_PASS_CERT_PATH: '/nonexistent/pass-cert.pem',
        APPLE_PASS_KEY_PATH: '/nonexistent/pass-key.pem',
        APPLE_WWDR_CERT_PATH: '/nonexistent/wwdr.pem',
      });
      await notImpl(service.getApplePass('GRB-TEST1234'), 'signing failed');
      assert.equal(fetchCalls, 0);
    } finally {
      restoreFetch(orig);
    }
  });

  it('honours WALLETWALLET_BASE_URL override (trailing slash trimmed)', async () => {
    const orig = globalThis.fetch;
    const urls: string[] = [];
    globalThis.fetch = (async (url: string) => {
      urls.push(url);
      return {
        ok: true,
        json: async () => ({ applePass: Buffer.from('PK').toString('base64') }),
      };
    }) as never;
    try {
      const { service } = makeService({
        WALLETWALLET_API_KEY: 'k',
        WALLETWALLET_BASE_URL: 'https://wallet.internal.example/',
      });
      await service.getApplePass('GRB-TEST1234');
      assert.equal(urls[0], 'https://wallet.internal.example/api/passes');
    } finally {
      restoreFetch(orig);
    }
  });
});

describe('WalletWallet caching (one creation per booking, persisted on the row)', () => {
  const stubFetchCounting = () => {
    const orig = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return {
        ok: true,
        json: async () => ({
          serialNumber: 'ser-cache',
          applePass: Buffer.from('PK-CACHED').toString('base64'),
          googleSaveUrl: 'https://pay.google.com/gp/v/save/cached',
        }),
      };
    }) as never;
    return { orig, count: () => calls };
  };

  it('reuses the cached pass on repeat Apple downloads (one vendor call total)', async () => {
    const bookings = [makeBooking()];
    const { orig, count } = stubFetchCounting();
    try {
      const { service } = makeService({ WALLETWALLET_API_KEY: 'ww_test_key' }, bookings);
      const first = await service.getApplePass('GRB-TEST1234');
      const second = await service.getApplePass('GRB-TEST1234');
      assert.equal(first.toString(), 'PK-CACHED');
      assert.equal(second.toString(), 'PK-CACHED');
      assert.equal(count(), 1);
      assert.equal(bookings[0].walletPassCache?.applePass, Buffer.from('PK-CACHED').toString('base64'));
    } finally {
      globalThis.fetch = orig;
    }
  });

  it('Apple then Google share the single cached creation', async () => {
    const bookings = [makeBooking()];
    const { orig, count } = stubFetchCounting();
    try {
      const { service } = makeService({ WALLETWALLET_API_KEY: 'ww_test_key' }, bookings);
      await service.getApplePass('GRB-TEST1234');
      const { saveUrl } = await service.getGoogleWalletSaveUrl('GRB-TEST1234');
      assert.equal(saveUrl, 'https://pay.google.com/gp/v/save/cached');
      assert.equal(count(), 1);
    } finally {
      globalThis.fetch = orig;
    }
  });

  it('cache survives a service restart (new instance, same booking rows)', async () => {
    const bookings = [makeBooking()];
    const { orig, count } = stubFetchCounting();
    try {
      const first = makeService({ WALLETWALLET_API_KEY: 'ww_test_key' }, bookings).service;
      await first.getApplePass('GRB-TEST1234');
      const restarted = makeService({ WALLETWALLET_API_KEY: 'ww_test_key' }, bookings).service;
      const bytes = await restarted.getApplePass('GRB-TEST1234');
      assert.equal(bytes.toString(), 'PK-CACHED');
      assert.equal(count(), 1);
    } finally {
      globalThis.fetch = orig;
    }
  });

  it('concurrent first requests share one in-flight creation', async () => {
    const bookings = [makeBooking()];
    const orig = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 30));
      return {
        ok: true,
        json: async () => ({
          serialNumber: 'ser-concurrent',
          applePass: Buffer.from('PK-CONCURRENT').toString('base64'),
          googleSaveUrl: 'https://pay.google.com/gp/v/save/concurrent',
        }),
      };
    }) as never;
    try {
      const { service } = makeService({ WALLETWALLET_API_KEY: 'ww_test_key' }, bookings);
      const [a, b] = await Promise.all([
        service.getApplePass('GRB-TEST1234'),
        service.getGoogleWalletSaveUrl('GRB-TEST1234'),
      ]);
      assert.equal(a.toString(), 'PK-CONCURRENT');
      assert.equal(b.saveUrl, 'https://pay.google.com/gp/v/save/concurrent');
      assert.equal(calls, 1);
    } finally {
      globalThis.fetch = orig;
    }
  });

  it('does not cache vendor failures (next call retries the vendor)', async () => {
    const bookings = [makeBooking()];
    const orig = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      if (calls === 1) return { ok: false, status: 500, json: async () => ({}) };
      return {
        ok: true,
        json: async () => ({
          serialNumber: 'ser-retry',
          applePass: Buffer.from('PK-RETRY').toString('base64'),
          googleSaveUrl: 'https://pay.google.com/gp/v/save/retry',
        }),
      };
    }) as never;
    try {
      const { service } = makeService({ WALLETWALLET_API_KEY: 'ww_test_key' }, bookings);
      await assert.rejects(service.getApplePass('GRB-TEST1234'));
      assert.equal(bookings[0].walletPassCache, undefined);
      const bytes = await service.getApplePass('GRB-TEST1234');
      assert.equal(bytes.toString(), 'PK-RETRY');
      assert.equal(calls, 2);
    } finally {
      globalThis.fetch = orig;
    }
  });
});
