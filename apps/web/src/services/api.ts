import type {
  BookingRecord,
  BookingSelectionInput,
  CreateBookingPayload,
  FestivalPricingConfig,
  PaginatedVolunteerBookings,
  PricingBreakdown,
} from '@garba/shared';

const API_BASE = import.meta.env.VITE_API_URL ?? '/api';
const REQUEST_TIMEOUT_MS = 20_000;

/** Structured validation issue returned by the API (shared FE/BE keys). */
export interface ApiValidationIssue {
  field: string;
  messageKey: string;
  params?: Record<string, string | number>;
}

/** Error carrying HTTP status and structured validation details. */
export class ApiError extends Error {
  readonly status: number;
  readonly issues?: ApiValidationIssue[];
  readonly fieldErrors?: Array<{ field: string; message: string }>;

  constructor(
    message: string,
    status: number,
    details?: { issues?: ApiValidationIssue[]; fieldErrors?: Array<{ field: string; message: string }> },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.issues = details?.issues;
    this.fieldErrors = details?.fieldErrors;
  }
}

interface ApiErrorBody {
  message?: string | string[];
  issues?: ApiValidationIssue[];
  errors?: Array<{ field: string; message: string }>;
}

/**
 * Generic JSON fetch wrapper with timeout, structured error extraction
 * (status + validation issues / field errors preserved for the UI).
 */
async function requestOnce<T>(path: string, options?: RequestInit): Promise<T> {
  const { headers, signal, ...rest } = options ?? {};
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...rest,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(headers ?? {}),
      },
    });

    if (!response.ok) {
      let errorMessage = `Request failed (${response.status})`;
      let issues: ApiValidationIssue[] | undefined;
      let fieldErrors: Array<{ field: string; message: string }> | undefined;
      try {
        const data = (await response.json()) as ApiErrorBody;
        issues = data.issues;
        fieldErrors = data.errors;
        if (Array.isArray(data.message)) {
          errorMessage = data.message.join(', ');
        } else if (data.message) {
          errorMessage = data.message;
        }
        if (fieldErrors && fieldErrors.length > 0 && errorMessage === 'Validation failed') {
          errorMessage = fieldErrors.map((e) => e.message).join(', ');
        }
      } catch {
        // Ignore JSON parse failures on error responses
      }
      throw new ApiError(errorMessage, response.status, { issues, fieldErrors });
    }

    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError('Request timed out. Please check your connection and try again.', 0);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Retries transient failures from a sleeping free-tier API instance
 * (spin-up can take 30-60s, longer than one request timeout). Only GETs
 * and idempotency-keyed requests are retried — both replay safely.
 */
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const method = (options?.method ?? 'GET').toUpperCase();
  const headerKeys = Object.keys(
    (options?.headers as Record<string, string> | undefined) ?? {},
  );
  const hasIdempotencyKey = headerKeys.some(
    (k) => k.toLowerCase() === 'idempotency-key',
  );
  const maxAttempts = method === 'GET' || hasIdempotencyKey ? 4 : 1;
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await requestOnce<T>(path, options);
    } catch (error) {
      lastError = error;
      if (options?.signal?.aborted) throw error;
      const isTimeout = error instanceof ApiError && error.status === 0;
      const isNetworkFailure = error instanceof TypeError;
      if ((!isTimeout && !isNetworkFailure) || attempt === maxAttempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    }
  }
  throw lastError;
}

/** Strips server-managed fields before sending an update payload. */
function stripServerFields(payload: Partial<FestivalPricingConfig>): Partial<FestivalPricingConfig> {
  const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = payload as Partial<
    FestivalPricingConfig
  > & { createdAt?: string; updatedAt?: string; version?: number; idempotencyKey?: string };
  const { version: _version, idempotencyKey: _key, ...clean } = rest;
  return clean;
}

function localeQuery(locale?: string): string {
  return locale ? `?locale=${encodeURIComponent(locale)}` : '';
}

/**
 * Typed REST API client for the Garba Festival Booking backend.
 */
export const apiClient = {
  /** Fetches the active configurable pricing, age rules, and festival days. */
  getConfig(locale?: string): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>(`/config${localeQuery(locale)}`);
  },

  /** Lists all published events for the customer homepage. */
  listPublishedEvents(locale?: string): Promise<FestivalPricingConfig[]> {
    return request<FestivalPricingConfig[]>(`/config/events${localeQuery(locale)}`);
  },

  /** Fetches a single event configuration by slug or UUID. */
  getEvent(slugOrId: string, locale?: string): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>(
      `/config/events/${encodeURIComponent(slugOrId)}${localeQuery(locale)}`,
    );
  },

  /** Updates configurable pricing, age thresholds, or festival dates. */
  updateConfig(payload: Partial<FestivalPricingConfig>): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>('/config', {
      method: 'PUT',
      body: JSON.stringify(stripServerFields(payload)),
    });
  },

  /** Requests an authoritative server-side price quote. */
  getQuote(selection: BookingSelectionInput & { eventId?: string }): Promise<PricingBreakdown> {
    return request<PricingBreakdown>('/bookings/quote', {
      method: 'POST',
      body: JSON.stringify(selection),
    });
  },

  /**
   * Submits a booking with simulated payment and returns the confirmed record.
   * When `idempotencyKey` is provided, retries/double-submits of the same
   * purchase return the originally created booking instead of duplicates.
   */
  createBooking(payload: CreateBookingPayload, idempotencyKey?: string): Promise<BookingRecord> {
    return request<BookingRecord>('/bookings', {
      method: 'POST',
      ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
      body: JSON.stringify(payload),
    });
  },

  /** Retrieves a booking by confirmation code. */
  getBookingByCode(code: string): Promise<BookingRecord> {
    return request<BookingRecord>(`/bookings/${encodeURIComponent(code)}`);
  },

  /** Direct URL for the signed .pkpass download (anchor navigation). */
  getAppleWalletUrl(code: string): string {
    return `${API_BASE}/bookings/${encodeURIComponent(code)}/wallet/apple`;
  },

  /** Downloads the Apple Wallet pass (.pkpass) as a Blob. */
  async downloadApplePass(code: string): Promise<Blob> {
    const response = await fetch(
      `${API_BASE}/bookings/${encodeURIComponent(code)}/wallet/apple`,
      { headers: { 'Content-Type': 'application/json' } },
    );
    if (!response.ok) {
      let message = `Request failed (${response.status})`;
      try {
        const data = (await response.json()) as { message?: string };
        if (data.message) message = data.message;
      } catch {
        // Keep generic message
      }
      throw new ApiError(message, response.status);
    }
    return response.blob();
  },

  /** Returns the Google Wallet "Save to Google Wallet" URL for a booking. */
  getGoogleWalletSaveUrl(code: string): Promise<{ saveUrl: string }> {
    return request<{ saveUrl: string }>(
      `/bookings/${encodeURIComponent(code)}/wallet/google`,
    );
  },

  /** Returns the direct download URL for a booking receipt (JSON by default, or PDF). */
  getReceiptUrl(code: string, format?: 'pdf' | 'json'): string {
    const base = `${API_BASE}/bookings/${encodeURIComponent(code)}/receipt`;
    return format ? `${base}?format=${format}` : base;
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


  /** Toggles door check-in status for a booking. */
  setCheckIn(bookingId: string, checkedIn: boolean): Promise<BookingRecord> {
    return request<BookingRecord>(`/volunteers/bookings/${encodeURIComponent(bookingId)}/check-in`, {
      method: 'PATCH',
      body: JSON.stringify({ checkedIn }),
    });
  },
};
