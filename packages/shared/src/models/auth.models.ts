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
 * Payload for adding a volunteer or senior volunteer account.
 */
export interface CreateStaffUserPayload {
  username: string;
  fullName: string;
  password: string;
  role: Extract<StaffRole, 'VOLUNTEER' | 'SENIOR_VOLUNTEER'>;
}

/**
 * Public-safe staff user profile returned after authentication.
 */
export interface StaffUserProfile {
  id: string;
  username: string;
  fullName: string;
  role: StaffRole;
  permissions: Permission[];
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
