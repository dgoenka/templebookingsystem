import { Body, Controller, Get, Param, Patch, Query, Req, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Min } from 'class-validator';
import type {
  BookingRecord,
  PaginatedVolunteerBookings,
  SortDirection,
  VolunteerDashboardStats,
  VolunteerSortField,
} from '@garba/shared';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { type AuthenticatedRequest, JwtAuthGuard } from '../auth/guards/auth.guard';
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
 * DTO for recording payment for a pending booking at the temple gate.
 */
export class MarkPaidDto {
  @ApiPropertyOptional({
    example: 'CASH',
    enum: ['CASH', 'CARD_SIMULATED', 'UPI_SIMULATED'],
  })
  @IsOptional()
  @IsIn(['CASH', 'CARD_SIMULATED', 'UPI_SIMULATED'])
  paymentMethod?: 'CASH' | 'CARD_SIMULATED' | 'UPI_SIMULATED';
}

export class DistributeProductDto {
  @ApiProperty({ example: 'product-dandiya' })
  @IsString()
  productId: string;

  @ApiPropertyOptional({ example: 2, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  deliveredQuantity?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  distributed?: boolean;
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
  @ApiQuery({ name: 'page', required: false, description: '1-based page number (default 1)' })
  @ApiQuery({ name: 'limit', required: false, description: 'Items per page (default 10)' })
  @ApiQuery({
    name: 'sortBy',
    required: false,
    enum: ['createdAt', 'confirmationCode', 'payerName', 'totalAmount', 'status'],
  })
  @ApiQuery({ name: 'sortOrder', required: false, enum: ['asc', 'desc'] })
  @ApiResponse({ status: 200, description: 'Filtered, sorted, paginated booking list returned.' })
  async listBookings(
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('checkedIn') checkedIn?: string,
    @Query('dayId') dayId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('sortBy') sortBy?: VolunteerSortField,
    @Query('sortOrder') sortOrder?: SortDirection,
  ): Promise<PaginatedVolunteerBookings> {
    return this.volunteersService.listBookings({
      search,
      status,
      checkedIn,
      dayId,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      sortBy,
      sortOrder,
    });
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
   * Marks a booking as paid at the temple gate with the selected payment mode.
   */
  @Patch('bookings/:id/paid')
  @RequirePermissions('bookings:checkin')
  @ApiOperation({ summary: 'Record payment for a pending booking (requires bookings:checkin)' })
  @ApiResponse({ status: 200, description: 'Updated booking payment state.' })
  async markPaid(
    @Param('id') id: string,
    @Body() dto: MarkPaidDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<BookingRecord> {
    return this.volunteersService.markPaid(id, dto?.paymentMethod ?? 'CASH', req.user);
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

  /**
   * Marks an ordered event product as distributed or reverts distribution at the gate.
   */
  @Patch('bookings/:id/distribute')
  @RequirePermissions('bookings:checkin')
  @ApiOperation({ summary: 'Toggle gate product distribution for a booking (requires bookings:checkin)' })
  @ApiResponse({ status: 200, description: 'Updated booking product distribution state.' })
  async updateDistribution(
    @Param('id') id: string,
    @Body() dto: DistributeProductDto,
  ): Promise<BookingRecord> {
    return this.volunteersService.setProductDistributed(
      id,
      dto.productId,
      dto.deliveredQuantity,
      dto.distributed,
    );
  }
}
