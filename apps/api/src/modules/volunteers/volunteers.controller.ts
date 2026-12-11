import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  ValidateNested,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type {
  BookingRecord,
  DashboardOverview,
  PaginatedVolunteerBookings,
  SortDirection,
  VolunteerSortField,
} from '@garba/shared';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { type AuthenticatedRequest, JwtAuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { VolunteersService } from './volunteers.service';

/**
 * Partial per-category check-in counts for one festival day. Each supplied
 * category is set absolutely (omitted categories keep their current counts)
 * and capped server-side at the booked entitlement for that day.
 */
export class CheckInQuantitiesDto {
  @ApiPropertyOptional({ example: 2, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  adults?: number;

  @ApiPropertyOptional({ example: 1, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  children?: number;

  @ApiPropertyOptional({ example: 0, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  infants?: number;
}

/**
 * DTO for updating a booking's door check-in status.
 */
export class CheckInDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  checkedIn: boolean;

  @ApiProperty({ required: false, example: 'day-1' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(64)
  dayId?: string;

  @ApiPropertyOptional({
    description:
      'Partial per-category counts for the day; when supplied, checkedIn is derived from the resulting totals.',
    type: CheckInQuantitiesDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => CheckInQuantitiesDto)
  quantities?: CheckInQuantitiesDto;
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
  @ApiProperty({ example: 'product-primary' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(64)
  productId: string;

  @ApiPropertyOptional({ example: 2, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  deliveredQuantity?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  distributed?: boolean;
}

/**
 * Validated query parameters for the volunteer booking list. Invalid values
 * are rejected with 400 instead of being silently coerced.
 */
export class VolunteerBookingsQueryDto {
  @ApiPropertyOptional({ name: 'search', required: false, description: 'Search by code, name, email, or phone' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ name: 'status', required: false, enum: ['ALL', 'PAID', 'PENDING_COUNTER', 'CANCELLED'] })
  @IsOptional()
  @IsIn(['ALL', 'PAID', 'PENDING_COUNTER', 'CANCELLED'])
  status?: string;

  @ApiPropertyOptional({ name: 'checkedIn', required: false, enum: ['ALL', 'true', 'false'] })
  @IsOptional()
  @IsIn(['ALL', 'true', 'false'])
  checkedIn?: string;

  @ApiPropertyOptional({ name: 'dayId', required: false, description: 'Filter by festival day ID or ALL' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  dayId?: string;

  @ApiPropertyOptional({ name: 'page', required: false, description: '1-based page number (default 1)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ name: 'limit', required: false, description: 'Items per page (default 10, max 100)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({
    name: 'sortBy',
    required: false,
    enum: ['createdAt', 'confirmationCode', 'payerName', 'totalAmount', 'status'],
  })
  @IsOptional()
  @IsIn(['createdAt', 'confirmationCode', 'payerName', 'totalAmount', 'status'])
  sortBy?: VolunteerSortField;

  @ApiPropertyOptional({ name: 'sortOrder', required: false, enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: SortDirection;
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
    @Query() query: VolunteerBookingsQueryDto,
  ): Promise<PaginatedVolunteerBookings> {
    return this.volunteersService.listBookings(query);
  }

  /**
   * Multi-event operations overview for the staff dashboard: per-event
   * aggregates, per-product sales/delivery, and a 14-day booking series.
   */
  @Get('stats/overview')
  @RequirePermissions('bookings:read')
  @ApiOperation({ summary: 'Get multi-event dashboard overview (requires bookings:read)' })
  @ApiResponse({ status: 200, description: 'Per-event and total operations overview.' })
  async getOverview(): Promise<DashboardOverview> {
    return this.volunteersService.getDashboardOverview();
  }

  /**
   * Marks a booking as paid at the temple gate with the selected payment mode.
   */
  @Patch('bookings/:id/paid')
  @RequirePermissions('bookings:checkin')
  @ApiOperation({ summary: 'Record payment for a pending booking (requires bookings:checkin)' })
  @ApiResponse({ status: 200, description: 'Updated booking payment state.' })
  async markPaid(
    @Param('id', ParseUUIDPipe) id: string,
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
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CheckInDto,
  ): Promise<BookingRecord> {
    return this.volunteersService.setCheckInStatus(id, dto.checkedIn, dto.dayId, dto.quantities);
  }

  /**
   * Marks an ordered event product as distributed or reverts distribution at the gate.
   */
  @Patch('bookings/:id/distribute')
  @RequirePermissions('bookings:checkin')
  @ApiOperation({ summary: 'Toggle gate product distribution for a booking (requires bookings:checkin)' })
  @ApiResponse({ status: 200, description: 'Updated booking product distribution state.' })
  async updateDistribution(
    @Param('id', ParseUUIDPipe) id: string,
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
