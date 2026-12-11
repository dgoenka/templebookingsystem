import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBookingPrice,
  getEventProducts,
  getLatestOpenedDay,
  resolveLocalizedEventConfig,
} from './pricing-engine';
import type { FestivalPricingConfig } from '../models/festival.models';

const BASE: FestivalPricingConfig = {
  id: 'deep',
  festivalName: 'Navratri Garba',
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
  products: [{ id: 'product-primary', name: 'Test Product', price: 5, isOpenForDistribution: false }],
  festivalDays: [
    { id: 'day-1', date: '2026-10-15', label: 'Night 1', isActive: true },
    { id: 'day-2', date: '2026-10-16', label: 'Night 2', isActive: true },
    { id: 'day-3', date: '2026-10-17', label: 'Night 3', isActive: true },
    { id: 'day-4', date: '2026-10-18', label: 'Night 4', isActive: true },
  ],
};

const sel = (over: Partial<Parameters<typeof calculateBookingPrice>[0]>) => ({
  allDaysAdults: 0,
  allDaysChildren: 0,
  allDaysInfants: 0,
  daySelections: [],
  productSelections: [],
  ...over,
});

describe('calculateBookingPrice deep edges', () => {
  it('does not bundle when the Family Pass is not cheaper than individual tickets', () => {
    const cfg = { ...BASE, familyPassPrice: 46 }; // exactly regular cost 2*15+2*8
    const r = calculateBookingPrice(
      sel({ daySelections: [{ dayId: 'day-1', adults: 2, children: 2, infants: 0 }] }),
      cfg,
    );
    assert.equal(r.familyPassesApplied, 0);
    assert.equal(r.familyPassSavings, 0);
    assert.equal(r.totalAmount, 46);
  });

  it('bundles multiple times on one day and prices the remainder individually', () => {
    const r = calculateBookingPrice(
      sel({ daySelections: [{ dayId: 'day-1', adults: 5, children: 5, infants: 0 }] }),
      BASE,
    );
    // 2 bundles (4A+4C) = 80, remainder 1A (15) + 1C (8) = 103
    assert.equal(r.familyPassesApplied, 2);
    assert.equal(r.familyPassSavings, 12);
    assert.equal(r.totalAmount, 103);
  });

  it('honours per-night price overrides for bundle maths', () => {
    const cfg: FestivalPricingConfig = {
      ...BASE,
      festivalDays: BASE.festivalDays.map((d) =>
        d.id === 'day-1' ? { ...d, adultPrice: 30, childPrice: 20 } : d,
      ),
    };
    const r = calculateBookingPrice(
      sel({ daySelections: [{ dayId: 'day-1', adults: 2, children: 2, infants: 0 }] }),
      cfg,
    );
    // Regular would be 2*30+2*20=100; family 40 still applies.
    assert.equal(r.familyPassesApplied, 1);
    assert.equal(r.familyPassSavings, 60);
    assert.equal(r.totalAmount, 40);
  });

  it('honours a custom family-pass ratio from config', () => {
    const cfg = { ...BASE, familyPassAdults: 3, familyPassChildren: 1, familyPassPrice: 50 };
    const r = calculateBookingPrice(
      sel({ daySelections: [{ dayId: 'day-2', adults: 3, children: 1, infants: 0 }] }),
      cfg,
    );
    assert.equal(r.familyPassesApplied, 1);
    assert.equal(r.totalAmount, 50);
  });

  it('ignores all-days counts entirely when allDaysEnabled is false', () => {
    const cfg = { ...BASE, allDaysEnabled: false };
    const r = calculateBookingPrice(
      sel({ allDaysAdults: 4, allDaysChildren: 2, allDaysInfants: 1 }),
      cfg,
    );
    assert.equal(r.totalAmount, 0);
    assert.equal(r.lineItems.length, 0);
    assert.equal(r.totalHeadcountSummary.allDaysPeople, 0);
    assert.equal(r.suggestAllDaysUpgrade, false);
  });

  it('sanitises fractional, negative and NaN counts like the validator counts them at zero', () => {
    const r = calculateBookingPrice(
      sel({
        daySelections: [
          { dayId: 'day-1', adults: 2.9, children: -3, infants: Number.NaN },
        ],
      }),
      BASE,
    );
    // adults floors to 2 -> 2 * 15; children/infants drop to 0.
    assert.equal(r.totalAmount, 30);
    assert.equal(r.totalHeadcountSummary.maxSingleDayPeople, 2);
  });

  it('skips unknown day and product IDs instead of pricing them', () => {
    const r = calculateBookingPrice(
      sel({
        daySelections: [{ dayId: 'nope', adults: 5, children: 0, infants: 0 }],
        productSelections: [
          { productId: 'nope', quantity: 3 },
          { productId: 'product-primary', quantity: 2 },
        ],
      }),
      BASE,
    );
    assert.equal(r.totalAmount, 10);
    assert.equal(r.totalHeadcountSummary.totalProductQty, 2);
  });

  it('keeps line-item subtotals summing exactly to the total with cent prices', () => {
    const cfg: FestivalPricingConfig = {
      ...BASE,
      dayPassAdultPrice: 3.33,
      dayPassChildPrice: 1.11,
      products: [{ id: 'product-primary', name: 'P', price: 2.22, isOpenForDistribution: false }],
    };
    const r = calculateBookingPrice(
      sel({
        daySelections: [{ dayId: 'day-1', adults: 3, children: 3, infants: 2 }],
        productSelections: [{ productId: 'product-primary', quantity: 3 }],
      }),
      cfg,
    );
    const sum = Math.round(r.lineItems.reduce((s, li) => s + li.subtotal, 0) * 100) / 100;
    assert.equal(sum, r.totalAmount);
    assert.equal(r.totalAmount, 19.98); // 3*3.33 + 3*1.11 + 0 + 3*2.22
  });

  it('suggests All-Days from child break-even alone, and not below it', () => {
    const days = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        dayId: `day-${i + 1}`,
        adults: 0,
        children: 1,
        infants: 0,
      }));
    // child break-even = ceil(30/8) = 4 days
    assert.equal(calculateBookingPrice(sel({ daySelections: days(3) }), BASE).suggestAllDaysUpgrade, false);
    assert.equal(calculateBookingPrice(sel({ daySelections: days(4) }), BASE).suggestAllDaysUpgrade, true);
  });

  it('never suggests All-Days when day prices are zero (break-even guard)', () => {
    const cfg = { ...BASE, dayPassAdultPrice: 0, dayPassChildPrice: 0 };
    const r = calculateBookingPrice(
      sel({
        daySelections: [
          { dayId: 'day-1', adults: 2, children: 2, infants: 0 },
          { dayId: 'day-2', adults: 2, children: 2, infants: 0 },
        ],
      }),
      cfg,
    );
    assert.equal(r.suggestAllDaysUpgrade, false);
  });

  it('counts infants in headcount summaries but never charges for them', () => {
    const r = calculateBookingPrice(
      sel({
        allDaysInfants: 2,
        daySelections: [{ dayId: 'day-1', adults: 1, children: 0, infants: 3 }],
      }),
      BASE,
    );
    assert.equal(r.totalHeadcountSummary.allDaysPeople, 2);
    assert.equal(r.totalHeadcountSummary.maxSingleDayPeople, 4);
    assert.ok(r.lineItems.filter((li) => li.key.includes('infant')).every((li) => li.subtotal === 0));
  });

  it('prices a completely empty selection at zero with no line items', () => {
    const r = calculateBookingPrice(sel({}), BASE);
    assert.equal(r.totalAmount, 0);
    assert.deepEqual(r.lineItems, []);
  });
});

describe('getLatestOpenedDay', () => {
  const day = (id: string, openedAt?: string) => ({
    id,
    date: '2026-10-15',
    label: id,
    isActive: true,
    isOpenForCheckIn: true,
    openedAt,
  });

  it('returns undefined when nothing is open', () => {
    assert.equal(getLatestOpenedDay([]), undefined);
    assert.equal(getLatestOpenedDay([{ ...day('a'), isOpenForCheckIn: false }]), undefined);
    assert.equal(getLatestOpenedDay(undefined as never), undefined);
  });

  it('returns the day with the latest openedAt timestamp regardless of order', () => {
    const days = [
      day('newer', '2026-10-16T10:00:00Z'),
      day('older', '2026-10-15T10:00:00Z'),
      { ...day('closed', '2026-10-20T10:00:00Z'), isOpenForCheckIn: false },
    ];
    assert.equal(getLatestOpenedDay(days)?.id, 'newer');
    assert.equal(getLatestOpenedDay([...days].reverse())?.id, 'newer');
  });

  it('treats a missing openedAt as oldest, never as latest', () => {
    const days = [day('no-stamp'), day('stamped', '2026-10-15T10:00:00Z')];
    assert.equal(getLatestOpenedDay(days)?.id, 'stamped');
  });

  it('treats an unparseable openedAt as oldest, never as latest (no NaN sort leak)', () => {
    const days = [day('stamped', '2026-10-15T10:00:00Z'), day('garbage', 'not-a-date')];
    assert.equal(getLatestOpenedDay(days)?.id, 'stamped');
    assert.equal(getLatestOpenedDay([...days].reverse())?.id, 'stamped');
  });
});

describe('resolveLocalizedEventConfig', () => {
  const cfg: FestivalPricingConfig = {
    ...BASE,
    defaultLocale: 'en',
    translations: {
      hi: {
        festivalName: 'नवरात्रि गरबा',
        dayLabels: { 'day-1': 'रात १' },
        productNames: { 'product-primary': 'डांडिया' },
      },
      bn: { festivalName: '   ' },
    },
  };

  it('uses target-locale content when present, including day/product names', () => {
    const r = resolveLocalizedEventConfig(cfg, 'hi');
    assert.equal(r.festivalName, 'नवरात्रि गरबा');
    assert.equal(r.festivalDays[0].label, 'रात १');
    assert.equal(r.festivalDays[1].label, 'Night 2'); // untranslated -> base label
    assert.equal(r.products?.[0].name, 'डांडिया');
  });

  it('falls back to default-locale content, then base fields, for blank translations', () => {
    const r = resolveLocalizedEventConfig(cfg, 'bn'); // festivalName is whitespace only
    assert.equal(r.festivalName, 'Navratri Garba');
  });

  it('falls back to the default locale for an unsupported locale code', () => {
    const r = resolveLocalizedEventConfig(cfg, 'xx');
    assert.equal(r.festivalName, 'Navratri Garba');
  });

  it('ignores non-string stored CMS values instead of crashing', () => {
    const dirty = {
      ...cfg,
      translations: { hi: { festivalName: 42, dayLabels: { 'day-1': null } } },
    } as unknown as FestivalPricingConfig;
    const r = resolveLocalizedEventConfig(dirty, 'hi');
    assert.equal(r.festivalName, 'Navratri Garba');
    assert.equal(r.festivalDays[0].label, 'Night 1');
  });

  it('handles a config without translations or days/products', () => {
    const bare = { ...BASE, translations: undefined, festivalDays: undefined, products: undefined } as unknown as FestivalPricingConfig;
    const r = resolveLocalizedEventConfig(bare, 'hi');
    assert.equal(r.festivalName, 'Navratri Garba');
    assert.deepEqual(r.festivalDays, []);
    assert.deepEqual(r.products, []);
  });
});

describe('getEventProducts', () => {
  it('returns configured products as-is', () => {
    assert.equal(getEventProducts(BASE).length, 1);
    assert.equal(getEventProducts(BASE)[0].id, 'product-primary');
  });

  it('synthesises one disabled zero-price placeholder when none are configured', () => {
    assert.deepEqual(getEventProducts({ products: [] }), [
      { id: 'product-primary', name: 'Product', price: 0, isOpenForDistribution: false },
    ]);
    assert.equal(getEventProducts({ products: undefined })[0].price, 0);
  });
});
