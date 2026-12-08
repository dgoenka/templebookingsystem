import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IsIn, IsString, MinLength } from 'class-validator';
import type { CreateStaffUserPayload, LoginResponse, StaffUserProfile } from '@garba/shared';
import { AuthService } from './auth.service';
import { RequirePermissions } from './decorators/require-permissions.decorator';
import { JwtAuthGuard, type AuthenticatedRequest } from './guards/auth.guard';
import { PermissionsGuard } from './guards/permissions.guard';

/**
 * DTO for creating a volunteer or senior volunteer account.
 */
export class CreateStaffUserDto implements CreateStaffUserPayload {
  @ApiProperty({ example: 'seva1' })
  @IsString()
  @MinLength(2)
  username: string;

  @ApiProperty({ example: 'Seva Volunteer' })
  @IsString()
  @MinLength(2)
  fullName: string;

  @ApiProperty({ example: '********' })
  @IsString()
  @MinLength(4)
  password: string;

  @ApiProperty({ enum: ['VOLUNTEER', 'SENIOR_VOLUNTEER'] })
  @IsIn(['VOLUNTEER', 'SENIOR_VOLUNTEER'])
  role: 'VOLUNTEER' | 'SENIOR_VOLUNTEER';
}

/**
 * DTO for staff login credentials.
 */
export class LoginDto {
  @ApiProperty({ example: 'admin' })
  @IsString()
  @MinLength(2)
  username: string;

  @ApiProperty({ example: '********' })
  @IsString()
  @MinLength(4)
  password: string;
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
  @ApiOperation({ summary: 'Staff login (Admin / Volunteer)' })
  @ApiResponse({ status: 201, description: 'Returns JWT accessToken and staff permissions.' })
  @ApiResponse({ status: 401, description: 'Invalid credentials.' })
  async login(@Body() dto: LoginDto): Promise<LoginResponse> {
    return this.authService.login(dto.username, dto.password);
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
    @Param('id') id: string,
  ): Promise<{ removed: true }> {
    return this.authService.removeStaffUser(req.user!, id);
  }
}
