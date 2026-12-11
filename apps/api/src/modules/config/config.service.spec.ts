import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { OptimisticLockVersionMismatchError } from 'typeorm';
import { FestivalConfigService } from './config.service';

type Row = Record<string, any>;

function validRow(over: Row = {}): Row {
  return {
    id: 'cfg-1',
    slug: 'test-event',
    defaultLocale: 'en',
    translations: {},
    festivalName: 'Test Event',
    tagline: 'Tag',
    shortTagline: 'Short',
    description: 'Desc',
    heroImageUrl: '/images/garba-hero.jpg',
    galleryImageUrls: ['/images/garba-hero.jpg'],
    products: [
      { id: 'product-primary', name: 'Dandiya Sticks', price: 5, isOpenForDistribution: false },
    ],
    isPublished: true,
    displayOrder: 0,
    currency: 'USD',
    adultMinAge: 12,
    childMinAge: 5,
    payerMinAge: 18,
    dayPassAdultPrice: 15,
    dayPassChildPrice: 8,
    allDaysEnabled: true,
    allDaysAdultPrice: 60,
    allDaysChildPrice: 30,
    familyPassPrice: 40,
    familyPassAdults: 2,
    familyPassChildren: 2,
    festivalDays: [
      { id: 'day-1', date: '2026-10-12', label: 'Night 1', isActive: true },
      { id: 'day-2', date: '2026-10-13', label: 'Night 2', isActive: true },
    ],
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...over,
  };
}

class FakeConfigRepo {
  rows: Row[] = [];
  saveCalls = 0;
  failNextSaves: unknown[] = [];
  bookingsCount = 0;
  findQueue: Row[][] | null = null;

  create(obj: Row): Row {
    return { ...obj };
  }

  merge(entity: Row, dto: Row): Row {
    return Object.assign(entity, dto);
  }

  async save(entity: Row): Promise<Row> {
    this.saveCalls += 1;
    if (this.failNextSaves.length > 0) throw this.failNextSaves.shift();
    if (!entity.id) entity.id = `cfg-${this.rows.length + 1}`;
    const idx = this.rows.findIndex((r) => r.id === entity.id);
    if (idx >= 0) this.rows[idx] = entity;
    else this.rows.push(entity);
    return entity;
  }

  private matches(row: Row, where: Row): boolean {
    return Object.entries(where).every(([k, v]) => row[k] === v);
  }

  async find(opts: { where?: Row; order?: Row; take?: number } = {}): Promise<Row[]> {
    if (this.findQueue && this.findQueue.length > 0) return this.findQueue.shift()!;
    let rows = [...this.rows];
    const where = opts.where;
    if (where?.isPublished !== undefined) {
      rows = rows.filter((r) => r.isPublished === where.isPublished);
    }
    const order = opts.order;
    if (order) {
      rows.sort((a, b) => {
        if (order.isPublished === 'DESC' && a.isPublished !== b.isPublished) {
          return a.isPublished ? -1 : 1;
        }
        if (order.displayOrder && a.displayOrder !== b.displayOrder) {
          return a.displayOrder - b.displayOrder;
        }
        return String(a.createdAt).localeCompare(String(b.createdAt));
      });
    }
    if (opts.take) rows = rows.slice(0, opts.take);
    return rows;
  }

  async findOne(opts: { where: Row }): Promise<Row | null> {
    return this.rows.find((r) => this.matches(r, opts.where)) ?? null;
  }

  async exist(opts: { where: Row }): Promise<boolean> {
    return (await this.findOne(opts)) !== null;
  }

  manager = {
    transaction: async (cb: (m: unknown) => Promise<unknown>) => cb(this.managerImpl),
    findOne: async (_target: unknown, opts: { where: Row }) =>
      this.rows.find((r) => this.matches(r, opts.where)) ?? null,
    find: async () => [...this.rows],
    save: async (e: Row) => this.save(e),
    count: async () => this.bookingsCount,
    remove: async (e: Row) => {
      this.rows = this.rows.filter((r) => r.id !== e.id);
      return e;
    },
  };
  private managerImpl = this.manager;
}

function fakeEnv(map: Record<string, string> = {}) {
  return { get: (k: string, d?: string) => map[k] ?? d } as never;
}

function makeService(repo = new FakeConfigRepo(), env: Record<string, string> = {}) {
  const service = new FestivalConfigService(repo as never, fakeEnv(env));
  return { service, repo };
}

const rejectsWith = async (p: Promise<unknown>, cls: new (...a: never[]) => Error, part?: string) => {
  await assert.rejects(p, (err: unknown) => {
    assert.ok(err instanceof cls, `expected ${cls.name}, got ${String(err)}`);
    if (part) assert.ok(String((err as Error).message).includes(part), (err as Error).message);
    return true;
  });
};

describe('FestivalConfigService.createEvent validation', () => {
  it('creates an event with documented defaults from a bare name', async () => {
    const { service, repo } = makeService();
    const saved = await service.createEvent({ festivalName: 'My Event' } as never);
    assert.equal(saved.slug, 'my-event');
    assert.equal(saved.dayPassAdultPrice, 15);
    assert.equal(saved.allDaysAdultPrice, 50); // buildNewEventEntity default (not the Garba seed's 60)
    assert.equal(saved.products!.length, 1);
    assert.equal(saved.festivalDays.length, 1);
    assert.match(saved.festivalDays[0].date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(repo.rows.length, 1);
  });

  it('rejects a blank festival name', async () => {
    const { service } = makeService();
    await rejectsWith(service.createEvent({ festivalName: '   ' } as never), BadRequestException, 'Event name is required');
  });

  it('rejects age bands that do not satisfy childMinAge < adultMinAge', async () => {
    const { service } = makeService();
    await rejectsWith(
      service.createEvent({ festivalName: 'X', childMinAge: 12, adultMinAge: 12 } as never),
      BadRequestException,
      'childMinAge must be less than adultMinAge',
    );
  });

  it('rejects prices with more than 2 decimals, negative prices, and bad currencies', async () => {
    const { service } = makeService();
    await rejectsWith(
      service.createEvent({ festivalName: 'X', dayPassAdultPrice: 10.005 } as never),
      BadRequestException,
      'dayPassAdultPrice',
    );
    await rejectsWith(
      service.createEvent({ festivalName: 'X', dayPassChildPrice: -1 } as never),
      BadRequestException,
      'dayPassChildPrice',
    );
    await rejectsWith(
      service.createEvent({ festivalName: 'X', currency: 'usd' } as never),
      BadRequestException,
      'currency',
    );
  });

  it('rejects duplicate day and product IDs', async () => {
    const { service } = makeService();
    await rejectsWith(
      service.createEvent({
        festivalName: 'X',
        festivalDays: [
          { id: 'd1', date: '2026-10-12', label: 'N1', isActive: true },
          { id: 'd1', date: '2026-10-13', label: 'N2', isActive: true },
        ],
      } as never),
      BadRequestException,
      'duplicate festival day id',
    );
    await rejectsWith(
      service.createEvent({
        festivalName: 'X',
        products: [
          { id: 'p1', name: 'A', price: 1 },
          { id: 'p1', name: 'B', price: 2 },
        ],
      } as never),
      BadRequestException,
      'duplicate product id',
    );
  });

  it('rejects impossible calendar dates (month 13, Feb 30, non-leap Feb 29) but accepts leap day', async () => {
    const { service, repo } = makeService();
    for (const bad of ['2026-13-45', '2026-02-30', '2023-02-29']) {
      await rejectsWith(
        service.createEvent({
          festivalName: 'X',
          festivalDays: [{ id: 'd1', date: bad, label: 'N1', isActive: true }],
        } as never),
        BadRequestException,
        'YYYY-MM-DD',
      );
    }
    assert.equal(repo.rows.length, 0);
    const ok = await service.createEvent({
      festivalName: 'Leap',
      festivalDays: [{ id: 'd1', date: '2024-02-29', label: 'N1', isActive: true }],
    } as never);
    assert.equal(ok.festivalDays[0].date, '2024-02-29');
  });

  it('rejects unknown translation locales/fields', async () => {
    const { service } = makeService();
    await rejectsWith(
      service.createEvent({ festivalName: 'X', translations: { fr: { festivalName: 'X' } } } as never),
      BadRequestException,
      'not a supported locale',
    );
    await rejectsWith(
      service.createEvent({ festivalName: 'X', translations: { hi: { bogus: 'x' } } } as never),
      BadRequestException,
      'is not a known field',
    );
  });

  it('slugifies a messy dto slug on create instead of rejecting it', async () => {
    const { service } = makeService();
    const saved = await service.createEvent({ festivalName: 'X', slug: 'Bad Slug!' } as never);
    assert.equal(saved.slug, 'bad-slug');
  });

  it('suffixes the slug when the requested slug is taken', async () => {
    const { service, repo } = makeService();
    repo.rows.push(validRow({ slug: 'my-event' }));
    const saved = await service.createEvent({ festivalName: 'My Event' } as never);
    assert.ok(saved.slug!.startsWith('my-event-'));
    assert.notEqual(saved.slug, 'my-event');
  });

  it('retries with a fresh slug after a unique-violation race', async () => {
    const { service, repo } = makeService();
    repo.failNextSaves = [{ code: '23505' }];
    const saved = await service.createEvent({ festivalName: 'Race Event' } as never);
    assert.equal(repo.saveCalls, 2);
    assert.ok(saved.slug!.startsWith('race-event'));
    assert.equal(repo.rows.length, 1);
  });

  it('replays by idempotency key; malformed keys are ignored (no replay)', async () => {
    const { service, repo } = makeService();
    const first = await service.createEvent({ festivalName: 'Once' } as never, 'valid-key-123');
    const second = await service.createEvent({ festivalName: 'Once' } as never, 'valid-key-123');
    assert.equal(second.id, first.id);
    assert.equal(repo.rows.length, 1);

    const a = await service.createEvent({ festivalName: 'Twice' } as never, 'short');
    const b = await service.createEvent({ festivalName: 'Twice' } as never, 'short');
    assert.notEqual(b.id, a.id);
  });
});

describe('FestivalConfigService reads', () => {
  it('getActiveConfig creates the default Garba event only on an empty database', async () => {
    const { service, repo } = makeService();
    const cfg = await service.getActiveConfig();
    assert.equal(cfg.slug, 'sharad-navratri-garba-2026');
    assert.equal(cfg.festivalDays.length, 9);
    assert.equal(cfg.festivalDays[0].isOpenForCheckIn, true);
    assert.equal(cfg.products![0].price, 5);
    assert.equal(repo.saveCalls, 1);
    const again = await service.getActiveConfig();
    assert.equal(again.id, cfg.id);
    assert.equal(repo.saveCalls, 1, 'pure read must not write');
  });

  it('getActiveConfig resolves a first-insert race by returning the winner', async () => {
    const { service, repo } = makeService();
    const winner = validRow({ id: 'winner' });
    repo.findQueue = [[], [winner]];
    repo.failNextSaves = [{ code: '23505' }];
    const cfg = await service.getActiveConfig();
    assert.equal(cfg.id, 'winner');
  });

  it('applyReadDefaults fills legacy gaps in memory without saving', async () => {
    const { service, repo } = makeService();
    repo.rows.push(
      validRow({
        tagline: undefined,
        shortTagline: undefined,
        description: undefined,
        heroImageUrl: undefined,
        galleryImageUrls: [],
        products: [],
        translations: { hi: { festivalName: 'हिंदी नाम' } },
      }),
    );
    const cfg = await service.getActiveConfig();
    assert.equal(repo.saveCalls, 0);
    assert.ok(cfg.tagline && cfg.tagline.length > 0);
    assert.ok(cfg.heroImageUrl!.endsWith('/images/garba-hero.jpg'));
    assert.equal(cfg.products!.length, 1);
    assert.equal(cfg.translations?.hi?.festivalName, 'हिंदी नाम');
    assert.ok(cfg.translations?.en, 'missing locales are backfilled from defaults');
  });

  it('getEventBySlugOrId finds by slug and by UUID, and enforces published-only when asked', async () => {
    const { service, repo } = makeService();
    repo.rows.push(
      validRow({ id: '11111111-1111-1111-1111-111111111111', slug: 'pub-event', isPublished: true }),
      validRow({ id: '22222222-2222-2222-2222-222222222222', slug: 'draft-event', isPublished: false }),
    );
    assert.equal((await service.getEventBySlugOrId('pub-event')).slug, 'pub-event');
    assert.equal(
      (await service.getEventBySlugOrId('11111111-1111-1111-1111-111111111111')).slug,
      'pub-event',
    );
    await rejectsWith(
      service.getEventBySlugOrId('draft-event', { requirePublished: true }),
      NotFoundException,
    );
    assert.equal((await service.getEventBySlugOrId('draft-event')).slug, 'draft-event');
    await rejectsWith(service.getEventBySlugOrId('nope'), NotFoundException);
  });

  it('listEvents excludes drafts unless asked', async () => {
    const { service, repo } = makeService();
    repo.rows.push(validRow({ id: 'a', slug: 'a', isPublished: true }), validRow({ id: 'b', slug: 'b', isPublished: false }));
    assert.equal((await service.listEvents(false)).length, 1);
    assert.equal((await service.listEvents(true)).length, 2);
  });
});

describe('FestivalConfigService updates', () => {
  it('updateEvent merges, absolutizes image URLs, and persists', async () => {
    const { service, repo } = makeService(new FakeConfigRepo(), {
      WEB_PORTAL_URL: 'https://web.example.test/',
      API_PUBLIC_URL: 'https://api.example.test',
    });
    repo.rows.push(validRow());
    const updated = await service.updateEvent('cfg-1', {
      heroImageUrl: '/images/new-hero.jpg',
      galleryImageUrls: ['/api/storage/events/x.png'],
    } as never);
    assert.equal(updated.heroImageUrl, 'https://web.example.test/images/new-hero.jpg');
    assert.equal(updated.galleryImageUrls![0], 'https://api.example.test/api/storage/events/x.png');
  });

  it('updateEvent rejects an invalid slug instead of slugifying it', async () => {
    const { service, repo } = makeService();
    repo.rows.push(validRow());
    await rejectsWith(
      service.updateEvent('cfg-1', { slug: 'Bad Slug!' } as never),
      BadRequestException,
      'slug must be lowercase',
    );
  });

  it('updateEvent 404s for unknown ids and 409s on optimistic-lock loss', async () => {
    const { service, repo } = makeService();
    repo.rows.push(validRow());
    await rejectsWith(service.updateEvent('missing', {} as never), NotFoundException);
    repo.failNextSaves = [new (OptimisticLockVersionMismatchError as unknown as new (...a: unknown[]) => Error)('FestivalConfigEntity', 'cfg-1', 1)];
    await rejectsWith(
      service.updateEvent('cfg-1', { tagline: 'New' } as never),
      ConflictException,
      'modified by another user',
    );
  });

  it('updateEvent maps a unique-slug save failure to 409 Conflict', async () => {
    const { service, repo } = makeService();
    repo.rows.push(validRow());
    repo.failNextSaves = [{ code: '23505' }];
    await rejectsWith(
      service.updateEvent('cfg-1', { slug: 'taken-slug' } as never),
      ConflictException,
      'already exists',
    );
  });

  it('updateConfig targets the published event, not a draft ordered first', async () => {
    const { service, repo } = makeService();
    repo.rows.push(
      validRow({ id: 'draft', slug: 'draft', isPublished: false, festivalName: 'Draft' }),
      validRow({ id: 'pub', slug: 'pub', isPublished: true, festivalName: 'Published' }),
    );
    const updated = await service.updateConfig({ tagline: 'Fresh tagline' } as never);
    assert.equal(updated.id, 'pub');
    assert.equal(updated.tagline, 'Fresh tagline');
  });
});

describe('FestivalConfigService duplicateEvent', () => {
  it('clones with fresh day/product IDs, remapped translations, closed gates, draft state', async () => {
    const { service, repo } = makeService();
    repo.rows.push(
      validRow({
        festivalDays: [
          { id: 'day-1', date: '2026-10-12', label: 'N1', isActive: true, isOpenForCheckIn: true, openedAt: '2026-10-12T00:00:00Z' },
        ],
        products: [
          { id: 'product-primary', name: 'Dandiya Sticks', price: 5, isOpenForDistribution: true },
        ],
        translations: {
          hi: {
            festivalName: 'मेला',
            dayLabels: { 'day-1': 'रात १' },
            productNames: { 'product-primary': 'डांडिया' },
          },
        },
        displayOrder: 3,
      }),
    );
    const dup = await service.duplicateEvent('cfg-1');
    assert.equal(dup.festivalName, 'Test Event (Copy)');
    assert.equal(dup.isPublished, false);
    assert.equal(dup.displayOrder, 4);
    assert.notEqual(dup.festivalDays[0].id, 'day-1');
    assert.equal(dup.festivalDays[0].isOpenForCheckIn, false);
    assert.equal(dup.festivalDays[0].openedAt, undefined);
    assert.notEqual(dup.products![0].id, 'product-primary');
    assert.equal(dup.products![0].isOpenForDistribution, false);
    const hi = dup.translations!.hi!;
    assert.equal(hi.festivalName, 'मेला (Copy)');
    assert.equal(hi.dayLabels![dup.festivalDays[0].id], 'रात १');
    assert.equal(hi.productNames![dup.products![0].id], 'डांडिया');
  });

  it('numbers repeated copies (Copy) then (Copy 2)', async () => {
    const { service, repo } = makeService();
    repo.rows.push(validRow({ festivalName: 'Test Event' }), validRow({ id: 'c2', slug: 'c2', festivalName: 'Test Event (Copy)' }));
    const dup = await service.duplicateEvent('cfg-1');
    assert.equal(dup.festivalName, 'Test Event (Copy 2)');
  });

  it('rejects duplicating a day-less legacy source instead of persisting a broken event', async () => {
    const { service, repo } = makeService();
    repo.rows.push(validRow({ festivalDays: [] }));
    await rejectsWith(service.duplicateEvent('cfg-1'), BadRequestException, 'festivalDays');
    assert.equal(repo.rows.length, 1, 'no broken duplicate may be persisted');
  });

  it('replays by idempotency key and 404s for unknown source', async () => {
    const { service, repo } = makeService();
    repo.rows.push(validRow());
    const first = await service.duplicateEvent('cfg-1', 'dup-key-12345');
    const second = await service.duplicateEvent('cfg-1', 'dup-key-12345');
    assert.equal(second.id, first.id);
    await rejectsWith(service.duplicateEvent('missing'), NotFoundException);
  });
});

describe('FestivalConfigService gate toggles and delete', () => {
  it('setDayCheckInOpen stamps openedAt on open and clears it on close', async () => {
    const { service, repo } = makeService();
    repo.rows.push(validRow());
    const opened = await service.setDayCheckInOpen('cfg-1', 'day-2', true);
    const d2 = opened.festivalDays.find((d) => d.id === 'day-2')!;
    assert.equal(d2.isOpenForCheckIn, true);
    assert.ok(d2.openedAt && !Number.isNaN(Date.parse(d2.openedAt)));
    const closed = await service.setDayCheckInOpen('cfg-1', 'day-2', false);
    const d2b = closed.festivalDays.find((d) => d.id === 'day-2')!;
    assert.equal(d2b.isOpenForCheckIn, false);
    assert.equal(d2b.openedAt, undefined);
  });

  it('setDayCheckInOpen 404s unknown event and unknown day', async () => {
    const { service, repo } = makeService();
    repo.rows.push(validRow());
    await rejectsWith(service.setDayCheckInOpen('nope', 'day-1', true), NotFoundException, 'Event not found');
    await rejectsWith(service.setDayCheckInOpen('cfg-1', 'nope', true), NotFoundException, 'Day not found');
  });

  it('setProductDistributionOpen toggles the flag; placeholder product works on product-less events', async () => {
    const { service, repo } = makeService();
    repo.rows.push(validRow());
    const updated = await service.setProductDistributionOpen('cfg-1', 'product-primary', true);
    assert.equal(updated.products![0].isOpenForDistribution, true);

    const { service: s2, repo: r2 } = makeService();
    r2.rows.push(validRow({ products: [] }));
    const withPlaceholder = await s2.setProductDistributionOpen('cfg-1', 'product-primary', true);
    assert.equal(withPlaceholder.products!.length, 1);
    assert.equal(withPlaceholder.products![0].isOpenForDistribution, true);
    await rejectsWith(s2.setProductDistributionOpen('cfg-1', 'ghost', true), NotFoundException, 'Product not found');
  });

  it('deleteEvent guards last-event, booked events, and unknown ids', async () => {
    const { service, repo } = makeService();
    repo.rows.push(validRow({ id: 'only' }));
    await rejectsWith(service.deleteEvent('only'), BadRequestException, 'last remaining');

    repo.rows.push(validRow({ id: 'second', slug: 'second' }));
    await rejectsWith(service.deleteEvent('missing'), NotFoundException);
    repo.bookingsCount = 2;
    await rejectsWith(service.deleteEvent('second'), BadRequestException, 'already has bookings');
    repo.bookingsCount = 0;
    assert.deepEqual(await service.deleteEvent('second'), { deleted: true });
    assert.equal(repo.rows.length, 1);
  });
});
