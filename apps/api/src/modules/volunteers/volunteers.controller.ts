import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString } from 'class-validator';
import type { BookingRecord, VolunteerDashboardStats } from '@garba/shared';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { JwtAuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { VolunteersService } from './volunteers.service';

/**
 * DTO for updating a booking's door check-in status.
 */
export class CheckInDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  checkedIn: boolean;

  @ApiProperty({ required: false, example: 'day-1' })
  @IsOptional()
  @IsString()
  dayId?: string;
}

/**
 * Controller for temple door volunteers and admins to view paid attendees and manage check-ins.
 * Protected by PBAC permissions (`bookings:read` and `bookings:checkin`).
 */
@ApiTags('Volunteers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('volunteers')
export class VolunteersController {
  constructor(private readonly volunteersService: VolunteersService) {}

  /**
   * Lists all bookings with optional search and filter criteria.
   */
  @Get('bookings')
  @RequirePermissions('bookings:read')
  @ApiOperation({
    summary: 'List bookings for door volunteers (requires bookings:read)',
    description: 'Returns searchable, filterable list of bookings with itemized pass breakdowns.',
  })
  @ApiQuery({ name: 'search', required: false, description: 'Search by code, name, email, or phone' })
  @ApiQuery({ name: 'status', required: false, enum: ['ALL', 'PAID', 'PENDING_COUNTER', 'CANCELLED'] })
  @ApiQuery({ name: 'checkedIn', required: false, enum: ['true', 'false'] })
  @ApiQuery({ name: 'dayId', required: false, description: 'Filter by festival day ID or ALL' })
  @ApiResponse({ status: 200, description: 'Filtered booking list returned.' })
  async listBookings(
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('checkedIn') checkedIn?: string,
    @Query('dayId') dayId?: string,
  ): Promise<BookingRecord[]> {
    return this.volunteersService.listBookings({ search, status, checkedIn, dayId });
  }

  /**
   * Returns summary statistics for the volunteer door dashboard.
   */
  @Get('stats')
  @RequirePermissions('bookings:read')
  @ApiOperation({ summary: 'Get volunteer dashboard summary metrics (requires bookings:read)' })
  @ApiResponse({ status: 200, description: 'Aggregate door and revenue stats.' })
  async getStats(): Promise<VolunteerDashboardStats> {
    return this.volunteersService.getDashboardStats();
  }

  /**
   * Marks a booking as paid at the temple gate.
   */
  @Patch('bookings/:id/paid')
  @RequirePermissions('bookings:checkin')
  @ApiOperation({ summary: 'Mark a pending booking as PAID (requires bookings:checkin)' })
  @ApiResponse({ status: 200, description: 'Updated booking payment state.' })
  async markPaid(@Param('id') id: string): Promise<BookingRecord> {
    return this.volunteersService.markPaid(id);
  }

  /**
   * Marks a booking as checked in or reverts check-in at the temple door.
   */
  @Patch('bookings/:id/check-in')
  @RequirePermissions('bookings:checkin')
  @ApiOperation({ summary: 'Toggle door check-in for a booking (requires bookings:checkin)' })
  @ApiResponse({ status: 200, description: 'Updated booking check-in state.' })
  async updateCheckIn(
    @Param('id') id: string,
    @Body() dto: CheckInDto,
  ): Promise<BookingRecord> {
    return this.volunteersService.setCheckInStatus(id, dto.checkedIn, dto.dayId);
  }
}
