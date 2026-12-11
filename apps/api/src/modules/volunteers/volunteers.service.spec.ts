import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { VolunteersService } from './volunteers.service';
import { BookingEntity } from '../bookings/entities/booking.entity';

type Row = Record<string, any>;

function makeBooking(over: Row = {}): BookingEntity {
  return Object.assign(new BookingEntity(), {
    id: 'bk-1',
    eventId: 'cfg-1',
    confirmationCode: 'GRB-TEST1234',
    status: 'PAID',
    paymentMethod: 'CARD_SIMULATED',
    payer: { fullName: 'Test User', email: 'test@example.com', phone: '5550100', age: 30 },
    selection: {
      allDaysAdults: 1,
      allDaysChildren: 0,
      allDaysInfants: 0,
      daySelections: [],
      productSelections: [],
    },
    pricing: {
      lineItems: [],
      familyPassesApplied: 0,
      familyPassSavings: 0,
      totalHeadcountSummary: { allDaysPeople: 1, maxSingleDayPeople: 0, totalProductQty: 0 },
      totalAmount: 60,
      currency: 'USD',
      suggestAllDaysUpgrade: false,
    },
    checkedIn: false,
    checkedInDays: [],
    distributedProductIds: [],
    deliveredProductQuantities: {},
    createdAt: new Date('2026-10-12T00:00:00Z'),
    ...over,
  });
}

class FakeQB {
  wheres: Array<{ sql: string; params?: Row }> = [];
  orderCalls: Array<[string, string]> = [];
  skipN = -1;
  takeN = -1;

  constructor(private readonly repo: FakeVolunteerRepo) {}

  andWhere(sql: string, params?: Row): this {
    this.wheres.push({ sql, params });
    return this;
  }
  orderBy(expr: string, dir: string): this {
    this.orderCalls.push([expr, dir]);
    return this;
  }
  addOrderBy(expr: string, dir: string): this {
    this.orderCalls.push([expr, dir]);
    return this;
  }
  skip(n: number): this {
    this.skipN = n;
    return this;
  }
  take(n: number): this {
    this.takeN = n;
    return this;
  }
  select(): this {
    return this;
  }
  addSelect(): this {
    return this;
  }
  groupBy(): this {
    return this;
  }
  async getManyAndCount(): Promise<[BookingEntity[], number]> {
    return [this.repo.listRows, this.repo.listTotal];
  }
  async getRawMany(): Promise<Row[]> {
    return this.repo.aggRows;
  }
}

class FakeVolunteerRepo {
  rows: BookingEntity[] = [];
  listRows: BookingEntity[] = [];
  listTotal = 0;
  aggRows: Row[] = [];
  orderedRows: Row[] = [];
  deliveredRows: Row[] = [];
  dailyRows: Row[] = [];
  saveCalls = 0;
  transactionCalls = 0;
  lastQb: FakeQB | null = null;

  createQueryBuilder(): FakeQB {
    this.lastQb = new FakeQB(this);
    return this.lastQb;
  }

  async query(sql: string): Promise<Row[]> {
    if (sql.includes('productSelections')) return this.orderedRows;
    if (sql.includes('deliveredProductQuantities')) return this.deliveredRows;
    if (sql.includes('date_trunc')) return this.dailyRows;
    return [];
  }

  manager = {
    transaction: async (cb: (m: unknown) => Promise<unknown>) => {
      this.transactionCalls += 1;
      return cb(this.manager);
    },
    findOne: async (_t: unknown, opts: { where: Row }) =>
      this.rows.find((r) => r.id === opts.where.id) ?? null,
    save: async (e: BookingEntity) => {
      this.saveCalls += 1;
      return e;
    },
  };
}

function makeService(configOver: Row = {}) {
  const repo = new FakeVolunteerRepo();
  const config: Row = {
    id: 'cfg-1',
    festivalName: 'Test Event',
    slug: 'test-event',
    isPublished: true,
    currency: 'USD',
    festivalDays: [
      { id: 'day-1', date: '2026-10-12', label: 'Night 1', isActive: true, isOpenForCheckIn: true, openedAt: '2026-10-12T10:00:00Z' },
      { id: 'day-2', date: '2026-10-13', label: 'Night 2', isActive: true, isOpenForCheckIn: true, openedAt: '2026-10-13T10:00:00Z' },
    ],
    products: [
      { id: 'product-primary', name: 'Dandiya Sticks', price: 5, isOpenForDistribution: true },
    ],
    ...configOver,
  };
  const configService = {
    getActiveConfig: async () => config,
    getEventBySlugOrId: async () => config,
    listEvents: async () => [config],
  };
  const service = new VolunteersService(repo as never, configService as never);
  return { service, repo, config };
}

const badReq = async (p: Promise<unknown>, part?: string) =>
  assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof BadRequestException, String(e));
    if (part) assert.ok((e as Error).message.includes(part), (e as Error).message);
    return true;
  });

describe('VolunteersService.listBookings query shaping', () => {
  it('applies defaults: createdAt DESC, skip 0, take 10, no filters', async () => {
    const { service, repo } = makeService();
    repo.listRows = [makeBooking()];
    repo.listTotal = 1;
    const res = await service.listBookings({});
    const qb = repo.lastQb!;
    assert.equal(qb.wheres.length, 0);
    assert.deepEqual(qb.orderCalls[0], ['"b"."createdAt"', 'DESC']);
    assert.equal(qb.skipN, 0);
    assert.equal(qb.takeN, 10);
    assert.equal(res.total, 1);
    assert.equal(res.page, 1);
    assert.equal(res.items[0].confirmationCode, 'GRB-TEST1234');
  });

  it('clamps limit to 100 and pagination maths (page clamps to totalPages in the response)', async () => {
    const { service, repo } = makeService();
    repo.listTotal = 25;
    const res = await service.listBookings({ limit: 500, page: 3 });
    assert.equal(repo.lastQb!.takeN, 100);
    assert.equal(repo.lastQb!.skipN, 200);
    assert.equal(res.limit, 100);
    assert.equal(res.page, 1); // totalPages = ceil(25/100) = 1

    const res2 = await service.listBookings({ limit: 10, page: 99 });
    assert.equal(res2.page, 3); // ceil(25/10)
    assert.equal(repo.lastQb!.skipN, 980); // skip still uses requested page
  });

  it('maps status/checkedIn filters to bound params; ALL and junk values are ignored', async () => {
    const { service, repo } = makeService();
    await service.listBookings({ status: 'PAID', checkedIn: 'true' });
    assert.deepEqual(
      repo.lastQb!.wheres.map((w) => w.params),
      [{ status: 'PAID' }, { checkedIn: true }],
    );
    await service.listBookings({ status: 'ALL', checkedIn: 'yes' });
    assert.equal(repo.lastQb!.wheres.length, 0);
    await service.listBookings({ checkedIn: 'false' });
    assert.deepEqual(repo.lastQb!.wheres[0].params, { checkedIn: false });
  });

  it('escapes LIKE wildcards in search text', async () => {
    const { service, repo } = makeService();
    await service.listBookings({ search: 'a%b_c\\d' });
    const w = repo.lastQb!.wheres.find((x) => x.params?.search);
    assert.equal(w?.params?.search, '%a\\%b\\_c\\\\d%');
    assert.ok(w?.sql.includes("ESCAPE '\\'"));
  });

  it('adds the day-entitlement EXISTS clause only for a concrete dayId', async () => {
    const { service, repo } = makeService();
    await service.listBookings({ dayId: 'day-1' });
    const w = repo.lastQb!.wheres[0];
    assert.ok(w.sql.includes('jsonb_array_elements'));
    assert.equal(w.params?.dayId, 'day-1');
    await service.listBookings({ dayId: 'ALL' });
    assert.equal(repo.lastQb!.wheres.length, 0);
  });

  it('maps sort fields and treats only lowercase asc as ASC', async () => {
    const { service, repo } = makeService();
    await service.listBookings({ sortBy: 'totalAmount', sortOrder: 'asc' });
    assert.ok(repo.lastQb!.orderCalls[0][0].includes('totalAmount'));
    assert.equal(repo.lastQb!.orderCalls[0][1], 'ASC');
    await service.listBookings({ sortBy: 'payerName' });
    assert.ok(repo.lastQb!.orderCalls[0][0].includes('fullName'));
    assert.equal(repo.lastQb!.orderCalls[0][1], 'DESC');
    await service.listBookings({ sortBy: 'bogus' as never, sortOrder: 'DESC' as never });
    assert.equal(repo.lastQb!.orderCalls[0][0], '"b"."createdAt"');
    assert.equal(repo.lastQb!.orderCalls[0][1], 'DESC');
  });
});

describe('VolunteersService.setCheckInStatus', () => {
  it('404s unknown bookings inside the transaction', async () => {
    const { service } = makeService();
    await assert.rejects(service.setCheckInStatus('nope', true), NotFoundException);
  });

  it('refuses check-in for unpaid bookings before any write', async () => {
    const { service, repo } = makeService();
    repo.rows.push(makeBooking({ status: 'PENDING_COUNTER' }));
    await badReq(service.setCheckInStatus('bk-1', true, 'day-1'), 'must be marked Paid');
    assert.equal(repo.saveCalls, 0);
  });

  it('checks an all-days booking into the latest opened day when no dayId is given', async () => {
    const { service, repo } = makeService();
    const booking = makeBooking();
    repo.rows.push(booking);
    const saved = await service.setCheckInStatus('bk-1', true);
    assert.deepEqual(saved.checkedInDays, ['day-2']); // latest openedAt wins
    assert.equal(saved.checkedIn, true);
    assert.ok(saved.checkedInAt != null && !Number.isNaN(new Date(saved.checkedInAt).getTime()));
  });

  it('refuses implicit check-in when that day is not on the booking', async () => {
    const { service, repo } = makeService();
    repo.rows.push(
      makeBooking({
        selection: {
          allDaysAdults: 0,
          allDaysChildren: 0,
          allDaysInfants: 0,
          daySelections: [{ dayId: 'day-1', adults: 1, children: 0, infants: 0 }],
          productSelections: [],
        },
      }),
    );
    // day-2 opened later and the booking has no day-2 ticket.
    await badReq(service.setCheckInStatus('bk-1', true), 'No ticket for the selected day');
  });

  it('refuses implicit check-in when no day is open at all', async () => {
    const { service, repo } = makeService({
      festivalDays: [
        { id: 'day-1', date: '2026-10-12', label: 'N1', isActive: true, isOpenForCheckIn: false },
      ],
    });
    repo.rows.push(makeBooking());
    await badReq(service.setCheckInStatus('bk-1', true), 'No festival day is currently open');
  });

  it('explicit dayId: closed/inactive days refuse check-in; unknown/empty dayId rejected', async () => {
    const { service, repo } = makeService({
      festivalDays: [
        { id: 'day-1', date: '2026-10-12', label: 'N1', isActive: true, isOpenForCheckIn: true, openedAt: '2026-10-12T10:00:00Z' },
        { id: 'day-2', date: '2026-10-13', label: 'N2', isActive: true, isOpenForCheckIn: false },
        { id: 'day-3', date: '2026-10-14', label: 'N3', isActive: false, isOpenForCheckIn: true, openedAt: '2026-10-14T10:00:00Z' },
      ],
    });
    repo.rows.push(makeBooking());
    await badReq(service.setCheckInStatus('bk-1', true, 'day-2'), 'not open');
    await badReq(service.setCheckInStatus('bk-1', true, 'day-3'), 'not open');
    await badReq(service.setCheckInStatus('bk-1', true, 'ghost'), 'Unknown festival day');
    await badReq(service.setCheckInStatus('bk-1', true, '  '), 'must not be empty');
    assert.equal(repo.saveCalls, 0);
  });

  it('implicit resolution skips inactive-but-open days in favour of the latest ACTIVE open day', async () => {
    const { service, repo } = makeService({
      festivalDays: [
        { id: 'day-1', date: '2026-10-12', label: 'N1', isActive: true, isOpenForCheckIn: true, openedAt: '2026-10-12T10:00:00Z' },
        { id: 'day-9', date: '2026-10-20', label: 'N9 inactive', isActive: false, isOpenForCheckIn: true, openedAt: '2026-10-20T10:00:00Z' },
      ],
    });
    repo.rows.push(makeBooking());
    const saved = await service.setCheckInStatus('bk-1', true);
    assert.deepEqual(saved.checkedInDays, ['day-1']);
  });

  it('implicit check-in with ONLY an inactive day open refuses as no-day-open', async () => {
    const { service, repo } = makeService({
      festivalDays: [
        { id: 'day-9', date: '2026-10-20', label: 'N9 inactive', isActive: false, isOpenForCheckIn: true, openedAt: '2026-10-20T10:00:00Z' },
      ],
    });
    repo.rows.push(makeBooking());
    await badReq(service.setCheckInStatus('bk-1', true), 'No festival day is currently open');
  });

  it('unchecking one day keeps other days and overall checkedIn; re-check-in is idempotent', async () => {
    const { service, repo } = makeService();
    const booking = makeBooking({ checkedIn: true, checkedInDays: ['day-1', 'day-2'] });
    repo.rows.push(booking);
    const after = await service.setCheckInStatus('bk-1', false, 'day-1');
    assert.deepEqual(after.checkedInDays, ['day-2']);
    assert.equal(after.checkedIn, true);
    const again = await service.setCheckInStatus('bk-1', true, 'day-2');
    assert.deepEqual(again.checkedInDays, ['day-2']);
  });

  it('whole-booking uncheck (no dayId, nothing open) clears days so checkedInDays stays consistent', async () => {
    const { service, repo } = makeService({
      festivalDays: [
        { id: 'day-1', date: '2026-10-12', label: 'N1', isActive: true, isOpenForCheckIn: false },
      ],
    });
    repo.rows.push(makeBooking({ checkedIn: true, checkedInDays: ['day-1'] }));
    const after = await service.setCheckInStatus('bk-1', false);
    assert.equal(after.checkedIn, false);
    assert.deepEqual(after.checkedInDays, []);
    assert.ok(after.checkedInAt == null); // toRecord maps null -> undefined
  });
});

describe('VolunteersService.setProductDistributed', () => {
  const withProduct = (over: Row = {}) =>
    makeBooking({
      selection: {
        allDaysAdults: 1,
        allDaysChildren: 0,
        allDaysInfants: 0,
        daySelections: [],
        productSelections: [{ productId: 'product-primary', quantity: 2 }],
      },
      ...over,
    });

  it('rejects simultaneous deliveredQuantity + distributed before touching the DB', async () => {
    const { service, repo } = makeService();
    repo.rows.push(withProduct());
    await badReq(service.setProductDistributed('bk-1', 'product-primary', 1, true), 'not both');
    assert.equal(repo.transactionCalls, 0);
  });

  it('rejects unknown products and products the booking did not order', async () => {
    const { service, repo } = makeService();
    repo.rows.push(withProduct());
    await badReq(service.setProductDistributed('bk-1', 'ghost', undefined, true), 'Unknown product');
    const bare = makeService();
    bare.repo.rows.push(makeBooking());
    await badReq(bare.service.setProductDistributed('bk-1', 'product-primary', undefined, true), 'no ordered quantity');
  });

  it('enforces 0 <= delivered <= ordered (incl. negative and overflow)', async () => {
    const { service, repo } = makeService();
    repo.rows.push(withProduct());
    await badReq(service.setProductDistributed('bk-1', 'product-primary', 3), 'between 0 and 2');
    await badReq(service.setProductDistributed('bk-1', 'product-primary', -1), 'between 0 and 2');
    assert.equal(repo.saveCalls, 0);
  });

  it('floors fractional quantities and tracks partial vs full delivery', async () => {
    const { service, repo } = makeService();
    repo.rows.push(withProduct());
    const partial = await service.setProductDistributed('bk-1', 'product-primary', 1.9);
    assert.equal(partial.deliveredProductQuantities!['product-primary'], 1);
    assert.ok(!partial.distributedProductIds!.includes('product-primary'));
    const full = await service.setProductDistributed('bk-1', 'product-primary', undefined, true);
    assert.equal(full.deliveredProductQuantities!['product-primary'], 2);
    assert.ok(full.distributedProductIds!.includes('product-primary'));
  });

  it('requires PAID and open distribution for positive quantities, but allows zeroing a pending booking', async () => {
    const { service, repo } = makeService();
    repo.rows.push(withProduct({ status: 'PENDING_COUNTER' }));
    await badReq(service.setProductDistributed('bk-1', 'product-primary', undefined, true), 'must be marked Paid');
    const zeroed = await service.setProductDistributed('bk-1', 'product-primary', 0);
    assert.equal(zeroed.deliveredProductQuantities!['product-primary'], 0);

    const closed = makeService({
      products: [{ id: 'product-primary', name: 'Dandiya Sticks', price: 5, isOpenForDistribution: false }],
    });
    closed.repo.rows.push(withProduct());
    await badReq(closed.service.setProductDistributed('bk-1', 'product-primary', 1), 'not open');
  });
});

describe('VolunteersService.markPaid', () => {
  const staff = {
    id: 'staff-1',
    username: 'vol1@temple.local',
    email: 'vol1@temple.local',
    fullName: 'Vol One',
    role: 'VOLUNTEER' as const,
    permissions: [],
  };

  it('stamps CASH payments with the collecting staff member', async () => {
    const { service, repo } = makeService();
    repo.rows.push(makeBooking({ status: 'PENDING_COUNTER', paymentMethod: 'COUNTER_RESERVED' }));
    const saved = await service.markPaid('bk-1', 'CASH', staff as never);
    assert.equal(saved.status, 'PAID');
    assert.equal(saved.paymentMethod, 'CASH');
    assert.equal(saved.paidByUserId, 'staff-1');
    assert.equal(saved.paidByUsername, 'vol1@temple.local');
    assert.ok(saved.paidAt != null && !Number.isNaN(new Date(saved.paidAt).getTime()));
  });

  it('clears staff attribution for non-cash payments', async () => {
    const { service, repo } = makeService();
    repo.rows.push(
      makeBooking({ status: 'PENDING_COUNTER', paidByUserId: 'old', paidByUsername: 'old', paidByFullName: 'Old' }),
    );
    const saved = await service.markPaid('bk-1', 'CARD_SIMULATED', staff as never);
    // toRecord maps cleared attribution null -> undefined.
    assert.ok(saved.paidByUserId == null);
    assert.ok(saved.paidByUsername == null);
  });

  it('is idempotent: an already-PAID booking is returned without a write', async () => {
    const { service, repo } = makeService();
    repo.rows.push(makeBooking({ status: 'PAID', paymentMethod: 'CARD_SIMULATED' }));
    const saved = await service.markPaid('bk-1', 'CASH', staff as never);
    assert.equal(saved.paymentMethod, 'CARD_SIMULATED');
    assert.equal(repo.saveCalls, 0);
  });
});

describe('VolunteersService.getDashboardOverview', () => {
  const agg = (over: Row) => ({
    eventId: 'cfg-1',
    currency: 'USD',
    totalBookings: '0',
    paidBookings: '0',
    pendingBookings: '0',
    checkedInBookings: '0',
    totalRevenue: '0',
    allDaysPasses: '0',
    totalAttendees: '0',
    ...over,
  });

  it('aggregates totals, currency buckets, rates, orphan events and daily series', async () => {
    const { service, repo } = makeService();
    repo.aggRows = [
      agg({
        totalBookings: '3',
        paidBookings: '3',
        pendingBookings: '1',
        checkedInBookings: '1',
        totalRevenue: '30.30',
        allDaysPasses: '2',
        totalAttendees: '7',
      }),
      agg({ eventId: null, currency: null, totalBookings: '1', paidBookings: '0', totalRevenue: '0' }),
      agg({ eventId: 'ghost-id', currency: 'EUR', totalBookings: '2', paidBookings: '2', totalRevenue: '9.90' }),
    ];
    repo.orderedRows = [{ eventId: 'cfg-1', productId: 'product-primary', qty: '3' }];
    repo.deliveredRows = [
      { eventId: 'cfg-1', productId: 'product-primary', qty: '1' },
      { eventId: 'cfg-1', productId: 'mystery', qty: '2' },
    ];
    const today = new Date().toISOString().slice(0, 10);
    repo.dailyRows = [{ day: today, count: 5 }];

    const overview = await service.getDashboardOverview();
    assert.equal(overview.totals.totalBookings, 6);
    assert.equal(overview.totals.paidBookings, 5);
    assert.equal(overview.totals.totalRevenue, 40.2);
    assert.equal(overview.totals.revenueByCurrency.USD, 30.3);
    assert.equal(overview.totals.revenueByCurrency.EUR, 9.9);
    assert.equal(overview.totals.revenueByCurrency.Unspecified, 0);

    const main = overview.events.find((e) => e.eventId === 'cfg-1')!;
    assert.equal(main.checkInRate, 33.3);
    const p1 = main.products.find((p) => p.productId === 'product-primary')!;
    assert.equal(p1.name, 'Dandiya Sticks');
    assert.equal(p1.pendingDeliveryQty, 2);
    const mystery = main.products.find((p) => p.productId === 'mystery')!;
    assert.equal(mystery.name, 'mystery'); // not in catalogue -> id as name
    assert.equal(mystery.pendingDeliveryQty, 0); // clamped, delivered > ordered

    const orphans = overview.events.filter((e) => e.festivalName === 'Unknown / legacy event');
    assert.equal(orphans.length, 2);
    assert.equal(overview.totals.totalProductsOrdered, 3);
    assert.equal(overview.totals.totalProductsDelivered, 3);

    assert.equal(overview.dailyBookings.length, 14);
    assert.deepEqual(overview.dailyBookings[13], { date: today, count: 5 });
    assert.equal(overview.dailyBookings[0].count, 0);
    // Events sorted by revenue desc.
    assert.equal(overview.events[0].eventId, 'cfg-1');
  });

  it('includes zero-booking configured events and zero-rate when nothing is paid', async () => {
    const { service, repo } = makeService();
    repo.aggRows = [agg({ checkedInBookings: '4', paidBookings: '0' })];
    const overview = await service.getDashboardOverview();
    const main = overview.events.find((e) => e.eventId === 'cfg-1')!;
    assert.equal(main.checkInRate, 0);
    assert.equal(main.totalBookings, 0);
  });
});

describe('VolunteersService partial check-in quantities', () => {
  const allDaysBooking = (over: Row = {}) =>
    makeBooking({
      selection: {
        allDaysAdults: 2,
        allDaysChildren: 1,
        allDaysInfants: 1,
        daySelections: [],
        productSelections: [],
      },
      ...over,
    });

  it('sets absolute per-category counts for a day and retains omitted categories', async () => {
    const { service, repo } = makeService();
    repo.rows.push(allDaysBooking());
    const first = await service.setCheckInStatus('bk-1', true, 'day-1', { adults: 1 });
    assert.deepEqual(first.checkedInQuantities?.['day-1'], { adults: 1, children: 0, infants: 0 });
    assert.deepEqual(first.checkedInDays, ['day-1']);
    assert.equal(first.checkedIn, true);

    const second = await service.setCheckInStatus('bk-1', true, 'day-1', {
      children: 1,
      infants: 1,
    });
    assert.deepEqual(second.checkedInQuantities?.['day-1'], { adults: 1, children: 1, infants: 1 });
  });

  it('caps each category at the day entitlement (adults/children/infants bifurcated)', async () => {
    const { service, repo } = makeService();
    repo.rows.push(allDaysBooking());
    const savesBefore = repo.saveCalls;
    await badReq(service.setCheckInStatus('bk-1', true, 'day-1', { adults: 3 }), 'more adults than booked');
    await badReq(service.setCheckInStatus('bk-1', true, 'day-1', { children: 2 }), 'more children than booked');
    await badReq(service.setCheckInStatus('bk-1', true, 'day-1', { infants: 2 }), 'more infants than booked');
    assert.equal(repo.saveCalls, savesBefore);
  });

  it('rejects negative counts and floors fractional counts like delivery does', async () => {
    const { service, repo } = makeService();
    repo.rows.push(allDaysBooking());
    await badReq(service.setCheckInStatus('bk-1', true, 'day-1', { adults: -1 }), 'non-negative');
    const saved = await service.setCheckInStatus('bk-1', true, 'day-1', { adults: 1.9 });
    assert.equal(saved.checkedInQuantities?.['day-1'].adults, 1);
  });

  it('entitlement is per-day: specific-night-only bookings have zero entitlement on other days', async () => {
    const { service, repo } = makeService();
    repo.rows.push(
      makeBooking({
        selection: {
          allDaysAdults: 0,
          allDaysChildren: 0,
          allDaysInfants: 0,
          daySelections: [{ dayId: 'day-2', adults: 1, children: 1, infants: 0 }],
          productSelections: [],
        },
      }),
    );
    await badReq(service.setCheckInStatus('bk-1', true, 'day-1', { adults: 1 }), 'more adults than booked');
    const ok = await service.setCheckInStatus('bk-1', true, 'day-2', { adults: 1, children: 1 });
    assert.deepEqual(ok.checkedInQuantities?.['day-2'], { adults: 1, children: 1, infants: 0 });
  });

  it('entitlement adds All-Days and specific-night counts on the same day; Family bundles count as persons', async () => {
    const { service, repo } = makeService();
    repo.rows.push(
      makeBooking({
        selection: {
          allDaysAdults: 1,
          allDaysChildren: 0,
          allDaysInfants: 0,
          daySelections: [{ dayId: 'day-1', adults: 2, children: 2, infants: 0 }],
          productSelections: [],
        },
      }),
    );
    // Adults entitlement on day-1 = 1 (all-days) + 2 (specific) = 3.
    const ok = await service.setCheckInStatus('bk-1', true, 'day-1', { adults: 3, children: 2 });
    assert.deepEqual(ok.checkedInQuantities?.['day-1'], { adults: 3, children: 2, infants: 0 });
    await badReq(service.setCheckInStatus('bk-1', true, 'day-1', { adults: 4 }), 'more adults than booked');
  });

  it('increases require PAID + open day; decreases/corrections are allowed when closed or unpaid', async () => {
    const closed = makeService({
      festivalDays: [
        { id: 'day-1', date: '2026-10-12', label: 'N1', isActive: true, isOpenForCheckIn: false },
        { id: 'day-2', date: '2026-10-13', label: 'N2', isActive: true, isOpenForCheckIn: true, openedAt: '2026-10-13T10:00:00Z' },
      ],
    });
    closed.repo.rows.push(
      allDaysBooking({ checkedInQuantities: { 'day-1': { adults: 2, children: 0, infants: 0 } }, checkedInDays: ['day-1'], checkedIn: true }),
    );
    await badReq(closed.service.setCheckInStatus('bk-1', true, 'day-1', { children: 1 }), 'not open');
    const decreased = await closed.service.setCheckInStatus('bk-1', true, 'day-1', { adults: 1 });
    assert.deepEqual(decreased.checkedInQuantities?.['day-1'], { adults: 1, children: 0, infants: 0 });

    const unpaid = makeService();
    unpaid.repo.rows.push(
      allDaysBooking({
        status: 'PENDING_COUNTER',
        checkedInQuantities: { 'day-1': { adults: 1, children: 0, infants: 0 } },
        checkedInDays: ['day-1'],
        checkedIn: true,
      }),
    );
    await badReq(unpaid.service.setCheckInStatus('bk-1', true, 'day-1', { adults: 2 }), 'must be marked Paid');
    const zeroed = await unpaid.service.setCheckInStatus('bk-1', true, 'day-1', { adults: 0 });
    assert.equal(zeroed.checkedIn, false);
    assert.deepEqual(zeroed.checkedInDays, []);
  });

  it('legacy checkedInDays without quantities baselines at full entitlement', async () => {
    const { service, repo } = makeService();
    repo.rows.push(allDaysBooking({ checkedIn: true, checkedInDays: ['day-1'] }));
    const saved = await service.setCheckInStatus('bk-1', true, 'day-1', { adults: 0 });
    assert.deepEqual(saved.checkedInQuantities?.['day-1'], { adults: 0, children: 1, infants: 1 });
  });

  it('legacy boolean check-in populates full-entitlement quantities for the day', async () => {
    const { service, repo } = makeService();
    repo.rows.push(allDaysBooking());
    const saved = await service.setCheckInStatus('bk-1', true, 'day-1');
    assert.deepEqual(saved.checkedInQuantities?.['day-1'], { adults: 2, children: 1, infants: 1 });
    const undone = await service.setCheckInStatus('bk-1', false, 'day-1');
    assert.deepEqual(undone.checkedInQuantities, {});
    assert.equal(undone.checkedIn, false);
  });

  it('implicit partial check-in (no dayId) resolves to the latest active opened day', async () => {
    const { service, repo } = makeService();
    repo.rows.push(allDaysBooking());
    const saved = await service.setCheckInStatus('bk-1', true, undefined, { adults: 1 });
    assert.deepEqual(Object.keys(saved.checkedInQuantities ?? {}), ['day-2']);
    assert.deepEqual(saved.checkedInQuantities?.['day-2'], { adults: 1, children: 0, infants: 0 });
  });
});
