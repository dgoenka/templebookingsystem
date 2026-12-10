import type { BookingRecord, FestivalPricingConfig } from '@garba/shared';

const STORAGE_KEY = 'garba_last_booking';

export interface SavedLastBooking {
  booking: BookingRecord;
  /** Event config snapshot (translations stripped to keep storage small). */
  config: FestivalPricingConfig;
  savedAt: string;
}

/**
 * Persists the most recent confirmed booking in browser storage so the pass
 * (with PDF download + wallet actions) remains available after a refresh
 * or accidental navigation away — until the user explicitly starts over.
 */
export function saveLastBooking(booking: BookingRecord, config: FestivalPricingConfig): void {
  try {
    const { translations: _translations, ...publicConfig } = config as FestivalPricingConfig & {
      translations?: unknown;
    };
    const payload: SavedLastBooking = {
      booking,
      config: publicConfig,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

export function loadLastBooking(): SavedLastBooking | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedLastBooking;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.booking?.confirmationCode !== 'string' ||
      typeof parsed.config?.id !== 'string'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearLastBooking(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
