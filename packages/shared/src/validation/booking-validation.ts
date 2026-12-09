import type {
  BookingSelectionInput,
  CreateBookingPayload,
  FestivalPricingConfig,
} from '../models/festival.models';

/**
 * Structured validation error for shared FE/BE form & payload checks.
 */
export interface ValidationIssue {
  field: string;
  messageKey: string;
  params?: Record<string, string | number>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Checks whether a booking selection contains at least one ticket or Dandiya pair.
 */
export function hasAnyBookingItem(selection: BookingSelectionInput): boolean {
  const hasAllDays =
    selection.allDaysAdults > 0 ||
    selection.allDaysChildren > 0 ||
    selection.allDaysInfants > 0;

  const hasPerDay = (selection.daySelections ?? []).some(
    (d) => d.adults > 0 || d.children > 0 || d.infants > 0,
  );

  return hasAllDays || hasPerDay || selection.dandiyaPairs > 0;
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

  if (!payer.fullName || payer.fullName.trim().length < 2) {
    issues.push({
      field: 'payer.fullName',
      messageKey: 'validation.nameRequired',
    });
  }

  if (!payer.email || !EMAIL_REGEX.test(payer.email.trim())) {
    issues.push({
      field: 'payer.email',
      messageKey: 'validation.emailInvalid',
    });
  }

  if (!payer.phone || payer.phone.trim().length < 7) {
    issues.push({
      field: 'payer.phone',
      messageKey: 'validation.phoneInvalid',
    });
  }

  if (
    typeof payer.age !== 'number' ||
    !Number.isFinite(payer.age) ||
    payer.age < config.payerMinAge
  ) {
    issues.push({
      field: 'payer.age',
      messageKey: 'validation.payerTooYoung',
      params: { minAge: config.payerMinAge },
    });
  }

  if (!hasAnyBookingItem(selection)) {
    issues.push({
      field: 'selection',
      messageKey: 'validation.emptySelection',
    });
  }

  if (
    config.allDaysEnabled === false &&
    (selection.allDaysAdults > 0 || selection.allDaysChildren > 0 || selection.allDaysInfants > 0)
  ) {
    issues.push({
      field: 'selection.allDays',
      messageKey: 'validation.allDaysDisabled',
    });
  }

  const validDayIds = new Set(config.festivalDays.filter((d) => d.isActive).map((d) => d.id));
  for (const day of selection.daySelections ?? []) {
    if ((day.adults > 0 || day.children > 0 || day.infants > 0) && !validDayIds.has(day.dayId)) {
      issues.push({
        field: `selection.daySelections.${day.dayId}`,
        messageKey: 'validation.invalidDay',
      });
    }
  }

  return issues;
}
