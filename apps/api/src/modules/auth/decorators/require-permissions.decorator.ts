import { SetMetadata } from '@nestjs/common';
import type { Permission } from '@garba/shared';

/**
 * Metadata key used by {@link PermissionsGuard} to inspect required permissions.
 */
export const REQUIRED_PERMISSIONS_KEY = 'required_permissions';

/**
 * Decorator declaring the PBAC permissions required to invoke a controller or route handler.
 *
 * @example
 * ```ts
 * @RequirePermissions('config:update')
 * ```
 */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);
