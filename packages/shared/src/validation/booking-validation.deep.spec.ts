import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getOrderedProductQuantity,
  hasAnyBookingItem,
  hasUnaccompaniedChildren,
  mergeDaySelections,
  normalizeBookingSelection,
  validateBookingPayload,
  validateBookingSelection,
} from './booking-validation';
import type { FestivalPricingConfig } from '../models/festival.models';

const CONFIG: FestivalPricingConfig = {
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
    { id: 'day-off', date: '2026-10-17', label: 'Inactive Night', isActive: false },
  ],
};

const payload = (over: Record<string, unknown> = {}) => ({
  payer: { fullName: 'Test User', email: 'test@example.com', phone: '+1 555-010-2222', age: 30 },
  selection: {
    allDaysAdults: 1,
    allDaysChildren: 0,
    allDaysInfants: 0,
    daySelections: [] as Array<{ dayId: string; adults: number; children: number; infants: number }>,
    productSelections: [],
  },
  paymentMethod: 'CARD_SIMULATED' as const,
  ...over,
});

const keys = (issues: ReturnType<typeof validateBookingPayload>) =>
  issues.map((i) => i.messageKey);

describe('payer field boundaries', () => {
  it('accepts a payer exactly at payerMinAge and exactly at the max age', () => {
    for (const age of [18, 120]) {
      const issues = validateBookingPayload(
        payload({ payer: { fullName: 'Test User', email: 't@e.com', phone: '5550100', age } }),
        CONFIG,
      );
      assert.equal(issues.length, 0, `age ${age} should pass, got ${JSON.stringify(issues)}`);
    }
    const over = validateBookingPayload(
      payload({ payer: { fullName: 'Test User', email: 't@e.com', phone: '5550100', age: 121 } }),
      CONFIG,
    );
    assert.ok(keys(over).includes('validation.ageInvalid'));
  });

  it('rejects NaN and non-number ages as invalid (not merely too young)', () => {
    for (const age of [Number.NaN, '30' as unknown as number, null as unknown as number]) {
      const issues = validateBookingPayload(
        payload({ payer: { fullName: 'Test User', email: 't@e.com', phone: '5550100', age } }),
        CONFIG,
      );
      assert.ok(keys(issues).includes('validation.ageInvalid'), `age=${String(age)}`);
    }
  });

  it('trims the name before length checks (1-char and 121-char boundaries)', () => {
    const short = validateBookingPayload(
      payload({ payer: { fullName: ' A ', email: 't@e.com', phone: '5550100', age: 30 } }),
      CONFIG,
    );
    assert.ok(keys(short).includes('validation.nameRequired'));
    const long = validateBookingPayload(
      payload({ payer: { fullName: 'x'.repeat(121), email: 't@e.com', phone: '5550100', age: 30 } }),
      CONFIG,
    );
    assert.ok(keys(long).includes('validation.nameTooLong'));
    const exact = validateBookingPayload(
      payload({ payer: { fullName: 'x'.repeat(120), email: 't@e.com', phone: '5550100', age: 30 } }),
      CONFIG,
    );
    assert.equal(exact.length, 0);
  });

  it('rejects a non-string name without crashing', () => {
    const issues = validateBookingPayload(
      payload({ payer: { fullName: 42, email: 't@e.com', phone: '5550100', age: 30 } }) as never,
      CONFIG,
    );
    assert.ok(keys(issues).includes('validation.nameRequired'));
  });

  it('enforces the email shape (dot required after @, no spaces)', () => {
    const bad = ['plainaddress', 'a@b', 'a b@c.d', 'a@.c', '', '@nodomain.com'];
    for (const email of bad) {
      const issues = validateBookingPayload(
        payload({ payer: { fullName: 'Test User', email, phone: '5550100', age: 30 } }),
        CONFIG,
      );
      assert.ok(keys(issues).includes('validation.emailInvalid'), `email=${email}`);
    }
    const good = validateBookingPayload(
      payload({ payer: { fullName: 'Test User', email: 'a@c.d', phone: '5550100', age: 30 } }),
      CONFIG,
    );
    assert.ok(!keys(good).includes('validation.emailInvalid'));
  });

  it('requires at least 7 phone digits and phone-safe characters', () => {
    const bad = ['123456', '555-CALL', 'phone12345'];
    for (const phone of bad) {
      const issues = validateBookingPayload(
        payload({ payer: { fullName: 'Test User', email: 't@e.com', phone, age: 30 } }),
        CONFIG,
      );
      assert.ok(keys(issues).includes('validation.phoneInvalid'), `phone=${phone}`);
    }
    const good = validateBookingPayload(
      payload({ payer: { fullName: 'Test User', email: 't@e.com', phone: '+91 98-7654 3210', age: 30 } }),
      CONFIG,
    );
    assert.ok(!keys(good).includes('validation.phoneInvalid'));
  });

  it('rejects unsupported preferredLocale and over-long notes at boundaries', () => {
    const badLocale = validateBookingPayload(
      payload({
        payer: { fullName: 'Test User', email: 't@e.com', phone: '5550100', age: 30, preferredLocale: 'fr' },
      }) as never,
      CONFIG,
    );
    assert.ok(keys(badLocale).includes('validation.localeInvalid'));

    const longNotes = validateBookingPayload(
      payload({ notes: 'x'.repeat(1001) }),
      CONFIG,
    );
    assert.ok(keys(longNotes).includes('validation.notesTooLong'));
    const exactNotes = validateBookingPayload(payload({ notes: 'x'.repeat(1000) }), CONFIG);
    assert.equal(exactNotes.length, 0);
  });
});

describe('selection rules deep edges', () => {
  const sel = (over: Record<string, unknown>) => ({
    allDaysAdults: 0,
    allDaysChildren: 0,
    allDaysInfants: 0,
    daySelections: [] as Array<{ dayId: string; adults: number; children: number; infants: number }>,
    productSelections: [] as Array<{ productId: string; quantity: number }>,
    ...over,
  });

  it('treats infants-only selections as unaccompanied (adult required)', () => {
    const issues = validateBookingSelection(sel({ allDaysInfants: 2 }), CONFIG);
    assert.ok(keys(issues).includes('validation.adultRequiredForChildren'));
    assert.equal(hasUnaccompaniedChildren(sel({ allDaysInfants: 2 })), true);
  });

  it('requires the accompanying adult on the SAME day, not a different day', () => {
    const crossDay = sel({
      daySelections: [
        { dayId: 'day-1', adults: 0, children: 1, infants: 0 },
        { dayId: 'day-2', adults: 2, children: 0, infants: 0 },
      ],
    });
    assert.equal(hasUnaccompaniedChildren(crossDay), true);
    // An All-Days adult pass covers unaccompanied-looking day children.
    assert.equal(hasUnaccompaniedChildren({ ...crossDay, allDaysAdults: 1 }), false);
  });

  it('rejects counts on unknown or inactive days, but tolerates zero-count stale entries', () => {
    const unknown = validateBookingSelection(
      sel({ daySelections: [{ dayId: 'ghost', adults: 1, children: 0, infants: 0 }] }),
      CONFIG,
    );
    assert.ok(keys(unknown).includes('validation.invalidDay'));

    const inactive = validateBookingSelection(
      sel({ daySelections: [{ dayId: 'day-off', adults: 1, children: 0, infants: 0 }] }),
      CONFIG,
    );
    assert.ok(keys(inactive).includes('validation.invalidDay'));

    const staleZero = validateBookingSelection(
      sel({
        allDaysAdults: 1,
        daySelections: [{ dayId: 'ghost', adults: 0, children: 0, infants: 0 }],
      }),
      CONFIG,
    );
    assert.ok(!keys(staleZero).includes('validation.invalidDay'));
  });

  it('caps quantities at 99 per entry and on merged duplicate day entries', () => {
    const atCap = validateBookingSelection(sel({ allDaysAdults: 99 }), CONFIG);
    assert.ok(!keys(atCap).includes('validation.quantityInvalid'));
    const overCap = validateBookingSelection(sel({ allDaysAdults: 100 }), CONFIG);
    assert.ok(keys(overCap).includes('validation.quantityInvalid'));

    const merged = validateBookingSelection(
      sel({
        daySelections: [
          { dayId: 'day-1', adults: 60, children: 0, infants: 0 },
          { dayId: 'day-1', adults: 60, children: 0, infants: 0 },
        ],
      }),
      CONFIG,
    );
    assert.ok(keys(merged).includes('validation.quantityInvalid'));
  });

  it('rejects negative and non-finite counts as quantityInvalid', () => {
    for (const v of [-1, Number.POSITIVE_INFINITY, Number.NaN]) {
      const issues = validateBookingSelection(sel({ allDaysAdults: v }), CONFIG);
      assert.ok(keys(issues).includes('validation.quantityInvalid'), `value=${v}`);
    }
  });

  it('flags all-days selections when the event disables all-days passes', () => {
    const cfg = { ...CONFIG, allDaysEnabled: false };
    const issues = validateBookingSelection(sel({ allDaysChildren: 1, allDaysAdults: 1 }), cfg);
    assert.ok(keys(issues).includes('validation.allDaysDisabled'));
    const dayOnly = validateBookingSelection(
      sel({ daySelections: [{ dayId: 'day-1', adults: 1, children: 0, infants: 0 }] }),
      cfg,
    );
    assert.ok(!keys(dayOnly).includes('validation.allDaysDisabled'));
  });

  it('caps product quantity per entry at 99', () => {
    const issues = validateBookingSelection(
      sel({
        allDaysAdults: 1,
        productSelections: [{ productId: 'product-primary', quantity: 100 }],
      }),
      CONFIG,
    );
    assert.ok(keys(issues).includes('validation.quantityInvalid'));
  });
});

describe('merge/normalize helpers', () => {
  const sel = (over: Record<string, unknown>) => ({
    allDaysAdults: 0,
    allDaysChildren: 0,
    allDaysInfants: 0,
    daySelections: [] as Array<{ dayId: string; adults: number; children: number; infants: number }>,
    productSelections: [] as Array<{ productId: string; quantity: number }>,
    ...over,
  });

  it('mergeDaySelections sums duplicates and skips malformed entries', () => {
    const merged = mergeDaySelections(
      sel({
        daySelections: [
          { dayId: 'day-1', adults: 1, children: 2, infants: 0 },
          { dayId: 'day-1', adults: 2, children: 0, infants: 1 },
          null,
          { adults: 5 },
        ],
      }) as never,
    );
    assert.deepEqual(merged.get('day-1'), { adults: 3, children: 2, infants: 1 });
    assert.equal(merged.size, 1);
  });

  it('normalizeBookingSelection merges days/products and drops zero entries', () => {
    const n = normalizeBookingSelection(
      sel({
        allDaysAdults: 1.5 as never, // invalid counts normalise to 0 via countOrZero
        daySelections: [
          { dayId: 'day-1', adults: 1, children: 0, infants: 0 },
          { dayId: 'day-1', adults: 0, children: 2, infants: 0 },
          { dayId: 'day-2', adults: 0, children: 0, infants: 0 },
        ],
        productSelections: [
          { productId: 'product-primary', quantity: 2 },
          { productId: 'product-primary', quantity: 3 },
          { productId: 'product-primary', quantity: 0 },
        ],
      }),
    );
    assert.equal(n.allDaysAdults, 0);
    assert.deepEqual(n.daySelections, [{ dayId: 'day-1', adults: 1, children: 2, infants: 0 }]);
    assert.deepEqual(n.productSelections, [{ productId: 'product-primary', quantity: 5 }]);
  });

  it('normalizeBookingSelection omits productSelections entirely when empty', () => {
    const n = normalizeBookingSelection(sel({ allDaysAdults: 1 }));
    assert.equal('productSelections' in n, false);
  });

  it('getOrderedProductQuantity sums duplicates and ignores invalid quantities', () => {
    const s = sel({
      productSelections: [
        { productId: 'product-primary', quantity: 2 },
        { productId: 'product-primary', quantity: 3 },
        { productId: 'product-primary', quantity: 1.5 as never },
        { productId: 'other', quantity: 9 },
      ],
    });
    assert.equal(getOrderedProductQuantity(s, 'product-primary'), 5);
    assert.equal(getOrderedProductQuantity(s, 'missing'), 0);
  });

  it('hasAnyBookingItem counts infants-only selections but not zero products', () => {
    assert.equal(hasAnyBookingItem(sel({ allDaysInfants: 1 })), true);
    assert.equal(
      hasAnyBookingItem(sel({ productSelections: [{ productId: 'product-primary', quantity: 2 }] })),
      false,
    );
    assert.equal(hasAnyBookingItem(sel({})), false);
  });
});
