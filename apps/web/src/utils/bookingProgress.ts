import type {
  BookingSelectionInput,
  DayAttendeeSelection,
  PaymentMethod,
} from '@garba/shared';

type ProductSelection = { productId: string; quantity: number };

export interface SavedBookingProgress {
  selection: BookingSelectionInput;
  passMode: 'ALL_DAYS' | 'SPECIFIC_DAYS';
  selectedDayIds: string[];
  activeStep: number;
  fullName: string;
  email: string;
  phone: string;
  age: string;
  notes: string;
  paymentMethod: PaymentMethod;
  /** Stable purchase-attempt key; survives reload so a lost-response retry replays. */
  idempotencyKey?: string;
  updatedAt: string;
}

const STORAGE_PREFIX = 'garba_booking_progress:';
const MAX_COUNT = 99;

/**
 * Progress is kept in sessionStorage (tab-scoped, discarded on close) rather
 * than localStorage: it contains personal contact details that should not
 * linger indefinitely on shared/kiosk browsers.
 */
function storage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function getBookingProgressKey(eventId: string): string {
  return `${STORAGE_PREFIX}${eventId}`;
}

/** Coerces an untrusted stored count to an integer in [0, MAX_COUNT]. */
function sanitizeCount(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_COUNT, Math.floor(n)));
}

function sanitizeSelection(raw: unknown): BookingSelectionInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const sel = raw as Record<string, unknown>;

  const daySelections: DayAttendeeSelection[] = [];
  if (Array.isArray(sel.daySelections)) {
    for (const entry of sel.daySelections) {
      if (!entry || typeof entry !== 'object') continue;
      const d = entry as Record<string, unknown>;
      if (typeof d.dayId !== 'string' || !d.dayId) continue;
      daySelections.push({
        dayId: d.dayId,
        adults: sanitizeCount(d.adults),
        children: sanitizeCount(d.children),
        infants: sanitizeCount(d.infants),
      });
    }
  }

  const productSelections: ProductSelection[] = [];
  if (Array.isArray(sel.productSelections)) {
    for (const entry of sel.productSelections) {
      if (!entry || typeof entry !== 'object') continue;
      const p = entry as Record<string, unknown>;
      if (typeof p.productId !== 'string' || !p.productId) continue;
      productSelections.push({
        productId: p.productId,
        quantity: sanitizeCount(p.quantity),
      });
    }
  }

  return {
    allDaysAdults: sanitizeCount(sel.allDaysAdults),
    allDaysChildren: sanitizeCount(sel.allDaysChildren),
    allDaysInfants: sanitizeCount(sel.allDaysInfants),
    daySelections,
    ...(productSelections.length > 0 ? { productSelections } : {}),
  };
}

export function loadBookingProgress(eventId: string): SavedBookingProgress | null {
  const store = storage();
  if (!store || !eventId) return null;
  try {
    const raw = store.getItem(getBookingProgressKey(eventId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedBookingProgress>;
    if (!parsed || typeof parsed !== 'object') return null;
    const selection = sanitizeSelection(parsed.selection);
    if (!selection) return null;
    return {
      selection,
      passMode: parsed.passMode === 'SPECIFIC_DAYS' ? 'SPECIFIC_DAYS' : 'ALL_DAYS',
      selectedDayIds: Array.isArray(parsed.selectedDayIds)
        ? parsed.selectedDayIds.filter((d): d is string => typeof d === 'string')
        : [],
      activeStep:
        typeof parsed.activeStep === 'number'
          ? Math.max(0, Math.min(2, parsed.activeStep))
          : 0,
      fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
      email: typeof parsed.email === 'string' ? parsed.email : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      age: typeof parsed.age === 'string' ? parsed.age : '30',
      notes: typeof parsed.notes === 'string' ? parsed.notes : '',
      paymentMethod:
        parsed.paymentMethod === 'UPI_SIMULATED' ||
        parsed.paymentMethod === 'COUNTER_RESERVED' ||
        parsed.paymentMethod === 'CARD_SIMULATED'
          ? parsed.paymentMethod
          : 'CARD_SIMULATED',
      idempotencyKey:
        typeof parsed.idempotencyKey === 'string' && parsed.idempotencyKey
          ? parsed.idempotencyKey
          : undefined,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return null;
  }
}

export function saveBookingProgress(
  eventId: string,
  progress: Omit<SavedBookingProgress, 'updatedAt'>,
): void {
  const store = storage();
  if (!store || !eventId) return;
  try {
    const payload: SavedBookingProgress = {
      ...progress,
      updatedAt: new Date().toISOString(),
    };
    store.setItem(getBookingProgressKey(eventId), JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function clearBookingProgress(eventId: string): void {
  const store = storage();
  if (!store || !eventId) return;
  try {
    store.removeItem(getBookingProgressKey(eventId));
  } catch {
    // Ignore storage errors
  }
}

export function hasMeaningfulBookingProgress(progress: SavedBookingProgress | null): boolean {
  if (!progress) return false;
  const s = progress.selection;
  const hasTickets =
    s.allDaysAdults +
      s.allDaysChildren +
      s.allDaysInfants +
      (s.productSelections ?? []).reduce((sum, p) => sum + p.quantity, 0) +
      s.daySelections.reduce((sum, d) => sum + d.adults + d.children + d.infants, 0) >
    0;
  return (
    hasTickets ||
    progress.activeStep > 0 ||
    progress.selectedDayIds.length > 0 ||
    Boolean(
      progress.fullName.trim() ||
        progress.email.trim() ||
        progress.phone.trim() ||
        progress.notes.trim(),
    )
  );
}
