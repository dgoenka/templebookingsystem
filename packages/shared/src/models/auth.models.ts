/**
 * Granular permissions for Permission-Based Access Control (PBAC)
 * across the Staff Operations Portal and NestJS API.
 */
export type Permission =
  | 'bookings:read'
  | 'bookings:checkin'
  | 'config:read'
  | 'config:update'
  | 'staff:manage';

/**
 * Staff role identifiers.
 */
export type StaffRole = 'ADMIN' | 'SENIOR_VOLUNTEER' | 'VOLUNTEER';

/**
 * Default permission sets mapped to each staff role.
 */
export const ROLE_DEFAULT_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  ADMIN: [
    'bookings:read',
    'bookings:checkin',
    'config:read',
    'config:update',
    'staff:manage',
  ],
  SENIOR_VOLUNTEER: [
    'bookings:read',
    'bookings:checkin',
    'config:read',
    'staff:manage',
  ],
  VOLUNTEER: ['bookings:read', 'bookings:checkin', 'config:read'],
};

/**
 * Payload for adding/inviting a volunteer or senior volunteer account.
 */
export interface CreateStaffUserPayload {
  email: string;
  /** Optional username (defaults to normalized email). */
  username?: string;
  fullName: string;
  /** Optional initial password; if omitted, user sets it via the invite email link. */
  password?: string;
  role: Extract<StaffRole, 'VOLUNTEER' | 'SENIOR_VOLUNTEER'>;
}

/**
 * Public-safe staff user profile returned after authentication.
 */
export interface StaffUserProfile {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: StaffRole;
  permissions: Permission[];
}

/**
 * Request payload for initiating a forgot-password recovery email.
 */
export interface ForgotPasswordPayload {
  email: string;
}

/**
 * Request payload for completing a password reset or invite activation.
 */
export interface ResetPasswordPayload {
  token: string;
  newPassword: string;
}

/**
 * Login request payload.
 */
export interface LoginPayload {
  username: string;
  password: string;
}

/**
 * Login response payload containing bearer token and user permissions.
 */
export interface LoginResponse {
  accessToken: string;
  user: StaffUserProfile;
}

/**
 * Helper to check whether a user possesses a required permission.
 */
export function hasPermission(
  user: Pick<StaffUserProfile, 'permissions'> | null | undefined,
  permission: Permission,
): boolean {
  return Boolean(user?.permissions?.includes(permission));
}
