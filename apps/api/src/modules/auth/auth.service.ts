import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as crypto from 'node:crypto';
import { Repository } from 'typeorm';
import {
  ROLE_DEFAULT_PERMISSIONS,
  type CreateStaffUserPayload,
  type LoginResponse,
  type StaffRole,
  type StaffUserProfile,
} from '@garba/shared';
import { StaffUserEntity } from './entities/staff-user.entity';
import { hashPassword, verifyPassword } from './password.util';
import { signStaffToken, verifyStaffToken, type StaffTokenPayload } from './token.util';

/**
 * Service handling staff authentication, token verification, and permission lookup.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly jwtSecret: string;

  constructor(
    @InjectRepository(StaffUserEntity)
    private readonly staffRepo: Repository<StaffUserEntity>,
    private readonly configService: ConfigService,
  ) {
    const configuredSecret = this.configService.get<string>('AUTH_JWT_SECRET');
    if (configuredSecret && configuredSecret.length >= 16) {
      this.jwtSecret = configuredSecret;
    } else {
      // Ephemeral per-process secret if env is unset; never hardcode a static secret
      this.jwtSecret = crypto.randomBytes(32).toString('hex');
      this.logger.warn(
        'AUTH_JWT_SECRET not configured; using ephemeral per-process secret.',
      );
    }
  }

  /**
   * Authenticates a staff user by username and password, returning a signed JWT
   * and the user's permission set.
   */
  async login(username: string, password: string): Promise<LoginResponse> {
    const normalized = username.trim().toLowerCase();
    const user = await this.staffRepo.findOne({ where: { username: normalized } });

    if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
      throw new UnauthorizedException('Invalid username or password');
    }

    const accessToken = signStaffToken(
      {
        sub: user.id,
        username: user.username,
        role: user.role,
        permissions: user.permissions,
      },
      this.jwtSecret,
    );

    return {
      accessToken,
      user: user.toProfile(),
    };
  }

  /**
   * Verifies a bearer token and returns the active staff user's current profile
   * and permissions from PostgreSQL (ensuring revoked/updated permissions apply immediately).
   */
  async verifyTokenAndLoadUser(token: string): Promise<StaffUserProfile> {
    const claims: StaffTokenPayload | null = verifyStaffToken(token, this.jwtSecret);
    if (!claims) {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    const user = await this.staffRepo.findOne({ where: { id: claims.sub } });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Staff account is inactive or missing');
    }

    return user.toProfile();
  }

  /**
   * Creates a staff account if it does not already exist (used by SeedService).
   */
  async ensureStaffUser(params: {
    username: string;
    fullName: string;
    password: string;
    role: StaffRole;
  }): Promise<void> {
    const normalized = params.username.trim().toLowerCase();
    const exists = await this.staffRepo.exist({ where: { username: normalized } });
    if (exists) {
      return;
    }

    const entity = this.staffRepo.create({
      username: normalized,
      fullName: params.fullName,
      passwordHash: hashPassword(params.password),
      role: params.role,
      permissions: [...ROLE_DEFAULT_PERMISSIONS[params.role]],
      isActive: true,
    });

    await this.staffRepo.save(entity);
    this.logger.log(`Provisioned ${params.role} staff user "${normalized}"`);
  }

  async listStaffUsers(): Promise<StaffUserProfile[]> {
    const users = await this.staffRepo.find({
      where: { isActive: true },
      order: { createdAt: 'ASC' },
    });
    return users.map((u) => u.toProfile());
  }

  async createStaffUser(
    actor: StaffUserProfile,
    params: CreateStaffUserPayload,
  ): Promise<StaffUserProfile> {
    if (params.role !== 'VOLUNTEER' && params.role !== 'SENIOR_VOLUNTEER') {
      throw new BadRequestException('Role must be VOLUNTEER or SENIOR_VOLUNTEER');
    }

    const normalized = params.username.trim().toLowerCase();
    const exists = await this.staffRepo.exist({ where: { username: normalized } });
    if (exists) {
      throw new ConflictException(`Username "${normalized}" already exists`);
    }

    const entity = this.staffRepo.create({
      username: normalized,
      fullName: params.fullName.trim(),
      passwordHash: hashPassword(params.password),
      role: params.role,
      permissions: [...ROLE_DEFAULT_PERMISSIONS[params.role]],
      isActive: true,
    });

    const saved = await this.staffRepo.save(entity);
    this.logger.log(`Staff "${actor.username}" created ${params.role} "${normalized}"`);
    return saved.toProfile();
  }

  async removeStaffUser(actor: StaffUserProfile, targetId: string): Promise<{ removed: true }> {
    if (actor.id === targetId) {
      throw new BadRequestException('You cannot remove your own account');
    }

    const target = await this.staffRepo.findOne({ where: { id: targetId } });
    if (!target) {
      throw new NotFoundException('Staff member not found');
    }

    if (target.role === 'ADMIN' && actor.role !== 'ADMIN') {
      throw new ForbiddenException('Only admins can remove admin accounts');
    }

    await this.staffRepo.remove(target);
    this.logger.log(`Staff "${actor.username}" removed ${target.role} "${target.username}"`);
    return { removed: true };
  }
}
