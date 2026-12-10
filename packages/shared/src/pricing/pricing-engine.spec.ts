import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateBookingPrice } from './pricing-engine';
import { validateBookingPayload } from '../validation/booking-validation';
import type { FestivalPricingConfig } from '../models/festival.models';

const DEFAULT_CONFIG: FestivalPricingConfig = {
  id: 'default',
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
    { id: 'day-5', date: '2026-10-19', label: 'Night 5', isActive: true },
  ],
};

describe('calculateBookingPrice', () => {
  it('bundles 2 adults + 2 children on a single day into a $40 Family Pass', () => {
    const result = calculateBookingPrice(
      {
        allDaysAdults: 0,
        allDaysChildren: 0,
        allDaysInfants: 0,
        daySelections: [{ dayId: 'day-1', adults: 2, children: 2, infants: 1 }],
        productSelections: [{ productId: 'product-primary', quantity: 2 }],
      },
      DEFAULT_CONFIG,
    );

    assert.equal(result.familyPassesApplied, 1);
    assert.equal(result.familyPassSavings, 6);
    assert.equal(result.totalAmount, 50); // 40 family pass + 10 product + 0 infant
  });

  it('handles mixed all-days and single-day attendees accurately', () => {
    const result = calculateBookingPrice(
      {
        allDaysAdults: 1,
        allDaysChildren: 1,
        allDaysInfants: 0,
        daySelections: [{ dayId: 'day-2', adults: 3, children: 2, infants: 0 }],
        productSelections: [{ productId: 'product-primary', quantity: 1 }],
      },
      DEFAULT_CONFIG,
    );

    // 60 + 30 (all days) + 40 (1 family pass for 2A+2C) + 15 (remaining 1A) + 5 (product) = 150
    assert.equal(result.totalAmount, 150);
    assert.equal(result.familyPassesApplied, 1);
  });

  it('flags suggestAllDaysUpgrade when individual adult days reach break-even', () => {
    const result = calculateBookingPrice(
      {
        allDaysAdults: 0,
        allDaysChildren: 0,
        allDaysInfants: 0,
        daySelections: [
          { dayId: 'day-1', adults: 1, children: 0, infants: 0 },
          { dayId: 'day-2', adults: 1, children: 0, infants: 0 },
          { dayId: 'day-3', adults: 1, children: 0, infants: 0 },
          { dayId: 'day-4', adults: 1, children: 0, infants: 0 },
        ],
        productSelections: [],
      },
      DEFAULT_CONFIG,
    );

    assert.equal(result.suggestAllDaysUpgrade, true);
    assert.equal(result.totalAmount, 60);
  });
});

describe('validateBookingPayload', () => {
  it('rejects payers under configurable payerMinAge', () => {
    const issues = validateBookingPayload(
      {
        payer: {
          fullName: 'Young User',
          email: 'young@example.com',
          phone: '555-0100',
          age: 17,
        },
        selection: {
          allDaysAdults: 1,
          allDaysChildren: 0,
          allDaysInfants: 0,
          daySelections: [],
          productSelections: [],
        },
        paymentMethod: 'CARD_SIMULATED',
      },
      DEFAULT_CONFIG,
    );

    assert.equal(issues.length, 1);
    assert.equal(issues[0].field, 'payer.age');
  });

  it('rejects children or infants without at least one accompanying adult', () => {
    const issues = validateBookingPayload(
      {
        payer: {
          fullName: 'Parent User',
          email: 'parent@example.com',
          phone: '555-0101',
          age: 35,
        },
        selection: {
          allDaysAdults: 0,
          allDaysChildren: 1,
          allDaysInfants: 0,
          daySelections: [],
          productSelections: [],
        },
        paymentMethod: 'CARD_SIMULATED',
      },
      DEFAULT_CONFIG,
    );

    assert.equal(issues.length, 1);
    assert.equal(issues[0].field, 'selection.adults');
    assert.equal(issues[0].messageKey, 'validation.adultRequiredForChildren');
  });
});

describe('validateBookingPayload hardening', () => {
  const basePayload = {
    payer: { fullName: 'Test User', email: 'test@example.com', phone: '+1 555-010-2222', age: 30 },
    selection: {
      allDaysAdults: 1,
      allDaysChildren: 0,
      allDaysInfants: 0,
      daySelections: [] as Array<{ dayId: string; adults: number; children: number; infants: number }>,
      productSelections: [],
    },
    paymentMethod: 'CARD_SIMULATED' as const,
  };

  it('rejects quantities above the per-field cap', () => {
    const issues = validateBookingPayload(
      { ...basePayload, selection: { ...basePayload.selection, allDaysAdults: 100000 } },
      DEFAULT_CONFIG,
    );
    assert.ok(issues.some((i) => i.messageKey === 'validation.quantityInvalid'));
  });

  it('rejects non-integer quantities and ages', () => {
    const issues = validateBookingPayload(
      {
        ...basePayload,
        payer: { ...basePayload.payer, age: 18.5 },
        selection: { ...basePayload.selection, allDaysAdults: 0.5 },
      },
      DEFAULT_CONFIG,
    );
    assert.ok(issues.some((i) => i.field === 'payer.age'));
    assert.ok(issues.some((i) => i.field === 'selection.allDaysAdults'));
  });

  it('rejects ages above the maximum', () => {
    const issues = validateBookingPayload(
      { ...basePayload, payer: { ...basePayload.payer, age: 9999 } },
      DEFAULT_CONFIG,
    );
    assert.ok(issues.some((i) => i.field === 'payer.age'));
  });

  it('requires a ticket (product-only selections are empty)', () => {
    const issues = validateBookingPayload(
      {
        ...basePayload,
        selection: {
          ...basePayload.selection,
          allDaysAdults: 0,
          productSelections: [{ productId: 'product-primary', quantity: 2 }],
        },
      },
      DEFAULT_CONFIG,
    );
    assert.ok(issues.some((i) => i.messageKey === 'validation.emptySelection'));
  });

  it('rejects unknown and duplicate product selections', () => {
    const unknown = validateBookingPayload(
      {
        ...basePayload,
        selection: {
          ...basePayload.selection,
          productSelections: [{ productId: 'bogus-product', quantity: 1 }],
        },
      },
      DEFAULT_CONFIG,
    );
    assert.ok(unknown.some((i) => i.messageKey === 'validation.unknownProduct'));

    const duplicate = validateBookingPayload(
      {
        ...basePayload,
        selection: {
          ...basePayload.selection,
          productSelections: [
            { productId: 'product-primary', quantity: 2 },
            { productId: 'product-primary', quantity: 3 },
          ],
        },
      },
      DEFAULT_CONFIG,
    );
    assert.ok(duplicate.some((i) => i.messageKey === 'validation.duplicateProduct'));
  });

  it('accepts valid product selections alongside a ticket', () => {
    const issues = validateBookingPayload(
      {
        ...basePayload,
        selection: {
          ...basePayload.selection,
          productSelections: [{ productId: 'product-primary', quantity: 2 }],
        },
      },
      DEFAULT_CONFIG,
    );
    assert.equal(issues.length, 0);
  });

  it('ignores zero-quantity product entries (stale or unknown IDs included)', () => {
    const issues = validateBookingPayload(
      {
        ...basePayload,
        selection: {
          ...basePayload.selection,
          productSelections: [
            { productId: 'product-dandiya', quantity: 0 },
            { productId: 'product-primary', quantity: 0 },
          ],
        },
      },
      DEFAULT_CONFIG,
    );
    assert.equal(issues.length, 0);
  });

  it('evaluates accompaniment on merged duplicate day entries', () => {
    const issues = validateBookingPayload(
      {
        ...basePayload,
        selection: {
          allDaysAdults: 0,
          allDaysChildren: 0,
          allDaysInfants: 0,
          daySelections: [
            { dayId: 'day-1', adults: 0, children: 1, infants: 0 },
            { dayId: 'day-1', adults: 1, children: 0, infants: 0 },
          ],
          productSelections: [],
        },
      },
      DEFAULT_CONFIG,
    );
    assert.ok(!issues.some((i) => i.messageKey === 'validation.adultRequiredForChildren'));
  });

  it('rejects phone numbers without enough digits', () => {
    const issues = validateBookingPayload(
      { ...basePayload, payer: { ...basePayload.payer, phone: '!!!!!!!' } },
      DEFAULT_CONFIG,
    );
    assert.ok(issues.some((i) => i.field === 'payer.phone'));
  });
});
