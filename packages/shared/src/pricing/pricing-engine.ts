import type { SupportedLocale } from '../i18n/locales';
import type {
  BookingSelectionInput,
  EventProduct,
  FestivalDay,
  FestivalPricingConfig,
  LocalizedEventContent,
  PricingBreakdown,
  PricingLineItem,
} from '../models/festival.models';

/**
 * Resolves localized CMS fields for a given locale, falling back to `config.defaultLocale`
 * and then to the base fields on `config`.
 */
export function resolveLocalizedEventConfig(
  config: FestivalPricingConfig,
  locale: string,
): FestivalPricingConfig {
  const defaultLoc = (config.defaultLocale ?? 'en') as SupportedLocale;
  const targetLoc = locale as SupportedLocale;
  const targetContent: LocalizedEventContent | undefined = config.translations?.[targetLoc];
  const fallbackContent: LocalizedEventContent | undefined =
    targetLoc !== defaultLoc ? config.translations?.[defaultLoc] : undefined;

  const pick = (a?: unknown, b?: unknown, c?: unknown): string => {
    // Stored CMS jsonb can hold non-strings on legacy rows; never call
    // string methods on untrusted shapes.
    if (typeof a === 'string' && a.trim()) return a;
    if (typeof b === 'string' && b.trim()) return b;
    return typeof c === 'string' ? c : '';
  };

  return {
    ...config,
    festivalName: pick(targetContent?.festivalName, fallbackContent?.festivalName, config.festivalName),
    tagline: pick(targetContent?.tagline, fallbackContent?.tagline, config.tagline),
    shortTagline: pick(
      targetContent?.shortTagline,
      fallbackContent?.shortTagline,
      config.shortTagline,
    ),
    description: pick(targetContent?.description, fallbackContent?.description, config.description),
    festivalDays: (config.festivalDays ?? []).map((day) => ({
      ...day,
      label: pick(
        targetContent?.dayLabels?.[day.id],
        fallbackContent?.dayLabels?.[day.id],
        day.label,
      ),
    })),
    products: (config.products ?? []).map((prod) => ({
      ...prod,
      name: pick(
        targetContent?.productNames?.[prod.id],
        fallbackContent?.productNames?.[prod.id],
        prod.name,
      ),
    })),
  };
}

/**
 * Returns the latest opened festival day for gate check-in, if any.
 */
export function getLatestOpenedDay(days: FestivalDay[]): FestivalDay | undefined {
  const opened = (days ?? []).filter((d) => d && d.isOpenForCheckIn);
  if (opened.length === 0) return undefined;
  return [...opened].sort((a, b) => {
    const tA = a.openedAt ? Date.parse(a.openedAt) : 0;
    const tB = b.openedAt ? Date.parse(b.openedAt) : 0;
    return tA - tB;
  })[opened.length - 1];
}

/**
 * Returns the configured products for an event, falling back to the legacy Dandiya add-on.
 */
export function getEventProducts(
  config: Pick<FestivalPricingConfig, 'products' | 'addonLabel' | 'dandiyaStickPrice'>,
): EventProduct[] {
  if (config.products && config.products.length > 0) {
    return config.products;
  }
  return [
    {
      id: 'product-dandiya',
      name: config.addonLabel?.trim() || 'Dandiya Sticks',
      price: config.dandiyaStickPrice ?? 0,
      isOpenForDistribution: false,
    },
  ];
}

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

  const dayMap = new Map((config.festivalDays ?? []).map((day) => [day.id, day]));
  const allDaysEnabled = config.allDaysEnabled !== false;

  const allDaysAdults = allDaysEnabled ? toNonNegativeInt(selection.allDaysAdults) : 0;
  const allDaysChildren = allDaysEnabled ? toNonNegativeInt(selection.allDaysChildren) : 0;
  const allDaysInfants = allDaysEnabled ? toNonNegativeInt(selection.allDaysInfants) : 0;
  const dandiyaPairs = toNonNegativeInt(selection.dandiyaPairs);

  // 1. All-Days Passes
  if (allDaysEnabled && allDaysAdults > 0) {
    const subtotal = roundCurrency(allDaysAdults * config.allDaysAdultPrice);
    lineItems.push({
      key: 'all_days_adult',
      quantity: allDaysAdults,
      unitPrice: config.allDaysAdultPrice,
      subtotal,
    });
    totalAmount += subtotal;
  }

  if (allDaysEnabled && allDaysChildren > 0) {
    const subtotal = roundCurrency(allDaysChildren * config.allDaysChildPrice);
    lineItems.push({
      key: 'all_days_child',
      quantity: allDaysChildren,
      unitPrice: config.allDaysChildPrice,
      subtotal,
    });
    totalAmount += subtotal;
  }

  if (allDaysEnabled && allDaysInfants > 0) {
    lineItems.push({
      key: 'all_days_infant',
      quantity: allDaysInfants,
      unitPrice: 0,
      subtotal: 0,
    });
  }

  // 2. Per-Day Selections with automatic Family Pass bundling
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

    const dayAdultPrice = day.adultPrice ?? config.dayPassAdultPrice;
    const dayChildPrice = day.childPrice ?? config.dayPassChildPrice;
    const dayFamilyPassPrice = day.familyPassPrice ?? config.familyPassPrice;

    const regularBundleCost =
      config.familyPassAdults * dayAdultPrice +
      config.familyPassChildren * dayChildPrice;
    const isFamilyPassCheaper =
      config.familyPassAdults > 0 &&
      config.familyPassChildren > 0 &&
      dayFamilyPassPrice < regularBundleCost;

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
        const bundleSubtotal = roundCurrency(possibleBundles * dayFamilyPassPrice);
        lineItems.push({
          key: 'family_pass',
          dayId: day.id,
          dayLabel: day.label,
          quantity: possibleBundles,
          unitPrice: dayFamilyPassPrice,
          subtotal: bundleSubtotal,
        });
        totalAmount += bundleSubtotal;
        familyPassesApplied += possibleBundles;
        familyPassSavings += roundCurrency(
          possibleBundles * (regularBundleCost - dayFamilyPassPrice),
        );

        remainingAdults -= possibleBundles * config.familyPassAdults;
        remainingChildren -= possibleBundles * config.familyPassChildren;
      }
    }

    if (remainingAdults > 0) {
      const subtotal = roundCurrency(remainingAdults * dayAdultPrice);
      lineItems.push({
        key: 'day_pass_adult',
        dayId: day.id,
        dayLabel: day.label,
        quantity: remainingAdults,
        unitPrice: dayAdultPrice,
        subtotal,
      });
      totalAmount += subtotal;
    }

    if (remainingChildren > 0) {
      const subtotal = roundCurrency(remainingChildren * dayChildPrice);
      lineItems.push({
        key: 'day_pass_child',
        dayId: day.id,
        dayLabel: day.label,
        quantity: remainingChildren,
        unitPrice: dayChildPrice,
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

  // 3. Event Products / Dandiya Sticks
  const products = getEventProducts(config);
  let totalProductQty = 0;

  if (selection.productSelections && selection.productSelections.length > 0) {
    const productMap = new Map(products.map((p) => [p.id, p]));
    for (const item of selection.productSelections) {
      const qty = toNonNegativeInt(item.quantity);
      if (qty <= 0) continue;
      const product = productMap.get(item.productId);
      if (!product) continue;
      const subtotal = roundCurrency(qty * product.price);
      lineItems.push({
        key: 'dandiya_sticks',
        productId: product.id,
        productName: product.name,
        quantity: qty,
        unitPrice: product.price,
        subtotal,
      });
      totalAmount += subtotal;
      totalProductQty += qty;
    }
  } else if (dandiyaPairs > 0) {
    const primaryProduct = products[0];
    const unitPrice = primaryProduct ? primaryProduct.price : config.dandiyaStickPrice;
    const subtotal = roundCurrency(dandiyaPairs * unitPrice);
    lineItems.push({
      key: 'dandiya_sticks',
      productId: primaryProduct?.id ?? 'product-dandiya',
      productName: primaryProduct?.name ?? (config.addonLabel || 'Dandiya Sticks'),
      quantity: dandiyaPairs,
      unitPrice,
      subtotal,
    });
    totalAmount += subtotal;
    totalProductQty = dandiyaPairs;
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
    allDaysEnabled &&
    (totalDayAdultSelections >= adultBreakEvenDays ||
      totalDayChildSelections >= childBreakEvenDays);

  return {
    lineItems,
    familyPassesApplied,
    familyPassSavings: roundCurrency(familyPassSavings),
    totalHeadcountSummary: {
      allDaysPeople: allDaysAdults + allDaysChildren + allDaysInfants,
      maxSingleDayPeople,
      dandiyaPairs: totalProductQty,
    },
    totalAmount: roundCurrency(totalAmount),
    currency: config.currency,
    suggestAllDaysUpgrade,
  };
}
