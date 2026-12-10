import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permission } from '@garba/shared';
import { REQUIRED_PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';
import type { AuthenticatedRequest } from './auth.guard';

/**
 * Guard enforcing Permission-Based Access Control (PBAC) declared via
 * {@link RequirePermissions}. Must run after {@link JwtAuthGuard}.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission[] | undefined>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    // Fail closed: a handler behind this guard must declare its permissions.
    // (Routes that only need authentication use JwtAuthGuard alone, e.g. /me.)
    if (!required || required.length === 0) {
      throw new ForbiddenException('Endpoint has no declared permissions');
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Missing authenticated staff context');
    }

    const missing = required.filter((perm) => !(user.permissions ?? []).includes(perm));
    if (missing.length > 0) {
      throw new ForbiddenException(
        `Insufficient permissions. Required: ${missing.join(', ')}`,
      );
    }

    return true;
  }
}
