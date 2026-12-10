import type { SupportedLocale } from '../i18n/locales';

/**
 * Represents a single configurable festival night/day.
 */
export interface FestivalDay {
  /** Unique identifier (e.g., UUID or slug like "day-1"). */
  id: string;
  /** ISO date string (YYYY-MM-DD). */
  date: string;
  /** Human-readable label (e.g., "Night 1 - Opening Garba"). */
  label: string;
  /** Whether this day is currently open for booking. */
  isActive: boolean;
  /** Whether this day is currently opened by Admin for gate check-in. */
  isOpenForCheckIn?: boolean;
  /** ISO timestamp when this day was opened for check-in (latest opened day is active). */
  openedAt?: string;
  /** Optional per-day adult price override (falls back to config.dayPassAdultPrice). */
  adultPrice?: number;
  /** Optional per-day child price override (falls back to config.dayPassChildPrice). */
  childPrice?: number;
  /** Optional per-day Family Pass price override (falls back to config.familyPassPrice). */
  familyPassPrice?: number;
}

/**
 * Configurable product/add-on associated with an event (e.g., Dandiya Sticks).
 */
export interface EventProduct {
  /** Unique product identifier within the event. */
  id: string;
  /** Display name of the product (e.g., "Dandiya Sticks"). */
  name: string;
  /** Unit price in the event's configured currency. */
  price: number;
  /** Whether volunteers can distribute this product at the gate right now. */
  isOpenForDistribution?: boolean;
}

/**
 * Per-locale overrides for CMS event text, day labels, and product names.
 */
export interface LocalizedEventContent {
  festivalName?: string;
  tagline?: string;
  shortTagline?: string;
  description?: string;
  dayLabels?: Record<string, string>;
  productNames?: Record<string, string>;
}

/**
 * Configurable pricing and age-band rules for the festival.
 * Stored in PostgreSQL and editable without code changes.
 */
export interface FestivalPricingConfig {
  /** Unique configuration ID. */
  id: string;
  /** URL-friendly slug for the event (e.g., "sharad-navratri-garba-2026"). */
  slug?: string;
  /** Default fallback language for CMS content (defaults to 'en'). */
  defaultLocale?: SupportedLocale;
  /** Per-language CMS content overrides. */
  translations?: Partial<Record<SupportedLocale, LocalizedEventContent>>;
  /** Display name of the festival/event. */
  festivalName: string;
  /** Short hero subtitle shown on event cards and banners. */
  tagline?: string;
  /** Ultra-short badge text shown on event cards beside the Buy Passes button. */
  shortTagline?: string;
  /** Rich event description shown on the customer homepage and event card. */
  description?: string;
  /** Primary hero image URL. */
  heroImageUrl?: string;
  /** Additional gallery image URLs. */
  galleryImageUrls?: string[];
  /** Custom label for the event's add-on product (default: "Dandiya Sticks"). */
  addonLabel?: string;
  /** Configurable products associated with this event (e.g., Dandiya Sticks). */
  products?: EventProduct[];
  /** Whether this event is visible on the customer-facing homepage. */
  isPublished?: boolean;
  /** Sort order for displaying events. */
  displayOrder?: number;
  /** ISO 4217 currency code (e.g., "USD"). */
  currency: string;
  /** Minimum age (inclusive) for an Adult ticket (default: 12). */
  adultMinAge: number;
  /** Minimum age (inclusive) for a Child ticket; below this is free (default: 5). */
  childMinAge: number;
  /** Minimum age (inclusive) required for the person paying (default: 18). */
  payerMinAge: number;
  /** Single-day pass price for an adult. */
  dayPassAdultPrice: number;
  /** Single-day pass price for a child. */
  dayPassChildPrice: number;
  /** Whether All-Days pass pricing/booking is enabled for this event (default: true). */
  allDaysEnabled?: boolean;
  /** Flat all-days pass price for an adult. */
  allDaysAdultPrice: number;
  /** Flat all-days pass price for a child. */
  allDaysChildPrice: number;
  /** Flat single-day Family Pass price. */
  familyPassPrice: number;
  /** Number of adults included in one Family Pass (default: 2). */
  familyPassAdults: number;
  /** Number of children included in one Family Pass (default: 2). */
  familyPassChildren: number;
  /** Price per pair of Dandiya sticks. */
  dandiyaStickPrice: number;
  /** Configured festival days. */
  festivalDays: FestivalDay[];
}

/**
 * Per-day attendee counts selected by a user in a booking.
 */
export interface DayAttendeeSelection {
  /** ID of the selected FestivalDay. */
  dayId: string;
  /** Number of adults (age >= adultMinAge) attending on this day. */
  adults: number;
  /** Number of children (childMinAge <= age < adultMinAge) attending on this day. */
  children: number;
  /** Number of infants/toddlers (age < childMinAge) attending free on this day. */
  infants: number;
}

/**
 * Complete booking selection payload used for live price quotes and booking submission.
 */
export interface BookingSelectionInput {
  /** Number of adults purchasing an All-Days pass. */
  allDaysAdults: number;
  /** Number of children purchasing an All-Days pass. */
  allDaysChildren: number;
  /** Number of infants (< childMinAge) attending all days for free. */
  allDaysInfants: number;
  /** Per-day attendee selections for guests coming on specific days. */
  daySelections: DayAttendeeSelection[];
  /** Number of Dandiya stick pairs requested (legacy primary product quantity). */
  dandiyaPairs: number;
  /** Per-product quantities ordered for this event. */
  productSelections?: Array<{ productId: string; quantity: number }>;
}

/**
 * Individual itemized line in a calculated price breakdown.
 */
export interface PricingLineItem {
  /** Machine-readable category key for i18n rendering. */
  key:
    | 'all_days_adult'
    | 'all_days_child'
    | 'all_days_infant'
    | 'family_pass'
    | 'day_pass_adult'
    | 'day_pass_child'
    | 'day_pass_infant'
    | 'dandiya_sticks';
  /** Optional festival day ID for day-specific line items. */
  dayId?: string;
  /** Optional human-readable day label. */
  dayLabel?: string;
  /** Optional product ID for event product line items. */
  productId?: string;
  /** Optional human-readable product name. */
  productName?: string;
  /** Quantity of units (passes, people, or stick pairs). */
  quantity: number;
  /** Unit price in configured currency. */
  unitPrice: number;
  /** Subtotal for this line item (quantity * unitPrice). */
  subtotal: number;
}

/**
 * Complete deterministic result from the pricing engine.
 */
export interface PricingBreakdown {
  /** Itemized line items for display and receipt generation. */
  lineItems: PricingLineItem[];
  /** Number of Family Passes automatically applied across all selected days. */
  familyPassesApplied: number;
  /** Total amount saved by automatically bundling adults & children into Family Passes. */
  familyPassSavings: number;
  /** Total number of paid + free attendee-days or passes (for quick summary). */
  totalHeadcountSummary: {
    allDaysPeople: number;
    maxSingleDayPeople: number;
    dandiyaPairs: number;
  };
  /** Grand total amount due in configured currency. */
  totalAmount: number;
  /** ISO 4217 currency code. */
  currency: string;
  /** True if user selected enough individual days for an adult/child that All-Days might save money. */
  suggestAllDaysUpgrade: boolean;
}

/**
 * Payer contact and age verification details.
 */
export interface PayerDetails {
  /** Full name of the person paying (must be >= payerMinAge). */
  fullName: string;
  /** Email address for booking confirmation. */
  email: string;
  /** Phone number for door check-in lookup. */
  phone: string;
  /** Age of the payer in years (validated >= payerMinAge). */
  age: number;
  /** Preferred UI language at time of booking. */
  preferredLocale?: SupportedLocale;
}

/**
 * Payment method options (simulated online methods, counter reservation, or cash collected at gate).
 */
export type PaymentMethod = 'CARD_SIMULATED' | 'UPI_SIMULATED' | 'COUNTER_RESERVED' | 'CASH';

/**
 * Lifecycle status of a booking.
 */
export type BookingStatus = 'PAID' | 'PENDING_COUNTER' | 'CANCELLED';

/**
 * Request payload to create and pay for a booking.
 */
export interface CreateBookingPayload {
  /** Optional target event/config ID (defaults to active festival). */
  eventId?: string;
  payer: PayerDetails;
  selection: BookingSelectionInput;
  paymentMethod: PaymentMethod;
  /** Optional notes for temple volunteers (e.g., wheelchair access). */
  notes?: string;
}

/**
 * Persisted booking record returned by the API and shown to volunteers/users.
 */
export interface BookingRecord {
  id: string;
  /** Event/config ID associated with this booking, if multi-event. */
  eventId?: string;
  /** Short human-friendly confirmation code (e.g., "GRB-8492A"). */
  confirmationCode: string;
  status: BookingStatus;
  paymentMethod: PaymentMethod;
  payer: PayerDetails;
  selection: BookingSelectionInput;
  pricing: PricingBreakdown;
  notes?: string;
  /** Storage key/path for the generated confirmation receipt artifact. */
  receiptStorageKey?: string;
  /** Staff user ID who recorded a door/counter payment (e.g., cash collected at gate). */
  paidByUserId?: string;
  /** Staff username who recorded the payment. */
  paidByUsername?: string;
  /** Staff full name who recorded the payment. */
  paidByFullName?: string;
  /** ISO timestamp when a pending booking was paid at the door. */
  paidAt?: string;
  /** Whether volunteers at the door have checked this group in. */
  checkedIn: boolean;
  /** List of festival day IDs for which this booking has been checked in. */
  checkedInDays?: string[];
  /** List of event product IDs that have been fully distributed at the gate. */
  distributedProductIds?: string[];
  /** Map of productId -> quantity delivered at the gate. */
  deliveredProductQuantities?: Record<string, number>;
  /** ISO timestamp when checked in, if applicable. */
  checkedInAt?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Aggregate statistics for the volunteer door dashboard.
 */
export interface VolunteerDashboardStats {
  totalBookings: number;
  paidBookings: number;
  checkedInBookings: number;
  totalRevenue: number;
  totalDandiyaPairs: number;
  totalAllDaysPasses: number;
}

/** Per-product sales/delivery aggregate within one event. */
export interface EventProductStats {
  productId: string;
  /** Current catalogue name (product may have been renamed since sale). */
  name: string;
  price: number;
  orderedQty: number;
  deliveredQty: number;
  pendingDeliveryQty: number;
}

/** Booking/revenue/check-in aggregate for a single event. */
export interface EventDashboardStats {
  eventId: string | null;
  festivalName: string;
  slug?: string;
  isPublished: boolean;
  currency: string;
  totalBookings: number;
  paidBookings: number;
  pendingBookings: number;
  checkedInBookings: number;
  /** Checked-in as % of paid bookings (0–100, one decimal). */
  checkInRate: number;
  totalRevenue: number;
  allDaysPasses: number;
  /** Estimated headcount: all-days attendees + per-day attendees. */
  totalAttendees: number;
  products: EventProductStats[];
}

/** Multi-event operations overview for the staff dashboard. */
export interface DashboardOverview {
  totals: {
    totalBookings: number;
    paidBookings: number;
    pendingBookings: number;
    checkedInBookings: number;
    /** Sum across events (meaningful only within one currency). */
    totalRevenue: number;
    /** Revenue grouped by event currency — the trustworthy breakdown. */
    revenueByCurrency: Record<string, number>;
    totalAllDaysPasses: number;
    totalAttendees: number;
    totalProductsOrdered: number;
    totalProductsDelivered: number;
    totalProductsPending: number;
  };
  events: EventDashboardStats[];
  /** Global bookings per day for the last 14 days (zero-filled). */
  dailyBookings: Array<{ date: string; count: number }>;
  generatedAt: string;
}

export type VolunteerSortField =
  | 'createdAt'
  | 'confirmationCode'
  | 'payerName'
  | 'totalAmount'
  | 'status';

export type SortDirection = 'asc' | 'desc';

/**
 * Paginated response for the volunteer door check-in list.
 */
export interface PaginatedVolunteerBookings {
  items: BookingRecord[];
  total: number;
  page: number;
  limit: number;
}
