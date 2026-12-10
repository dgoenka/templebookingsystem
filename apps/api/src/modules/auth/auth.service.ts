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
import { isUniqueViolation } from '../../common/pg-errors.util';
import { isProduction, isWeakSecret } from '../../common/secrets.util';
import { MailService } from '../mail/mail.service';
import { StaffUserEntity } from './entities/staff-user.entity';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from './password.util';
import { signStaffToken, verifyStaffToken, type StaffTokenPayload } from './token.util';

function hashResetToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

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
    private readonly mailService: MailService,
  ) {
    const configuredSecret = this.configService.get<string>('AUTH_JWT_SECRET');
    if (!isWeakSecret(configuredSecret, 32)) {
      this.jwtSecret = configuredSecret!.trim();
    } else if (isProduction()) {
      // Fail closed: a missing/placeholder secret in production would either
      // invalidate every session on restart or allow token forgery.
      throw new Error(
        'AUTH_JWT_SECRET must be set to a strong (>=32 chars, non-placeholder) value in production',
      );
    } else {
      // Ephemeral per-process secret if env is unset; never hardcode a static secret
      this.jwtSecret = crypto.randomBytes(32).toString('hex');
      this.logger.warn(
        'AUTH_JWT_SECRET not configured or weak; using ephemeral per-process secret (dev only).',
      );
    }
  }

  /**
   * Authenticates a staff user by username and password, returning a signed JWT
   * and the user's permission set.
   */
  async login(identifier: string, password: string): Promise<LoginResponse> {
    const normalized = identifier.trim().toLowerCase();
    const user = await this.staffRepo.findOne({
      where: [{ email: normalized }, { username: normalized }],
    });

    // Always run a scrypt verification (against a dummy hash for unknown or
    // inactive accounts) so timing doesn't reveal whether the account exists.
    const passwordOk = await verifyPassword(
      password,
      user && user.isActive ? user.passwordHash : DUMMY_PASSWORD_HASH,
    );
    if (!user || !user.isActive || !passwordOk) {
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

    // Tokens issued before the latest password change are revoked.
    if (user.passwordChangedAt) {
      const changedAtSeconds = Math.floor(new Date(user.passwordChangedAt).getTime() / 1000);
      if (Number.isFinite(changedAtSeconds) && claims.iat < changedAtSeconds) {
        throw new UnauthorizedException('Session revoked; please sign in again');
      }
    }

    return user.toProfile();
  }

  /**
   * Creates or transitions a staff account (used by SeedService).
   * If a legacy non-email username exists, transitions both `username` and `email` to email format.
   */
  async ensureStaffUser(params: {
    email: string;
    legacyUsername?: string;
    fullName: string;
    password: string;
    role: StaffRole;
  }): Promise<void> {
    const normalizedEmail = params.email.trim().toLowerCase();

    const existingByEmail = await this.staffRepo.findOne({
      where: [{ email: normalizedEmail }, { username: normalizedEmail }],
    });
    if (existingByEmail) {
      if (!existingByEmail.email || existingByEmail.username !== normalizedEmail) {
        existingByEmail.email = normalizedEmail;
        existingByEmail.username = normalizedEmail;
        await this.staffRepo.save(existingByEmail);
      }
      return;
    }

    if (params.legacyUsername) {
      const legacy = await this.staffRepo.findOne({
        where: { username: params.legacyUsername.trim().toLowerCase() },
      });
      if (legacy) {
        legacy.username = normalizedEmail;
        legacy.email = normalizedEmail;
        await this.staffRepo.save(legacy);
        this.logger.log(
          `Transitioned legacy ${params.role} user "${params.legacyUsername}" -> "${normalizedEmail}"`,
        );
        return;
      }
    }

    const entity = this.staffRepo.create({
      username: normalizedEmail,
      email: normalizedEmail,
      fullName: params.fullName,
      passwordHash: await hashPassword(params.password),
      role: params.role,
      permissions: [...ROLE_DEFAULT_PERMISSIONS[params.role]],
      isActive: true,
    });

    try {
      await this.staffRepo.save(entity);
    } catch (error) {
      // Racing bootstraps (multiple replicas) can both pass the checks above;
      // the unique index decides the winner — treat a loss as already-seeded.
      if (isUniqueViolation(error)) {
        return;
      }
      throw error;
    }
    this.logger.log(`Provisioned ${params.role} staff user "${normalizedEmail}"`);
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
    // Only admins may mint senior volunteers (privilege-escalation guard).
    if (actor.role !== 'ADMIN' && params.role === 'SENIOR_VOLUNTEER') {
      throw new ForbiddenException('Only admins can create senior volunteer accounts');
    }

    const normalizedEmail = (params.email || params.username || '').trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      throw new BadRequestException('A valid email address is required');
    }

    const exists = await this.staffRepo.exist({
      where: [{ email: normalizedEmail }, { username: normalizedEmail }],
    });
    if (exists) {
      throw new ConflictException(`Account "${normalizedEmail}" already exists`);
    }

    const rawInviteToken = crypto.randomBytes(32).toString('hex');
    const inviteExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
    const initialPassword =
      params.password && params.password.trim().length > 0
        ? params.password
        : crypto.randomBytes(24).toString('hex');

    const entity = this.staffRepo.create({
      username: normalizedEmail,
      email: normalizedEmail,
      fullName: params.fullName.trim(),
      passwordHash: await hashPassword(initialPassword),
      role: params.role,
      permissions: [...ROLE_DEFAULT_PERMISSIONS[params.role]],
      isActive: true,
      resetTokenHash: hashResetToken(rawInviteToken),
      resetTokenExpiresAt: inviteExpiresAt,
    });

    let saved: StaffUserEntity;
    try {
      saved = await this.staffRepo.save(entity);
    } catch (error) {
      // Concurrent duplicate submits can both pass the existence check above;
      // the unique username/email index rejects the loser. Surface the same
      // 409 as the sequential path instead of a 500.
      if (isUniqueViolation(error)) {
        throw new ConflictException(`Account "${normalizedEmail}" already exists`);
      }
      throw error;
    }
    this.logger.log(`Staff "${actor.email}" created ${params.role} "${normalizedEmail}"`);

    const roleLabel = params.role === 'SENIOR_VOLUNTEER' ? 'Senior Volunteer' : 'Volunteer';
    // The account is already persisted; a mail failure must not fail the
    // request (an invite can be resent via resendInvite).
    try {
      await this.mailService.sendStaffInviteEmail({
        to: normalizedEmail,
        fullName: saved.fullName,
        roleLabel,
        invitedBy: actor.fullName,
        resetToken: rawInviteToken,
      });
    } catch (error) {
      this.logger.error(
        `Failed to send invite email to ${normalizedEmail}`,
        error instanceof Error ? error.stack : String(error),
      );
    }

    return saved.toProfile();
  }

  /**
   * Regenerates an invite token and re-sends the staff invite email. Used
   * when the original invite mail failed or expired.
   */
  async resendInvite(actor: StaffUserProfile, targetId: string): Promise<{ resent: true }> {
    const target = await this.staffRepo.findOne({ where: { id: targetId } });
    if (!target) {
      throw new NotFoundException('Staff member not found');
    }
    if (target.role === 'ADMIN' && actor.role !== 'ADMIN') {
      throw new ForbiddenException('Only admins can resend admin invites');
    }

    const rawInviteToken = crypto.randomBytes(32).toString('hex');
    target.resetTokenHash = hashResetToken(rawInviteToken);
    target.resetTokenExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
    await this.staffRepo.save(target);

    const roleLabel =
      target.role === 'SENIOR_VOLUNTEER'
        ? 'Senior Volunteer'
        : target.role === 'ADMIN'
          ? 'Admin'
          : 'Volunteer';
    try {
      await this.mailService.sendStaffInviteEmail({
        to: target.email || target.username,
        fullName: target.fullName,
        roleLabel,
        invitedBy: actor.fullName,
        resetToken: rawInviteToken,
      });
    } catch (error) {
      this.logger.error(
        `Failed to re-send invite email to ${target.email || target.username}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw new BadRequestException('Invite email could not be sent; please try again shortly');
    }
    return { resent: true };
  }

  async requestPasswordReset(email: string): Promise<{ ok: true; message: string }> {
    const normalized = email.trim().toLowerCase();
    const user = await this.staffRepo.findOne({
      where: [{ email: normalized }, { username: normalized }],
    });

    if (user && user.isActive) {
      const targetEmail = user.email || user.username;
      const rawToken = crypto.randomBytes(32).toString('hex');
      user.resetTokenHash = hashResetToken(rawToken);
      user.resetTokenExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await this.staffRepo.save(user);

      try {
        await this.mailService.sendPasswordResetEmail({
          to: targetEmail,
          fullName: user.fullName,
          resetToken: rawToken,
        });
      } catch (error) {
        // Keep the generic success response; a mail outage must not become
        // an account-existence oracle or a failed request.
        this.logger.error(
          `Failed to send password reset email to ${targetEmail}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }

    return {
      ok: true,
      message: 'If an account with that email exists, a password recovery email has been sent.',
    };
  }

  async resetPassword(token: string, newPassword: string): Promise<{ ok: true; message: string }> {
    const trimmedToken = token.trim();
    if (!trimmedToken) {
      throw new BadRequestException('Reset token is required.');
    }

    const tokenHash = hashResetToken(trimmedToken);
    const user = await this.staffRepo.findOne({ where: { resetTokenHash: tokenHash } });
    if (
      !user ||
      !user.isActive ||
      !user.resetTokenExpiresAt ||
      user.resetTokenExpiresAt.getTime() < Date.now()
    ) {
      throw new BadRequestException('Reset link is invalid or has expired.');
    }

    // Atomic compare-and-swap on the token hash: a stale whole-row save here
    // could clobber a newer reset token issued in the meantime.
    const passwordHash = await hashPassword(newPassword);
    const updateResult = await this.staffRepo
      .createQueryBuilder()
      .update(StaffUserEntity)
      .set({
        passwordHash,
        resetTokenHash: null,
        resetTokenExpiresAt: null,
        passwordChangedAt: new Date(),
      })
      .where('id = :id', { id: user.id })
      .andWhere('resetTokenHash = :tokenHash', { tokenHash })
      .andWhere('resetTokenExpiresAt > :now', { now: new Date() })
      .execute();
    if (!updateResult.affected) {
      throw new BadRequestException('Reset link is invalid or has expired.');
    }

    this.logger.log(`Password updated via recovery/invite token for "${user.email || user.username}"`);
    return {
      ok: true,
      message: 'Password updated successfully. You can now sign in.',
    };
  }

  async removeStaffUser(actor: StaffUserProfile, targetId: string): Promise<{ removed: true }> {
    if (actor.id === targetId) {
      throw new BadRequestException('You cannot remove your own account');
    }

    const target = await this.staffRepo.findOne({ where: { id: targetId } });
    if (!target) {
      throw new NotFoundException('Staff member not found');
    }

    if (
      (target.role === 'ADMIN' || target.role === 'SENIOR_VOLUNTEER') &&
      actor.role !== 'ADMIN'
    ) {
      throw new ForbiddenException('Only admins can remove admin or senior volunteer accounts');
    }

    await this.staffRepo.remove(target);
    this.logger.log(`Staff "${actor.username}" removed ${target.role} "${target.username}"`);
    return { removed: true };
  }
}
