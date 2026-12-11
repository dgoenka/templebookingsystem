import type {
  BookingRecord,
  CreateStaffUserPayload,
  DashboardOverview,
  FestivalPricingConfig,
  LoginPayload,
  LoginResponse,
  PaginatedVolunteerBookings,
  StaffUserProfile,
} from '@garba/shared';

const API_BASE = import.meta.env.VITE_API_URL ?? '/api';
export const STAFF_TOKEN_KEY = 'garba_staff_token';
const REQUEST_TIMEOUT_MS = 20_000;

/** Error carrying HTTP status (+structured field errors) for UI handling. */
export class StaffApiError extends Error {
  readonly status: number;
  readonly fieldErrors?: Array<{ field: string; message: string }>;

  constructor(
    message: string,
    status: number,
    fieldErrors?: Array<{ field: string; message: string }>,
  ) {
    super(message);
    this.name = 'StaffApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(STAFF_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(STAFF_TOKEN_KEY, token);
    else localStorage.removeItem(STAFF_TOKEN_KEY);
  } catch {
    // Ignore storage errors (private mode)
  }
}

/**
 * Removes server-managed fields (`id`, timestamps, optimistic-lock version,
 * idempotency key) that the API's whitelist pipe rightfully rejects.
 */
function stripServerFields(
  payload: Partial<FestivalPricingConfig>,
): Partial<FestivalPricingConfig> {
  const {
    id: _id,
    createdAt: _createdAt,
    updatedAt: _updatedAt,
    ...rest
  } = payload as Partial<FestivalPricingConfig> & {
    createdAt?: string;
    updatedAt?: string;
    version?: number;
    idempotencyKey?: string;
  };
  const { version: _version, idempotencyKey: _key, ...clean } = rest;
  return clean;
}

interface RequestOptions extends Omit<RequestInit, 'headers'> {
  headers?: Record<string, string>;
  skipAuthRedirect?: boolean;
}

async function requestOnce<T>(path: string, options?: RequestOptions): Promise<T> {
  const { headers, signal, skipAuthRedirect, ...rest } = options ?? {};
  const token = getStoredToken();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const isFormData = rest.body instanceof FormData;
    const response = await fetch(`${API_BASE}${path}`, {
      ...rest,
      signal: controller.signal,
      headers: {
        // FormData uploads must let the browser set the multipart boundary.
        ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(headers ?? {}),
      },
    });

    if (!response.ok) {
      let errorMessage = `Request failed (${response.status})`;
      let fieldErrors: Array<{ field: string; message: string }> | undefined;
      try {
        const data = (await response.json()) as {
          message?: string | string[];
          errors?: Array<{ field: string; message: string }>;
        };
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

      if (response.status === 401 && !skipAuthRedirect) {
        // Definitive session rejection: clear credentials and go to login
        // instead of leaving a zombie "logged in" UI with dead actions.
        setStoredToken(null);
        if (typeof window !== 'undefined' && window.location.pathname !== '/') {
          window.location.href = '/';
        }
      }
      throw new StaffApiError(errorMessage, response.status, fieldErrors);
    }

    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof StaffApiError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new StaffApiError('Request timed out. Please try again.', 0);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Retries GETs on timeout/network failure — a sleeping free-tier API
 * instance can take 30-60s to wake, longer than one request timeout.
 * Mutations are not retried (not all are idempotent).
 */
async function request<T>(path: string, options?: RequestOptions): Promise<T> {
  const method = (options?.method ?? 'GET').toUpperCase();
  const maxAttempts = method === 'GET' ? 4 : 1;
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await requestOnce<T>(path, options);
    } catch (error) {
      lastError = error;
      if (options?.signal?.aborted) throw error;
      const isTimeout = error instanceof StaffApiError && error.status === 0;
      const isNetworkFailure = error instanceof TypeError;
      if ((!isTimeout && !isNetworkFailure) || attempt === maxAttempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    }
  }
  throw lastError;
}

export const staffApi = {
  // ==========================================
  // Authentication & Staff Management
  // ==========================================
  login(payload: LoginPayload): Promise<LoginResponse> {
    return request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRedirect: true,
    });
  },

  getMe(): Promise<StaffUserProfile> {
    return request<StaffUserProfile>('/auth/me');
  },

  listStaffUsers(): Promise<StaffUserProfile[]> {
    return request<StaffUserProfile[]>('/auth/staff');
  },

  createStaffUser(payload: CreateStaffUserPayload): Promise<StaffUserProfile> {
    return request<StaffUserProfile>('/auth/staff', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  resendStaffInvite(id: string): Promise<{ resent: true }> {
    return request<{ resent: true }>(`/auth/staff/${encodeURIComponent(id)}/resend-invite`, {
      method: 'POST',
    });
  },

  removeStaffUser(id: string): Promise<{ removed: true }> {
    return request<{ removed: true }>(`/auth/staff/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  forgotPassword(email: string): Promise<{ ok: true; message: string }> {
    return request<{ ok: true; message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
      skipAuthRedirect: true,
    });
  },

  resetPassword(token: string, newPassword: string): Promise<{ ok: true; message: string }> {
    return request<{ ok: true; message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
      skipAuthRedirect: true,
    });
  },

  // ==========================================
  // Event Configuration (CMS)
  // ==========================================
  getConfig(options?: { signal?: AbortSignal }): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>('/config', { signal: options?.signal });
  },

  listAllEvents(options?: { signal?: AbortSignal }): Promise<FestivalPricingConfig[]> {
    return request<FestivalPricingConfig[]>('/config/events/all', {
      signal: options?.signal,
    });
  },

  getEvent(id: string, options?: { signal?: AbortSignal }): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>(`/config/events/by-id/${encodeURIComponent(id)}`, {
      signal: options?.signal,
    });
  },

  updateConfig(
    payload: Partial<FestivalPricingConfig>,
  ): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>('/config', {
      method: 'PUT',
      body: JSON.stringify(stripServerFields(payload)),
    });
  },

  createEvent(
    payload: Partial<FestivalPricingConfig>,
    idempotencyKey?: string,
  ): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>('/config/events', {
      method: 'POST',
      ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
      body: JSON.stringify(stripServerFields(payload)),
    });
  },

  updateEvent(
    id: string,
    payload: Partial<FestivalPricingConfig>,
  ): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>(`/config/events/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(stripServerFields(payload)),
    });
  },

  deleteEvent(id: string): Promise<{ deleted: true }> {
    return request<{ deleted: true }>(`/config/events/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  duplicateEvent(
    id: string,
    idempotencyKey?: string,
  ): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>(`/config/events/${encodeURIComponent(id)}/duplicate`, {
      method: 'POST',
      ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
    });
  },

  uploadEventImage(file: File): Promise<{ url: string }> {
    const form = new FormData();
    form.append('file', file);
    return request<{ url: string }>('/config/events/upload-image', {
      method: 'POST',
      body: form,
    });
  },

  toggleDayCheckIn(
    eventId: string,
    dayId: string,
    isOpen: boolean,
  ): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>(
      `/config/events/${encodeURIComponent(eventId)}/days/${encodeURIComponent(dayId)}/check-in`,
      { method: 'PATCH', body: JSON.stringify({ isOpen }) },
    );
  },

  toggleProductDistribution(
    eventId: string,
    productId: string,
    isOpen: boolean,
  ): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>(
      `/config/events/${encodeURIComponent(eventId)}/products/${encodeURIComponent(productId)}/distribution`,
      { method: 'PATCH', body: JSON.stringify({ isOpen }) },
    );
  },

  // ==========================================
  // Volunteer Door Operations
  // ==========================================
  listVolunteerBookings(
    params: {
      search?: string;
      status?: string;
      checkedIn?: string;
      dayId?: string;
      page?: number;
      limit?: number;
      sortBy?: string;
      sortOrder?: string;
    },
    options?: { signal?: AbortSignal },
  ): Promise<PaginatedVolunteerBookings> {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.status) query.set('status', params.status);
    if (params.checkedIn) query.set('checkedIn', params.checkedIn);
    if (params.dayId) query.set('dayId', params.dayId);
    if (params.page !== undefined) query.set('page', String(params.page));
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    if (params.sortBy) query.set('sortBy', params.sortBy);
    if (params.sortOrder) query.set('sortOrder', params.sortOrder);
    const qs = query.toString();
    return request<PaginatedVolunteerBookings>(`/volunteers/bookings${qs ? `?${qs}` : ''}`, {
      signal: options?.signal,
    });
  },


  getDashboardOverview(): Promise<DashboardOverview> {
    return request<DashboardOverview>('/volunteers/stats/overview');
  },

  setCheckIn(
    bookingId: string,
    checkedIn: boolean,
    dayId?: string,
    quantities?: { adults?: number; children?: number; infants?: number },
  ): Promise<BookingRecord> {
    return request<BookingRecord>(
      `/volunteers/bookings/${encodeURIComponent(bookingId)}/check-in`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          checkedIn,
          ...(dayId ? { dayId } : {}),
          ...(quantities ? { quantities } : {}),
        }),
      },
    );
  },

  setProductDistributed(
    bookingId: string,
    productId: string,
    deliveredQuantity: number,
  ): Promise<BookingRecord> {
    return request<BookingRecord>(
      `/volunteers/bookings/${encodeURIComponent(bookingId)}/distribute`,
      {
        method: 'PATCH',
        body: JSON.stringify({ productId, deliveredQuantity }),
      },
    );
  },

  markPaid(
    bookingId: string,
    paymentMethod: 'CASH' | 'CARD_SIMULATED' | 'UPI_SIMULATED',
  ): Promise<BookingRecord> {
    return request<BookingRecord>(`/volunteers/bookings/${encodeURIComponent(bookingId)}/paid`, {
      method: 'PATCH',
      body: JSON.stringify({ paymentMethod }),
    });
  },
};
