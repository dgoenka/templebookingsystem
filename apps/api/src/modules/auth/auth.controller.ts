import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { RateLimit } from '../../common/rate-limit.decorator';
import type {
  CreateStaffUserPayload,
  ForgotPasswordPayload,
  LoginResponse,
  ResetPasswordPayload,
  StaffUserProfile,
} from '@garba/shared';
import { AuthService } from './auth.service';
import { RequirePermissions } from './decorators/require-permissions.decorator';
import { JwtAuthGuard, type AuthenticatedRequest } from './guards/auth.guard';
import { PermissionsGuard } from './guards/permissions.guard';

/**
 * DTO for creating/inviting a volunteer or senior volunteer account.
 */
export class CreateStaffUserDto implements CreateStaffUserPayload {
  @ApiProperty({ example: 'seva@templeevents.local' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(160)
  email: string;

  @ApiProperty({ required: false, example: 'seva@templeevents.local' })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @MaxLength(160)
  username?: string;

  @ApiProperty({ example: 'Seva Volunteer' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName: string;

  @ApiProperty({ required: false, example: '********' })
  @IsOptional()
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password?: string;

  @ApiProperty({ enum: ['VOLUNTEER', 'SENIOR_VOLUNTEER'] })
  @IsIn(['VOLUNTEER', 'SENIOR_VOLUNTEER'])
  role: 'VOLUNTEER' | 'SENIOR_VOLUNTEER';
}

/**
 * DTO for staff login credentials (accepts email or legacy username).
 */
export class LoginDto {
  @ApiProperty({ example: 'admin@templeevents.local' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  username: string;

  // Login attempts are not length-gated beyond a sanity floor so accounts
  // created under older policies can still sign in; strength is enforced at
  // creation/reset time. Passwords are never trimmed.
  @ApiProperty({ example: '********' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password: string;
}

/**
 * DTO for requesting a forgot-password recovery email.
 */
export class ForgotPasswordDto implements ForgotPasswordPayload {
  @ApiProperty({ example: 'admin@templeevents.local' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(160)
  email: string;
}

/**
 * DTO for setting a new password via an invite or recovery token.
 */
export class ResetPasswordDto implements ResetPasswordPayload {
  @ApiProperty()
  @IsString()
  @MinLength(10)
  token: string;

  @ApiProperty({ example: 'newStrongPassword' })
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  newPassword: string;
}

/**
 * Controller providing staff authentication and permission introspection.
 */
@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * Authenticates a staff member (Admin or Volunteer) and returns a signed JWT.
   */
  @Post('login')
  @RateLimit({ limit: 10, windowMs: 60_000, accountKey: true })
  @ApiOperation({ summary: 'Staff login (Admin / Volunteer)' })
  @ApiResponse({ status: 201, description: 'Returns JWT accessToken and staff permissions.' })
  @ApiResponse({ status: 401, description: 'Invalid credentials.' })
  async login(@Body() dto: LoginDto): Promise<LoginResponse> {
    return this.authService.login(dto.username, dto.password);
  }

  /**
   * Sends a password recovery email if an active staff account matches.
   */
  @Post('forgot-password')
  @RateLimit({ limit: 5, windowMs: 60_000, accountKey: true })
  @ApiOperation({ summary: 'Send password recovery email' })
  async forgotPassword(@Body() dto: ForgotPasswordDto): Promise<{ ok: true; message: string }> {
    return this.authService.requestPasswordReset(dto.email);
  }

  /**
   * Completes password reset or invite account activation using a token.
   */
  @Post('reset-password')
  @RateLimit({ limit: 10, windowMs: 60_000 })
  @ApiOperation({ summary: 'Reset password using invite or recovery token' })
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<{ ok: true; message: string }> {
    return this.authService.resetPassword(dto.token, dto.newPassword);
  }

  /**
   * Returns the authenticated staff user's profile and active permissions.
   */
  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current authenticated staff profile & permissions' })
  @ApiResponse({ status: 200, description: 'Current staff profile returned.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  getMe(@Req() req: AuthenticatedRequest): StaffUserProfile {
    return req.user!;
  }

  /**
   * Lists active staff accounts (requires staff:manage — Admin or Senior Volunteer).
   */
  @Get('staff')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('staff:manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List volunteers and staff accounts (requires staff:manage)' })
  async listStaff(): Promise<StaffUserProfile[]> {
    return this.authService.listStaffUsers();
  }

  /**
   * Creates a new Volunteer or Senior Volunteer account (requires staff:manage).
   */
  @Post('staff')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('staff:manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Add a Volunteer or Senior Volunteer (requires staff:manage)' })
  async createStaff(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateStaffUserDto,
  ): Promise<StaffUserProfile> {
    return this.authService.createStaffUser(req.user!, dto);
  }

  /**
   * Removes a Volunteer or Senior Volunteer account (requires staff:manage).
   */
  @Delete('staff/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('staff:manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Remove a Volunteer or Senior Volunteer (requires staff:manage)' })
  async removeStaff(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ removed: true }> {
    return this.authService.removeStaffUser(req.user!, id);
  }

  /**
   * Re-sends the invite email with a fresh token (requires staff:manage).
   */
  @Post('staff/:id/resend-invite')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('staff:manage')
  @RateLimit({ limit: 10, windowMs: 60_000 })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Resend a staff invite email (requires staff:manage)' })
  @ApiResponse({ status: 201, description: 'Invite email re-sent.' })
  async resendInvite(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ resent: true }> {
    return this.authService.resendInvite(req.user!, id);
  }
}
