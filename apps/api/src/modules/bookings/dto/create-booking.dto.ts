import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import type {
  BookingSelectionInput,
  CreateBookingPayload,
  DayAttendeeSelection,
  PayerDetails,
  PaymentMethod,
  SupportedLocale,
} from '@garba/shared';

/**
 * DTO for per-day attendee counts.
 */
export class DayAttendeeSelectionDto implements DayAttendeeSelection {
  @ApiProperty({ example: 'day-1' })
  @IsString()
  dayId: string;

  @ApiProperty({ example: 2, minimum: 0 })
  @IsInt()
  @Min(0)
  adults: number;

  @ApiProperty({ example: 2, minimum: 0 })
  @IsInt()
  @Min(0)
  children: number;

  @ApiProperty({ example: 1, minimum: 0 })
  @IsInt()
  @Min(0)
  infants: number;
}

/**
 * DTO for the full ticket and Dandiya stick selection.
 */
export class ProductSelectionDto {
  @ApiProperty({ example: 'product-dandiya' })
  @IsString()
  productId: string;

  @ApiProperty({ example: 2, minimum: 0 })
  @IsInt()
  @Min(0)
  quantity: number;
}

export class BookingSelectionDto implements BookingSelectionInput {
  @ApiProperty({ example: 1, minimum: 0 })
  @IsInt()
  @Min(0)
  allDaysAdults: number;

  @ApiProperty({ example: 0, minimum: 0 })
  @IsInt()
  @Min(0)
  allDaysChildren: number;

  @ApiProperty({ example: 0, minimum: 0 })
  @IsInt()
  @Min(0)
  allDaysInfants: number;

  @ApiProperty({ type: [DayAttendeeSelectionDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DayAttendeeSelectionDto)
  daySelections: DayAttendeeSelectionDto[];

  @ApiProperty({ example: 2, minimum: 0 })
  @IsInt()
  @Min(0)
  dandiyaPairs: number;

  @ApiPropertyOptional({ type: [ProductSelectionDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductSelectionDto)
  productSelections?: ProductSelectionDto[];
}

/**
 * DTO for payer contact & age verification details.
 */
export class PayerDetailsDto implements PayerDetails {
  @ApiProperty({ example: 'Aarav Patel' })
  @IsString()
  @MinLength(2)
  fullName: string;

  @ApiProperty({ example: 'aarav.patel@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: '+1 555-234-5678' })
  @IsString()
  @MinLength(7)
  phone: string;

  @ApiProperty({ example: 34, description: 'Payer age; must meet configured payerMinAge' })
  @IsInt()
  @Min(1)
  age: number;

  @ApiPropertyOptional({ example: 'gu', enum: ['en', 'hi', 'bn', 'gu', 'ta', 'te', 'kn', 'ml'] })
  @IsOptional()
  @IsIn(['en', 'hi', 'bn', 'gu', 'ta', 'te', 'kn', 'ml'])
  preferredLocale?: SupportedLocale;
}

/**
 * DTO for creating and paying for a booking.
 */
export class CreateBookingDto implements CreateBookingPayload {
  @ApiPropertyOptional({ description: 'Optional event/config ID' })
  @IsOptional()
  @IsString()
  eventId?: string;

  @ApiProperty({ type: PayerDetailsDto })
  @ValidateNested()
  @Type(() => PayerDetailsDto)
  payer: PayerDetailsDto;

  @ApiProperty({ type: BookingSelectionDto })
  @ValidateNested()
  @Type(() => BookingSelectionDto)
  selection: BookingSelectionDto;

  @ApiProperty({
    example: 'CARD_SIMULATED',
    enum: ['CARD_SIMULATED', 'UPI_SIMULATED', 'COUNTER_RESERVED'],
  })
  @IsIn(['CARD_SIMULATED', 'UPI_SIMULATED', 'COUNTER_RESERVED'])
  paymentMethod: PaymentMethod;

  @ApiPropertyOptional({ example: 'Need ground-floor seating for grandmother' })
  @IsOptional()
  @IsString()
  notes?: string;
}
