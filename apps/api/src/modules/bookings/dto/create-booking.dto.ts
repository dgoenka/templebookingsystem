import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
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
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  dayId: string;

  @ApiProperty({ example: 2, minimum: 0, maximum: 99 })
  @IsInt()
  @Min(0)
  @Max(99)
  adults: number;

  @ApiProperty({ example: 2, minimum: 0, maximum: 99 })
  @IsInt()
  @Min(0)
  @Max(99)
  children: number;

  @ApiProperty({ example: 1, minimum: 0, maximum: 99 })
  @IsInt()
  @Min(0)
  @Max(99)
  infants: number;
}

/**
 * DTO for the full ticket and Dandiya stick selection.
 */
export class ProductSelectionDto {
  @ApiProperty({ example: 'product-dandiya' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  productId: string;

  @ApiProperty({ example: 2, minimum: 0, maximum: 99 })
  @IsInt()
  @Min(0)
  @Max(99)
  quantity: number;
}

export class BookingSelectionDto implements BookingSelectionInput {
  @ApiPropertyOptional({
    description: 'Optional target event/config ID for quotes (defaults to active event)',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(128)
  eventId?: string;

  @ApiProperty({ example: 1, minimum: 0, maximum: 99 })
  @IsInt()
  @Min(0)
  @Max(99)
  allDaysAdults: number;

  @ApiProperty({ example: 0, minimum: 0, maximum: 99 })
  @IsInt()
  @Min(0)
  @Max(99)
  allDaysChildren: number;

  @ApiProperty({ example: 0, minimum: 0, maximum: 99 })
  @IsInt()
  @Min(0)
  @Max(99)
  allDaysInfants: number;

  @ApiProperty({ type: [DayAttendeeSelectionDto] })
  @IsArray()
  @ArrayMaxSize(366)
  @ValidateNested({ each: true })
  @Type(() => DayAttendeeSelectionDto)
  daySelections: DayAttendeeSelectionDto[];

  @ApiProperty({ example: 2, minimum: 0, maximum: 99 })
  @IsInt()
  @Min(0)
  @Max(99)
  dandiyaPairs: number;

  @ApiPropertyOptional({ type: [ProductSelectionDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ProductSelectionDto)
  productSelections?: ProductSelectionDto[];
}

/**
 * DTO for payer contact & age verification details.
 */
export class PayerDetailsDto implements PayerDetails {
  @ApiProperty({ example: 'Aarav Patel' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName: string;

  @ApiProperty({ example: 'aarav.patel@example.com' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ example: '+1 555-234-5678' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(7)
  @MaxLength(30)
  @Matches(/^[+0-9][0-9\s\-().]*$/, {
    message: 'phone must contain only digits and phone punctuation',
  })
  phone: string;

  @ApiProperty({ example: 34, description: 'Payer age; must meet configured payerMinAge' })
  @IsInt()
  @Min(1)
  @Max(120)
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
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(128)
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
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
