import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import type {
  EventProduct,
  FestivalDay,
  LocalizedEventContent,
  SupportedLocale,
} from '@garba/shared';

/**
 * DTO representing a single configurable festival night.
 */
export class FestivalDayDto implements FestivalDay {
  @ApiProperty({ example: 'day-1' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  id: string;

  @ApiProperty({ example: '2026-10-15' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date: string;

  @ApiProperty({ example: 'Night 1 - Opening Garba' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  label: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  isActive: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isOpenForCheckIn?: boolean;

  @ApiPropertyOptional({ example: '2026-10-15T18:00:00.000Z' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(64)
  openedAt?: string;

  @ApiPropertyOptional({ example: 15 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000000)
  adultPrice?: number;

  @ApiPropertyOptional({ example: 8 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000000)
  childPrice?: number;

  @ApiPropertyOptional({ example: 40 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000000)
  familyPassPrice?: number;
}

/**
 * DTO representing a configurable product associated with an event.
 */
export class EventProductDto implements EventProduct {
  @ApiProperty({ example: 'product-dandiya' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  id: string;

  @ApiProperty({ example: 'Dandiya Sticks' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 5 })
  @IsNumber()
  @Min(0)
  @Max(1000000)
  price: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isOpenForDistribution?: boolean;
}

/**
 * DTO for updating festival pricing, age thresholds, and dates.
 */
export class UpdateFestivalConfigDto {
  @ApiPropertyOptional({ example: 'sharad-navratri-garba-2026' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  slug?: string;

  @ApiPropertyOptional({ example: 'en' })
  @IsOptional()
  @IsIn(['en', 'hi', 'bn', 'gu', 'ta', 'te', 'kn', 'ml'])
  defaultLocale?: SupportedLocale;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  translations?: Partial<Record<SupportedLocale, LocalizedEventContent>>;

  @ApiPropertyOptional({ example: 'Sharad Navratri Garba Festival 2026' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  festivalName?: string;

  @ApiPropertyOptional({ example: 'Nine Nights of Devotion, Garba & Dandiya Raas' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(240)
  tagline?: string;

  @ApiPropertyOptional({ example: '9 Nights of Garba' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(80)
  shortTagline?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ example: '/images/garba-hero.jpg' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  heroImageUrl?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  galleryImageUrls?: string[];

  @ApiPropertyOptional({ example: 'Dandiya Sticks' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(120)
  addonLabel?: string;

  @ApiPropertyOptional({ type: [EventProductDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => EventProductDto)
  products?: EventProductDto[];

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000000)
  displayOrder?: number;

  @ApiPropertyOptional({ example: 'USD' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(8)
  currency?: string;

  @ApiPropertyOptional({ example: 12, description: 'Minimum age (inclusive) for Adult ticket' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  adultMinAge?: number;

  @ApiPropertyOptional({ example: 5, description: 'Minimum age (inclusive) for Child ticket; younger is free' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(120)
  childMinAge?: number;

  @ApiPropertyOptional({ example: 18, description: 'Minimum age (inclusive) for payer' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  payerMinAge?: number;

  @ApiPropertyOptional({ example: 15 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000000)
  dayPassAdultPrice?: number;

  @ApiPropertyOptional({ example: 8 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000000)
  dayPassChildPrice?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  allDaysEnabled?: boolean;

  @ApiPropertyOptional({ example: 60 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000000)
  allDaysAdultPrice?: number;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000000)
  allDaysChildPrice?: number;

  @ApiPropertyOptional({ example: 40 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000000)
  familyPassPrice?: number;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99)
  familyPassAdults?: number;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99)
  familyPassChildren?: number;

  @ApiPropertyOptional({ example: 5 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000000)
  dandiyaStickPrice?: number;

  @ApiPropertyOptional({ type: [FestivalDayDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(366)
  @ValidateNested({ each: true })
  @Type(() => FestivalDayDto)
  festivalDays?: FestivalDayDto[];
}
