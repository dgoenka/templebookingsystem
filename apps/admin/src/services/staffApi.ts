import type {
  BookingRecord,
  CreateStaffUserPayload,
  FestivalPricingConfig,
  LoginPayload,
  LoginResponse,
  PaginatedVolunteerBookings,
  SortDirection,
  StaffUserProfile,
  VolunteerDashboardStats,
  VolunteerSortField,
} from '@garba/shared';

const API_BASE = import.meta.env.VITE_API_URL ?? '/api';
const TOKEN_KEY = 'garba_staff_token';

export function getStoredToken(): string | null {
  return typeof window !== 'undefined' ? window.localStorage.getItem(TOKEN_KEY) : null;
}

export function setStoredToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_KEY);
  }
}

/**
 * Authenticated fetch wrapper automatically attaching the Bearer JWT when present.
 */
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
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
      // Ignore parse failures
    }
    throw new Error(errorMessage);
  }

  return (await response.json()) as T;
}

/**
 * Typed API client for the gated Staff Operations Portal.
 */
export const staffApi = {
  login(payload: LoginPayload): Promise<LoginResponse> {
    return request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  forgotPassword(email: string): Promise<{ ok: true; message: string }> {
    return request<{ ok: true; message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  resetPassword(token: string, newPassword: string): Promise<{ ok: true; message: string }> {
    return request<{ ok: true; message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    });
  },

  getMe(): Promise<StaffUserProfile> {
    return request<StaffUserProfile>('/auth/me');
  },

  getConfig(): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>('/config');
  },

  updateConfig(payload: Partial<FestivalPricingConfig>): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>('/config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  listAllEvents(): Promise<FestivalPricingConfig[]> {
    return request<FestivalPricingConfig[]>('/config/events/all');
  },

  createEvent(payload: Partial<FestivalPricingConfig>): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>('/config/events', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateEvent(id: string, payload: Partial<FestivalPricingConfig>): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>(`/config/events/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteEvent(id: string): Promise<{ deleted: true }> {
    return request<{ deleted: true }>(`/config/events/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  duplicateEvent(id: string): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>(`/config/events/${encodeURIComponent(id)}/duplicate`, {
      method: 'POST',
    });
  },

  async uploadEventImage(file: File): Promise<{ url: string }> {
    const token = getStoredToken();
    const body = new FormData();
    body.append('file', file);
    const response = await fetch(`${API_BASE}/config/events/upload-image`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body,
    });
    if (!response.ok) {
      let errorMessage = `Upload failed (${response.status})`;
      try {
        const data = (await response.json()) as { message?: string | string[] };
        if (Array.isArray(data.message)) {
          errorMessage = data.message.join(', ');
        } else if (data.message) {
          errorMessage = data.message;
        }
      } catch {
        // Ignore parse failures
      }
      throw new Error(errorMessage);
    }
    return (await response.json()) as { url: string };
  },

  toggleDayCheckIn(
    eventId: string,
    dayId: string,
    isOpen: boolean,
  ): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>(
      `/config/events/${encodeURIComponent(eventId)}/days/${encodeURIComponent(dayId)}/check-in`,
      {
        method: 'PATCH',
        body: JSON.stringify({ isOpen }),
      },
    );
  },

  toggleProductDistribution(
    eventId: string,
    productId: string,
    isOpen: boolean,
  ): Promise<FestivalPricingConfig> {
    return request<FestivalPricingConfig>(
      `/config/events/${encodeURIComponent(eventId)}/products/${encodeURIComponent(productId)}/distribution`,
      {
        method: 'PATCH',
        body: JSON.stringify({ isOpen }),
      },
    );
  },

  listVolunteerBookings(params: {
    search?: string;
    status?: string;
    checkedIn?: string;
    dayId?: string;
    page?: number;
    limit?: number;
    sortBy?: VolunteerSortField;
    sortOrder?: SortDirection;
  }): Promise<PaginatedVolunteerBookings> {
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
    return request<PaginatedVolunteerBookings>(`/volunteers/bookings${qs ? `?${qs}` : ''}`);
  },

  getVolunteerStats(): Promise<VolunteerDashboardStats> {
    return request<VolunteerDashboardStats>('/volunteers/stats');
  },

  setCheckIn(bookingId: string, checkedIn: boolean, dayId?: string): Promise<BookingRecord> {
    return request<BookingRecord>(`/volunteers/bookings/${encodeURIComponent(bookingId)}/check-in`, {
      method: 'PATCH',
      body: JSON.stringify({ checkedIn, dayId }),
    });
  },

  setProductDistributed(
    bookingId: string,
    productId: string,
    deliveredQuantity: number,
  ): Promise<BookingRecord> {
    return request<BookingRecord>(`/volunteers/bookings/${encodeURIComponent(bookingId)}/distribute`, {
      method: 'PATCH',
      body: JSON.stringify({ productId, deliveredQuantity }),
    });
  },

  markPaid(
    bookingId: string,
    paymentMethod: 'CASH' | 'CARD_SIMULATED' | 'UPI_SIMULATED' = 'CASH',
  ): Promise<BookingRecord> {
    return request<BookingRecord>(`/volunteers/bookings/${encodeURIComponent(bookingId)}/paid`, {
      method: 'PATCH',
      body: JSON.stringify({ paymentMethod }),
    });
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

  removeStaffUser(id: string): Promise<{ removed: true }> {
    return request<{ removed: true }>(`/auth/staff/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
};
