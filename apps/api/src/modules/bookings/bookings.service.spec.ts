import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { BookingsService } from './bookings.service';
import { BookingEntity } from './entities/booking.entity';

type Row = Record<string, any>;

const CONFIG = {
  id: 'cfg-1',
  festivalName: 'Sharad Navratri Garba Festival 2026',
  slug: 'sharad-navratri-garba-2026',
  currency: 'USD',
  adultMinAge: 12,
  childMinAge: 5,
  payerMinAge: 18,
  dayPassAdultPrice: 15,
  dayPassChildPrice: 8,
  allDaysAdultPrice: 60,
  allDaysChildPrice: 30,
  familyPassPrice: 40,
  familyPassAdults: 2,
  familyPassChildren: 2,
  allDaysEnabled: true,
  products: [{ id: 'product-primary', name: 'Dandiya Sticks', price: 5, isOpenForDistribution: false }],
  festivalDays: [
    { id: 'day-1', date: '2026-10-12', label: 'Night 1', isActive: true },
    { id: 'day-2', date: '2026-10-13', label: 'Night 2', isActive: true },
  ],
};

class FakeBookingRepo {
  rows: BookingEntity[] = [];
  saveCalls = 0;
  findOneCalls = 0;
  failNextSaves: unknown[] = [];
  onSaveFail: (() => void) | null = null;
  forceExistTrue = false;

  create(obj: Row): BookingEntity {
    return Object.assign(new BookingEntity(), obj);
  }

  async save(entity: BookingEntity): Promise<BookingEntity> {
    this.saveCalls += 1;
    if (this.failNextSaves.length > 0) {
      const err = this.failNextSaves.shift();
      const hook = this.onSaveFail;
      this.onSaveFail = null;
      hook?.();
      throw err;
    }
    if (!entity.id) entity.id = `bk-${this.rows.length + 1}`;
    if (!entity.createdAt) entity.createdAt = new Date();
    const idx = this.rows.findIndex((r) => r.id === entity.id);
    if (idx >= 0) this.rows[idx] = entity;
    else this.rows.push(entity);
    return entity;
  }

  async findOne(opts: { where: Row }): Promise<BookingEntity | null> {
    this.findOneCalls += 1;
    const where = opts.where;
    return (
      this.rows.find((r) =>
        Object.entries(where).every(([k, v]) => (r as Row)[k] === v),
      ) ?? null
    );
  }

  async exist(opts: { where: Row }): Promise<boolean> {
    if (this.forceExistTrue) return true;
    return (await this.findOne(opts)) !== null;
  }
}

class FakeStorage {
  objects = new Map<string, string>();
  failPut = false;
  putCalls: Array<{ key: string; content: string }> = [];

  async putObject(key: string, content: Buffer | string): Promise<string> {
    if (this.failPut) throw new Error('storage unavailable');
    const text = content.toString();
    this.objects.set(key, text);
    this.putCalls.push({ key, content: text });
    return key;
  }

  async getObject(key: string): Promise<Buffer | null> {
    const v = this.objects.get(key);
    return v === undefined ? null : Buffer.from(v, 'utf8');
  }

  getProviderName(): string {
    return 'local';
  }
}

function makeService() {
  const repo = new FakeBookingRepo();
  const storage = new FakeStorage();
  const configCalls: string[] = [];
  const configService = {
    getActiveConfig: async () => {
      configCalls.push('active');
      return CONFIG;
    },
    getEventBySlugOrId: async (id: string) => {
      configCalls.push(`byId:${id}`);
      return CONFIG;
    },
  };
  const service = new BookingsService(repo as never, configService as never, storage as never);
  return { service, repo, storage, configCalls };
}

const validPayload = (over: Row = {}) => ({
  payer: { fullName: 'Test User', email: 'test@example.com', phone: '+1 415 555 0132', age: 30 },
  selection: {
    allDaysAdults: 1,
    allDaysChildren: 0,
    allDaysInfants: 0,
    daySelections: [] as never[],
    productSelections: [] as never[],
  },
  paymentMethod: 'CARD_SIMULATED' as const,
  ...over,
});

describe('BookingsService.calculateQuote', () => {
  it('prices from active config without persisting anything', async () => {
    const { service, repo } = makeService();
    const quote = await service.calculateQuote(validPayload().selection);
    assert.equal(quote.totalAmount, 60);
    assert.equal(repo.saveCalls, 0);
    assert.equal(repo.rows.length, 0);
  });

  it('rejects invalid selections with structured issues', async () => {
    const { service } = makeService();
    await assert.rejects(
      service.calculateQuote({
        allDaysAdults: 0,
        allDaysChildren: 0,
        allDaysInfants: 0,
        daySelections: [{ dayId: 'ghost', adults: 1, children: 0, infants: 0 }],
        productSelections: [],
      }),
      (err: unknown) => {
        assert.ok(err instanceof BadRequestException);
        const resp = (err as BadRequestException).getResponse() as Row;
        assert.equal(resp.message, 'Booking validation failed');
        assert.ok(JSON.stringify(resp.issues).includes('invalidDay'));
        return true;
      },
    );
  });

  it('resolves a specific published event when eventId is supplied', async () => {
    const { service, configCalls } = makeService();
    await service.calculateQuote({ ...validPayload().selection, eventId: 'some-slug' });
    assert.deepEqual(configCalls, ['byId:some-slug']);
  });
});

describe('BookingsService.createBooking', () => {
  it('creates a PAID booking with normalised selection and a stored receipt artifact', async () => {
    const { service, repo, storage } = makeService();
    const record = await service.createBooking(
      validPayload({
        selection: {
          allDaysAdults: 0,
          allDaysChildren: 0,
          allDaysInfants: 0,
          daySelections: [
            { dayId: 'day-1', adults: 1, children: 0, infants: 0 },
            { dayId: 'day-1', adults: 1, children: 2, infants: 0 },
          ],
          productSelections: [{ productId: 'product-primary', quantity: 2 }],
        },
      }),
    );
    assert.match(record.confirmationCode, /^GRB-[0-9A-F]{16}$/);
    assert.equal(record.status, 'PAID');
    // Normalised: duplicate day entries merged into one.
    assert.deepEqual(record.selection.daySelections, [
      { dayId: 'day-1', adults: 2, children: 2, infants: 0 },
    ]);
    // 2A+2C bundles to family 40 + product 2*5 = 50
    assert.equal(record.pricing.totalAmount, 50);
    assert.equal(repo.rows.length, 1);
    const receipt = JSON.parse(storage.objects.get(`receipts/${record.confirmationCode}.json`)!);
    assert.equal(receipt.confirmationCode, record.confirmationCode);
    assert.equal(receipt.storageProvider, 'local');
    assert.equal(receipt.festivalName, CONFIG.festivalName);
  });

  it('maps COUNTER_RESERVED to PENDING_COUNTER', async () => {
    const { service } = makeService();
    const record = await service.createBooking(
      validPayload({ paymentMethod: 'COUNTER_RESERVED' }),
    );
    assert.equal(record.status, 'PENDING_COUNTER');
  });

  it('rejects an under-age payer with structured issues and persists nothing', async () => {
    const { service, repo } = makeService();
    await assert.rejects(
      service.createBooking(
        validPayload({
          payer: { fullName: 'Young', email: 'y@e.com', phone: '5550100', age: 17 },
        }),
      ),
      BadRequestException,
    );
    assert.equal(repo.rows.length, 0);
  });

  it('replays the same booking for a repeated idempotency key + payload', async () => {
    const { service, repo } = makeService();
    const key = '123e4567-e89b-12d3-a456-426614174000';
    const first = await service.createBooking(validPayload(), key);
    const second = await service.createBooking(validPayload(), key);
    assert.equal(second.confirmationCode, first.confirmationCode);
    assert.equal(repo.rows.length, 1);
    assert.equal(repo.saveCalls, 1);
  });

  it('replays when the retry reorders days or splits/merges duplicate entries', async () => {
    const { service, repo } = makeService();
    const key = '123e4567-e89b-12d3-a456-426614174001';
    const first = await service.createBooking(
      validPayload({
        selection: {
          allDaysAdults: 0,
          allDaysChildren: 0,
          allDaysInfants: 0,
          daySelections: [
            { dayId: 'day-1', adults: 2, children: 0, infants: 0 },
            { dayId: 'day-2', adults: 1, children: 0, infants: 0 },
          ],
          productSelections: [],
        },
      }),
      key,
    );
    const retry = await service.createBooking(
      validPayload({
        selection: {
          allDaysAdults: 0,
          allDaysChildren: 0,
          allDaysInfants: 0,
          daySelections: [
            { dayId: 'day-2', adults: 1, children: 0, infants: 0 },
            { dayId: 'day-1', adults: 1, children: 0, infants: 0 },
            { dayId: 'day-1', adults: 1, children: 0, infants: 0 },
          ],
          productSelections: [],
        },
      }),
      key,
    );
    assert.equal(retry.confirmationCode, first.confirmationCode);
    assert.equal(repo.rows.length, 1);
  });

  it('replays when the retry only reformats the phone number', async () => {
    const { service, repo } = makeService();
    const key = '123e4567-e89b-12d3-a456-426614174002';
    const first = await service.createBooking(validPayload(), key);
    const retry = await service.createBooking(
      validPayload({
        payer: { fullName: 'Test User', email: 'test@example.com', phone: '+14155550132', age: 30 },
      }),
      key,
    );
    assert.equal(retry.confirmationCode, first.confirmationCode);
    assert.equal(repo.rows.length, 1);
  });

  it('conflicts (409) when the same key is reused for a genuinely different payload', async () => {
    const { service } = makeService();
    const key = '123e4567-e89b-12d3-a456-426614174003';
    await service.createBooking(validPayload(), key);
    await assert.rejects(
      service.createBooking(
        validPayload({
          payer: { fullName: 'Other', email: 'other@example.com', phone: '+1 415 555 0132', age: 30 },
        }),
        key,
      ),
      (err: unknown) =>
        err instanceof ConflictException && /different booking/.test((err as Error).message),
    );
  });

  it('ignores malformed idempotency keys (two creates, two bookings)', async () => {
    const { service, repo } = makeService();
    const a = await service.createBooking(validPayload(), 'short');
    const b = await service.createBooking(validPayload(), 'short');
    assert.notEqual(a.confirmationCode, b.confirmationCode);
    assert.equal(repo.rows.length, 2);
  });

  it('retries with a fresh confirmation code after a unique-violation race', async () => {
    const { service, repo } = makeService();
    repo.failNextSaves = [{ code: '23505' }];
    const record = await service.createBooking(validPayload());
    assert.equal(repo.saveCalls, 2);
    assert.equal(repo.rows.length, 1);
    assert.match(record.confirmationCode, /^GRB-/);
  });

  it('returns the winning booking when an idempotent race loses the insert', async () => {
    const { service, repo } = makeService();
    const key = '123e4567-e89b-12d3-a456-426614174004';
    // First save loses the unique-key race; a concurrent request's row
    // (same key, no stored hash) appears — the retry loop must replay it.
    repo.failNextSaves = [{ code: '23505' }];
    repo.onSaveFail = () => {
      repo.rows.push(
        Object.assign(new BookingEntity(), {
          id: 'winner-id',
          confirmationCode: 'GRB-WINNERCODE1234',
          idempotencyKey: key,
          status: 'PAID',
          paymentMethod: 'CARD_SIMULATED',
          payer: { fullName: 'Test User', email: 'test@example.com', phone: '+1 415 555 0132', age: 30 },
          selection: { allDaysAdults: 1, allDaysChildren: 0, allDaysInfants: 0, daySelections: [] },
          pricing: { lineItems: [], totalAmount: 60, currency: 'USD' },
          createdAt: new Date(),
        }),
      );
    };
    const record = await service.createBooking(validPayload(), key);
    assert.equal(record.confirmationCode, 'GRB-WINNERCODE1234');
    assert.equal(repo.saveCalls, 1);
    assert.equal(repo.rows.length, 1);
  });

  it('conflicts after 5 exhausted unique-violation attempts', async () => {
    const { service, repo } = makeService();
    repo.failNextSaves = Array.from({ length: 5 }, () => ({ code: '23505' }));
    await assert.rejects(service.createBooking(validPayload()), ConflictException);
    assert.ok(repo.saveCalls >= 5);
  });

  it('still returns the booking when receipt storage fails', async () => {
    const { service, storage } = makeService();
    storage.failPut = true;
    const record = await service.createBooking(validPayload());
    assert.equal(record.status, 'PAID');
    const regenerated = await service.getReceiptContent(record.confirmationCode);
    assert.ok(regenerated.includes(record.confirmationCode));
  });

  it('falls back to a UUID-shaped code when random codes keep existing', async () => {
    const { service, repo } = makeService();
    repo.forceExistTrue = true;
    const record = await service.createBooking(validPayload());
    assert.match(record.confirmationCode, /^GRB-[0-9A-F]{16}$/);
  });
});

describe('BookingsService lookups and receipts', () => {
  it('normalises confirmation codes (trim + uppercase) before querying', async () => {
    const { service } = makeService();
    const created = await service.createBooking(validPayload());
    const found = await service.findByConfirmationCode(`  ${created.confirmationCode.toLowerCase()} `);
    assert.equal(found.confirmationCode, created.confirmationCode);
  });

  it('404s over-long codes without querying, and unknown codes after querying', async () => {
    const { service, repo } = makeService();
    const before = repo.findOneCalls;
    await assert.rejects(service.findByConfirmationCode('X'.repeat(25)), NotFoundException);
    assert.equal(repo.findOneCalls, before);
    await assert.rejects(service.findByConfirmationCode('GRB-DOESNOTEXIST1'), NotFoundException);
    assert.ok(repo.findOneCalls > before);
  });

  it('public lookup strips internal staff/storage fields only', async () => {
    const { service, repo } = makeService();
    const created = await service.createBooking(validPayload());
    repo.rows[0].paidByUserId = 'staff-9';
    repo.rows[0].paidByUsername = 'vol1';
    repo.rows[0].paidByFullName = 'Vol One';
    const pub = (await service.findPublicByConfirmationCode(created.confirmationCode)) as Row;
    for (const k of ['paidByUserId', 'paidByUsername', 'paidByFullName', 'receiptStorageKey']) {
      assert.equal(k in pub, false, k);
    }
    assert.equal(pub.confirmationCode, created.confirmationCode);
    assert.equal(pub.payer.email, 'test@example.com');
  });

  it('serves the stored receipt artifact verbatim when present', async () => {
    const { service, storage } = makeService();
    const created = await service.createBooking(validPayload());
    const stored = storage.objects.get(`receipts/${created.confirmationCode}.json`);
    assert.ok(stored);
    assert.equal(await service.getReceiptContent(created.confirmationCode), stored);
  });

  it('renders a PDF receipt with festival name, totals, savings line and fallback title', async () => {
    const { service } = makeService();
    const created = await service.createBooking(
      validPayload({
        selection: {
          allDaysAdults: 0,
          allDaysChildren: 0,
          allDaysInfants: 0,
          daySelections: [{ dayId: 'day-1', adults: 2, children: 2, infants: 0 }],
          productSelections: [],
        },
      }),
    );
    const pdf = (await service.getReceiptPdf(created.confirmationCode)).toString('latin1');
    assert.ok(pdf.startsWith('%PDF'));
    assert.ok(pdf.includes('Sharad Navratri Garba Festival 2026'));
    assert.ok(pdf.includes(created.confirmationCode));
    assert.ok(pdf.includes('Family Pass savings: -6.00 USD'));

    const { service: orphanService, repo: orphanRepo } = makeService();
    const orphan = await orphanService.createBooking(validPayload());
    // Simulate a booking whose event was deleted: config lookup now fails.
    (orphanService as Row).configService = {
      getActiveConfig: async () => {
        throw new Error('gone');
      },
      getEventBySlugOrId: async () => {
        throw new Error('gone');
      },
    };
    void orphanRepo;
    const fallbackPdf = (await orphanService.getReceiptPdf(orphan.confirmationCode)).toString('latin1');
    assert.ok(fallbackPdf.includes('Temple Festival'));
  });
});
