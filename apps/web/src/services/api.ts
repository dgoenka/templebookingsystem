import type {
  BookingRecord,
  BookingSelectionInput,
  CreateBookingPayload,
  FestivalPricingConfig,
  PaginatedVolunteerBookings,
  PricingBreakdown,
  VolunteerDashboardStats,
} from '@garba/shared';

const API_BASE = import.meta.env.VITE_API_URL ?? '/api';

/**
 * Generic JSON fetch wrapper with structured error extraction.
 */
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (!response.ok) {
    let errorMessage = `Request failed (${response.status})`;
    try {
      const data = (await response.json()) as { message?: string | string[] };
      if (Array.isArray(data.message)) {
        errorMessage = data.message.join(', ');
      } else if (data.message) {
        errorMessage = data.message;
      }
    } catch {
      // Ignore JSON parse failures on error responses
    }
    throw new Error(errorMessage);
  }

  return (await response.json()) as T;
}

/**
 * Typed REST API client for the Garba Festival Booking backend.
 */
export const apiClient = {
  /** Fetches the active configurable pricing, age rules, and festival days. */
  getConfig(): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>('/config');
  },

  /** Lists all published events for the customer homepage. */
  listPublishedEvents(): Promise<FestivalPricingConfig[]> {
    return request<FestivalPricingConfig[]>('/config/events');
  },

  /** Fetches a single event configuration by slug or UUID. */
  getEvent(slugOrId: string): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>(`/config/events/${encodeURIComponent(slugOrId)}`);
  },

  /** Updates configurable pricing, age thresholds, or festival dates. */
  updateConfig(payload: Partial<FestivalPricingConfig>): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>('/config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  /** Requests an authoritative server-side price quote. */
  getQuote(selection: BookingSelectionInput): Promise<PricingBreakdown> {
    return request<PricingBreakdown>('/bookings/quote', {
      method: 'POST',
      body: JSON.stringify(selection),
    });
  },

  /** Submits a booking with simulated payment and returns the confirmed record. */
  createBooking(payload: CreateBookingPayload): Promise<BookingRecord> {
    return request<BookingRecord>('/bookings', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /** Retrieves a booking by confirmation code. */
  getBookingByCode(code: string): Promise<BookingRecord> {
    return request<BookingRecord>(`/bookings/${encodeURIComponent(code)}`);
  },

  /** Returns the direct download URL for a booking's stored receipt JSON. */
  getReceiptUrl(code: string): string {
    return `${API_BASE}/bookings/${encodeURIComponent(code)}/receipt`;
  },

  /** Lists bookings for the volunteer door dashboard. */
  listVolunteerBookings(params: {
    search?: string;
    status?: string;
    checkedIn?: string;
    dayId?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedVolunteerBookings> {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.status) query.set('status', params.status);
    if (params.checkedIn) query.set('checkedIn', params.checkedIn);
    if (params.dayId) query.set('dayId', params.dayId);
    if (params.page !== undefined) query.set('page', String(params.page));
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    const qs = query.toString();
    return request<PaginatedVolunteerBookings>(`/volunteers/bookings${qs ? `?${qs}` : ''}`);
  },

  /** Fetches aggregate metrics for the volunteer dashboard. */
  getVolunteerStats(): Promise<VolunteerDashboardStats> {
    return request<VolunteerDashboardStats>('/volunteers/stats');
  },

  /** Toggles door check-in status for a booking. */
  setCheckIn(bookingId: string, checkedIn: boolean): Promise<BookingRecord> {
    return request<BookingRecord>(`/volunteers/bookings/${encodeURIComponent(bookingId)}/check-in`, {
      method: 'PATCH',
      body: JSON.stringify({ checkedIn }),
    });
  },
};
