import { SUPPORTED_LOCALES } from '../i18n/locales';
import type {
  BookingSelectionInput,
  CreateBookingPayload,
  DayAttendeeSelection,
  FestivalPricingConfig,
} from '../models/festival.models';
import { getEventProducts } from '../pricing/pricing-engine';

/**
 * Structured validation error for shared FE/BE form & payload checks.
 */
export interface ValidationIssue {
  field: string;
  messageKey: string;
  params?: Record<string, string | number>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_CHARS_REGEX = /^[+0-9][0-9\s\-().]*$/;

/** Per-field quantity ceiling, aligned with the UI steppers and API DTOs. */
export const MAX_QUANTITY_PER_FIELD = 99;
/** Maximum accepted payer age. */
export const MAX_PAYER_AGE = 120;
/** Maximum accepted notes length. */
export const MAX_NOTES_LENGTH = 1000;

const SUPPORTED_LOCALE_CODES = new Set(SUPPORTED_LOCALES.map((l) => l.code));

function isValidCount(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_QUANTITY_PER_FIELD
  );
}

function countOrZero(value: unknown): number {
  return isValidCount(value) ? value : 0;
}

/**
 * Merges duplicate per-day entries by dayId (summing counts), so accompaniment
 * and validity checks run on the same shape pricing uses. Invalid (non-integer
 * or out-of-range) counts contribute 0 here; they are reported separately.
 */
export function mergeDaySelections(
  selection: BookingSelectionInput,
): Map<string, { adults: number; children: number; infants: number }> {
  const merged = new Map<string, { adults: number; children: number; infants: number }>();
  for (const day of selection.daySelections ?? []) {
    if (!day || typeof day.dayId !== 'string') continue;
    const existing = merged.get(day.dayId) ?? { adults: 0, children: 0, infants: 0 };
    existing.adults += countOrZero(day.adults);
    existing.children += countOrZero(day.children);
    existing.infants += countOrZero(day.infants);
    merged.set(day.dayId, existing);
  }
  return merged;
}

/**
 * Checks whether a booking selection contains at least one ticket pass.
 * Products/Dandiya sticks are add-ons only: a booking needs a ticket
 * (All-Days or any per-day pass), matching what the booking wizard allows.
 */
export function hasAnyBookingItem(selection: BookingSelectionInput): boolean {
  const hasAllDays =
    countOrZero(selection.allDaysAdults) > 0 ||
    countOrZero(selection.allDaysChildren) > 0 ||
    countOrZero(selection.allDaysInfants) > 0;
  if (hasAllDays) return true;
  for (const counts of mergeDaySelections(selection).values()) {
    if (counts.adults + counts.children + counts.infants > 0) return true;
  }
  return false;
}

/**
 * Ordered quantity for a product in a selection, summing any duplicate
 * entries (first-entry-only reads are a known footgun at distribution time).
 * Falls back to the legacy `dandiyaPairs` for the primary product when no
 * explicit product selections are present.
 */
export function getOrderedProductQuantity(
  selection: BookingSelectionInput,
  productId: string,
  config: Pick<FestivalPricingConfig, 'products' | 'addonLabel' | 'dandiyaStickPrice'>,
): number {
  const products = getEventProducts(config);
  const sumSelections = (selection.productSelections ?? [])
    .filter((p) => p && p.productId === productId)
    .reduce((sum, p) => sum + countOrZero(p.quantity), 0);
  if (selection.productSelections && selection.productSelections.length > 0) {
    return sumSelections;
  }
  return products[0]?.id === productId ? countOrZero(selection.dandiyaPairs) : sumSelections;
}

/**
 * Checks whether children or infants are selected without at least one accompanying adult.
 * Evaluated on day-merged counts, matching pricing semantics.
 */
export function hasUnaccompaniedChildren(selection: BookingSelectionInput): boolean {
  const allDaysAdults = countOrZero(selection.allDaysAdults);
  if (
    (countOrZero(selection.allDaysChildren) > 0 || countOrZero(selection.allDaysInfants) > 0) &&
    allDaysAdults < 1
  ) {
    return true;
  }

  for (const counts of mergeDaySelections(selection).values()) {
    if (
      (counts.children > 0 || counts.infants > 0) &&
      counts.adults < 1 &&
      allDaysAdults < 1
    ) {
      return true;
    }
  }
  return false;
}

function quantityIssue(field: string): ValidationIssue {
  return {
    field,
    messageKey: 'validation.quantityInvalid',
    params: { max: MAX_QUANTITY_PER_FIELD },
  };
}

/**
 * Validates only the ticket/product selection against the event config.
 * Used by both booking creation and the price-quote endpoint so the two
 * can never diverge again.
 */
export function validateBookingSelection(
  selection: BookingSelectionInput,
  config: FestivalPricingConfig,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  // Raw count integrity: every count must be an integer within [0, max].
  const rawFields: Array<[string, unknown]> = [
    ['selection.allDaysAdults', selection.allDaysAdults],
    ['selection.allDaysChildren', selection.allDaysChildren],
    ['selection.allDaysInfants', selection.allDaysInfants],
    ['selection.dandiyaPairs', selection.dandiyaPairs],
  ];
  for (const [field, value] of rawFields) {
    if (!isValidCount(value)) issues.push(quantityIssue(field));
  }
  for (const day of selection.daySelections ?? []) {
    if (!day || typeof day.dayId !== 'string') {
      issues.push({
        field: 'selection.daySelections',
        messageKey: 'validation.invalidDay',
      });
      continue;
    }
    if (!isValidCount(day.adults)) issues.push(quantityIssue(`selection.daySelections.${day.dayId}.adults`));
    if (!isValidCount(day.children)) {
      issues.push(quantityIssue(`selection.daySelections.${day.dayId}.children`));
    }
    if (!isValidCount(day.infants)) {
      issues.push(quantityIssue(`selection.daySelections.${day.dayId}.infants`));
    }
  }
  for (const product of selection.productSelections ?? []) {
    if (!product || typeof product.productId !== 'string') {
      issues.push({
        field: 'selection.productSelections',
        messageKey: 'validation.unknownProduct',
      });
      continue;
    }
    if (!isValidCount(product.quantity)) {
      issues.push(quantityIssue(`selection.productSelections.${product.productId}`));
    }
  }

  if (!hasAnyBookingItem(selection)) {
    issues.push({
      field: 'selection',
      messageKey: 'validation.emptySelection',
    });
  }

  if (hasUnaccompaniedChildren(selection)) {
    issues.push({
      field: 'selection.adults',
      messageKey: 'validation.adultRequiredForChildren',
    });
  }

  if (
    config.allDaysEnabled === false &&
    (countOrZero(selection.allDaysAdults) > 0 ||
      countOrZero(selection.allDaysChildren) > 0 ||
      countOrZero(selection.allDaysInfants) > 0)
  ) {
    issues.push({
      field: 'selection.allDays',
      messageKey: 'validation.allDaysDisabled',
    });
  }

  // Day validity + merged-cap check on merged counts.
  const validDayIds = new Set(
    (config.festivalDays ?? []).filter((d) => d.isActive).map((d) => d.id),
  );
  for (const [dayId, counts] of mergeDaySelections(selection).entries()) {
    const total = counts.adults + counts.children + counts.infants;
    if (total > 0 && !validDayIds.has(dayId)) {
      issues.push({
        field: `selection.daySelections.${dayId}`,
        messageKey: 'validation.invalidDay',
      });
    }
    if (
      counts.adults > MAX_QUANTITY_PER_FIELD ||
      counts.children > MAX_QUANTITY_PER_FIELD ||
      counts.infants > MAX_QUANTITY_PER_FIELD
    ) {
      issues.push(quantityIssue(`selection.daySelections.${dayId}`));
    }
  }

  // Product selections: known IDs only, no duplicates, and the legacy
  // dandiyaPairs must agree with the primary product's merged quantity.
  const productSelections = selection.productSelections ?? [];
  if (productSelections.length > 0) {
    const products = getEventProducts(config);
    const knownIds = new Set(products.map((p) => p.id));
    const seen = new Set<string>();
    for (const product of productSelections) {
      if (!product || typeof product.productId !== 'string') continue;
      if (!knownIds.has(product.productId)) {
        issues.push({
          field: `selection.productSelections.${product.productId}`,
          messageKey: 'validation.unknownProduct',
          params: { productId: product.productId },
        });
      }
      if (seen.has(product.productId)) {
        issues.push({
          field: `selection.productSelections.${product.productId}`,
          messageKey: 'validation.duplicateProduct',
          params: { productId: product.productId },
        });
      }
      seen.add(product.productId);
    }

    const primaryProduct = products[0];
    if (primaryProduct) {
      const primaryQty = getOrderedProductQuantity(selection, primaryProduct.id, config);
      if (primaryQty !== countOrZero(selection.dandiyaPairs)) {
        issues.push({
          field: 'selection.productSelections',
          messageKey: 'validation.productSelectionMismatch',
        });
      }
    }
  }

  return issues;
}

/**
 * Validates a complete booking payload against configurable festival rules.
 *
 * @param payload Booking submission payload.
 * @param config Active festival configuration (provides `payerMinAge` and valid `festivalDays`).
 * @returns Array of validation issues; empty array means valid.
 */
export function validateBookingPayload(
  payload: CreateBookingPayload,
  config: FestivalPricingConfig,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const { payer, selection } = payload;

  const fullName = typeof payer.fullName === 'string' ? payer.fullName.trim() : '';
  if (fullName.length < 2) {
    issues.push({
      field: 'payer.fullName',
      messageKey: 'validation.nameRequired',
    });
  } else if (fullName.length > 120) {
    issues.push({
      field: 'payer.fullName',
      messageKey: 'validation.nameTooLong',
    });
  }

  if (!payer.email || !EMAIL_REGEX.test(payer.email.trim())) {
    issues.push({
      field: 'payer.email',
      messageKey: 'validation.emailInvalid',
    });
  }

  const phone = typeof payer.phone === 'string' ? payer.phone.trim() : '';
  const phoneDigits = phone.replace(/\D/g, '');
  if (!PHONE_CHARS_REGEX.test(phone) || phoneDigits.length < 7) {
    issues.push({
      field: 'payer.phone',
      messageKey: 'validation.phoneInvalid',
    });
  }

  if (
    typeof payer.age !== 'number' ||
    !Number.isFinite(payer.age) ||
    !Number.isInteger(payer.age) ||
    payer.age > MAX_PAYER_AGE
  ) {
    issues.push({
      field: 'payer.age',
      messageKey: 'validation.ageInvalid',
      params: { maxAge: MAX_PAYER_AGE },
    });
  } else if (payer.age < config.payerMinAge) {
    issues.push({
      field: 'payer.age',
      messageKey: 'validation.payerTooYoung',
      params: { minAge: config.payerMinAge },
    });
  }

  if (
    payer.preferredLocale !== undefined &&
    !SUPPORTED_LOCALE_CODES.has(payer.preferredLocale)
  ) {
    issues.push({
      field: 'payer.preferredLocale',
      messageKey: 'validation.localeInvalid',
    });
  }

  if (payload.notes !== undefined && payload.notes.length > MAX_NOTES_LENGTH) {
    issues.push({
      field: 'notes',
      messageKey: 'validation.notesTooLong',
      params: { maxLength: MAX_NOTES_LENGTH },
    });
  }

  issues.push(...validateBookingSelection(selection, config));

  return issues;
}

/**
 * Normalizes a (validated) selection before persistence: merges duplicate
 * day/product entries and drops zero-count entries so downstream consumers
 * (pricing, door distribution, stats) always see the canonical shape.
 */
export function normalizeBookingSelection(
  selection: BookingSelectionInput,
): BookingSelectionInput {
  const daySelections: DayAttendeeSelection[] = [];
  for (const [dayId, counts] of mergeDaySelections(selection).entries()) {
    if (counts.adults + counts.children + counts.infants === 0) continue;
    daySelections.push({ dayId, ...counts });
  }

  const productMap = new Map<string, number>();
  for (const product of selection.productSelections ?? []) {
    if (!product || typeof product.productId !== 'string') continue;
    const qty = countOrZero(product.quantity);
    productMap.set(product.productId, (productMap.get(product.productId) ?? 0) + qty);
  }
  const productSelections = [...productMap.entries()]
    .filter(([, quantity]) => quantity > 0)
    .map(([productId, quantity]) => ({ productId, quantity }));

  return {
    allDaysAdults: countOrZero(selection.allDaysAdults),
    allDaysChildren: countOrZero(selection.allDaysChildren),
    allDaysInfants: countOrZero(selection.allDaysInfants),
    daySelections,
    dandiyaPairs: countOrZero(selection.dandiyaPairs),
    ...(productSelections.length > 0 ? { productSelections } : {}),
  };
}
