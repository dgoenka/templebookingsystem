import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { StaffUserProfile } from '@garba/shared';
import { AuthService } from '../auth.service';

export interface AuthenticatedRequest extends Request {
  user?: StaffUserProfile;
}

/**
 * Guard verifying the `Authorization: Bearer <token>` header and populating `request.user`.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing Bearer authorization token');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedException('Empty Bearer authorization token');
    }

    request.user = await this.authService.verifyTokenAndLoadUser(token);
    return true;
  }
}
