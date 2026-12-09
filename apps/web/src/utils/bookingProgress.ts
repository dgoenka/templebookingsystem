import type { BookingSelectionInput, PaymentMethod } from '@garba/shared';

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
  updatedAt: string;
}

const STORAGE_PREFIX = 'garba_booking_progress:';

export function getBookingProgressKey(eventId: string): string {
  return `${STORAGE_PREFIX}${eventId}`;
}

export function loadBookingProgress(eventId: string): SavedBookingProgress | null {
  if (typeof window === 'undefined' || !eventId) return null;
  try {
    const raw = window.localStorage.getItem(getBookingProgressKey(eventId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedBookingProgress>;
    if (!parsed || typeof parsed !== 'object' || !parsed.selection) return null;
    return {
      selection: {
        allDaysAdults: Number(parsed.selection.allDaysAdults) || 0,
        allDaysChildren: Number(parsed.selection.allDaysChildren) || 0,
        allDaysInfants: Number(parsed.selection.allDaysInfants) || 0,
        daySelections: Array.isArray(parsed.selection.daySelections)
          ? parsed.selection.daySelections
          : [],
        dandiyaPairs: Number(parsed.selection.dandiyaPairs) || 0,
      },
      passMode: parsed.passMode === 'SPECIFIC_DAYS' ? 'SPECIFIC_DAYS' : 'ALL_DAYS',
      selectedDayIds: Array.isArray(parsed.selectedDayIds) ? parsed.selectedDayIds : [],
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
  if (typeof window === 'undefined' || !eventId) return;
  try {
    const payload: SavedBookingProgress = {
      ...progress,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(getBookingProgressKey(eventId), JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function clearBookingProgress(eventId: string): void {
  if (typeof window === 'undefined' || !eventId) return;
  try {
    window.localStorage.removeItem(getBookingProgressKey(eventId));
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
      s.dandiyaPairs +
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
