import type {
  BookingSelectionInput,
  FestivalPricingConfig,
  PricingBreakdown,
  PricingLineItem,
} from '../models/festival.models';

/**
 * Rounds currency values to 2 decimal places to avoid floating-point drift.
 */
function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Sanitizes a numeric count to a non-negative integer.
 */
function toNonNegativeInt(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.floor(value);
}

/**
 * Calculates the complete, itemized price breakdown for a Garba booking.
 *
 * Key domain rules implemented:
 * 1. All prices and thresholds come from `FestivalPricingConfig` (never hardcoded).
 * 2. Automatic Family Pass optimization: on each selected day, every group of
 *    `familyPassAdults` + `familyPassChildren` is automatically bundled into a
 *    Family Pass whenever doing so is cheaper than individual day passes.
 * 3. Under-5 (below `childMinAge`) attendees are tracked at $0 for accurate door headcounts.
 * 4. Dandiya sticks are priced per pair regardless of days attended.
 *
 * @param selection User's current ticket and Dandiya selections.
 * @param config Active festival pricing and day configuration.
 * @returns Deterministic itemized pricing breakdown.
 */
export function calculateBookingPrice(
  selection: BookingSelectionInput,
  config: FestivalPricingConfig,
): PricingBreakdown {
  const lineItems: PricingLineItem[] = [];
  let totalAmount = 0;
  let familyPassesApplied = 0;
  let familyPassSavings = 0;

  const dayMap = new Map(config.festivalDays.map((day) => [day.id, day]));

  const allDaysAdults = toNonNegativeInt(selection.allDaysAdults);
  const allDaysChildren = toNonNegativeInt(selection.allDaysChildren);
  const allDaysInfants = toNonNegativeInt(selection.allDaysInfants);
  const dandiyaPairs = toNonNegativeInt(selection.dandiyaPairs);

  // 1. All-Days Passes
  if (allDaysAdults > 0) {
    const subtotal = roundCurrency(allDaysAdults * config.allDaysAdultPrice);
    lineItems.push({
      key: 'all_days_adult',
      quantity: allDaysAdults,
      unitPrice: config.allDaysAdultPrice,
      subtotal,
    });
    totalAmount += subtotal;
  }

  if (allDaysChildren > 0) {
    const subtotal = roundCurrency(allDaysChildren * config.allDaysChildPrice);
    lineItems.push({
      key: 'all_days_child',
      quantity: allDaysChildren,
      unitPrice: config.allDaysChildPrice,
      subtotal,
    });
    totalAmount += subtotal;
  }

  if (allDaysInfants > 0) {
    lineItems.push({
      key: 'all_days_infant',
      quantity: allDaysInfants,
      unitPrice: 0,
      subtotal: 0,
    });
  }

  // 2. Per-Day Selections with automatic Family Pass bundling
  const regularBundleCost =
    config.familyPassAdults * config.dayPassAdultPrice +
    config.familyPassChildren * config.dayPassChildPrice;
  const isFamilyPassCheaper =
    config.familyPassAdults > 0 &&
    config.familyPassChildren > 0 &&
    config.familyPassPrice < regularBundleCost;

  let maxSingleDayPeople = 0;
  let totalDayAdultSelections = 0;
  let totalDayChildSelections = 0;

  // Deduplicate day selections by dayId by summing if duplicate entries are passed
  const mergedDays = new Map<string, { adults: number; children: number; infants: number }>();
  for (const entry of selection.daySelections ?? []) {
    if (!dayMap.has(entry.dayId)) {
      continue;
    }
    const existing = mergedDays.get(entry.dayId) ?? { adults: 0, children: 0, infants: 0 };
    existing.adults += toNonNegativeInt(entry.adults);
    existing.children += toNonNegativeInt(entry.children);
    existing.infants += toNonNegativeInt(entry.infants);
    mergedDays.set(entry.dayId, existing);
  }

  for (const [dayId, counts] of mergedDays.entries()) {
    const day = dayMap.get(dayId);
    if (!day) continue;

    const totalForDay = counts.adults + counts.children + counts.infants;
    if (totalForDay === 0) continue;

    if (totalForDay > maxSingleDayPeople) {
      maxSingleDayPeople = totalForDay;
    }
    if (counts.adults > 0) totalDayAdultSelections += 1;
    if (counts.children > 0) totalDayChildSelections += 1;

    let remainingAdults = counts.adults;
    let remainingChildren = counts.children;

    if (isFamilyPassCheaper) {
      const possibleBundles = Math.min(
        Math.floor(remainingAdults / config.familyPassAdults),
        Math.floor(remainingChildren / config.familyPassChildren),
      );

      if (possibleBundles > 0) {
        const bundleSubtotal = roundCurrency(possibleBundles * config.familyPassPrice);
        lineItems.push({
          key: 'family_pass',
          dayId: day.id,
          dayLabel: day.label,
          quantity: possibleBundles,
          unitPrice: config.familyPassPrice,
          subtotal: bundleSubtotal,
        });
        totalAmount += bundleSubtotal;
        familyPassesApplied += possibleBundles;
        familyPassSavings += roundCurrency(
          possibleBundles * (regularBundleCost - config.familyPassPrice),
        );

        remainingAdults -= possibleBundles * config.familyPassAdults;
        remainingChildren -= possibleBundles * config.familyPassChildren;
      }
    }

    if (remainingAdults > 0) {
      const subtotal = roundCurrency(remainingAdults * config.dayPassAdultPrice);
      lineItems.push({
        key: 'day_pass_adult',
        dayId: day.id,
        dayLabel: day.label,
        quantity: remainingAdults,
        unitPrice: config.dayPassAdultPrice,
        subtotal,
      });
      totalAmount += subtotal;
    }

    if (remainingChildren > 0) {
      const subtotal = roundCurrency(remainingChildren * config.dayPassChildPrice);
      lineItems.push({
        key: 'day_pass_child',
        dayId: day.id,
        dayLabel: day.label,
        quantity: remainingChildren,
        unitPrice: config.dayPassChildPrice,
        subtotal,
      });
      totalAmount += subtotal;
    }

    if (counts.infants > 0) {
      lineItems.push({
        key: 'day_pass_infant',
        dayId: day.id,
        dayLabel: day.label,
        quantity: counts.infants,
        unitPrice: 0,
        subtotal: 0,
      });
    }
  }

  // 3. Dandiya Sticks
  if (dandiyaPairs > 0) {
    const subtotal = roundCurrency(dandiyaPairs * config.dandiyaStickPrice);
    lineItems.push({
      key: 'dandiya_sticks',
      quantity: dandiyaPairs,
      unitPrice: config.dandiyaStickPrice,
      subtotal,
    });
    totalAmount += subtotal;
  }

  // 4. Smart hint: if user picked individual passes on enough days that All-Days is cheaper
  const adultBreakEvenDays =
    config.dayPassAdultPrice > 0
      ? Math.ceil(config.allDaysAdultPrice / config.dayPassAdultPrice)
      : Number.POSITIVE_INFINITY;
  const childBreakEvenDays =
    config.dayPassChildPrice > 0
      ? Math.ceil(config.allDaysChildPrice / config.dayPassChildPrice)
      : Number.POSITIVE_INFINITY;

  const suggestAllDaysUpgrade =
    totalDayAdultSelections >= adultBreakEvenDays ||
    totalDayChildSelections >= childBreakEvenDays;

  return {
    lineItems,
    familyPassesApplied,
    familyPassSavings: roundCurrency(familyPassSavings),
    totalHeadcountSummary: {
      allDaysPeople: allDaysAdults + allDaysChildren + allDaysInfants,
      maxSingleDayPeople,
      dandiyaPairs,
    },
    totalAmount: roundCurrency(totalAmount),
    currency: config.currency,
    suggestAllDaysUpgrade,
  };
}
