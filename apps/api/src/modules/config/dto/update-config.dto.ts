import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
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
  @IsString()
  id: string;

  @ApiProperty({ example: '2026-10-15' })
  @IsString()
  date: string;

  @ApiProperty({ example: 'Night 1 - Opening Garba' })
  @IsString()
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
  @IsString()
  openedAt?: string;

  @ApiPropertyOptional({ example: 15 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  adultPrice?: number;

  @ApiPropertyOptional({ example: 8 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  childPrice?: number;

  @ApiPropertyOptional({ example: 40 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  familyPassPrice?: number;
}

/**
 * DTO representing a configurable product associated with an event.
 */
export class EventProductDto implements EventProduct {
  @ApiProperty({ example: 'product-dandiya' })
  @IsString()
  id: string;

  @ApiProperty({ example: 'Dandiya Sticks' })
  @IsString()
  name: string;

  @ApiProperty({ example: 5 })
  @IsNumber()
  @Min(0)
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
  @IsString()
  slug?: string;

  @ApiPropertyOptional({ example: 'en' })
  @IsOptional()
  @IsString()
  defaultLocale?: SupportedLocale;

  @ApiPropertyOptional()
  @IsOptional()
  translations?: Partial<Record<SupportedLocale, LocalizedEventContent>>;

  @ApiPropertyOptional({ example: 'Sharad Navratri Garba Festival 2026' })
  @IsOptional()
  @IsString()
  festivalName?: string;

  @ApiPropertyOptional({ example: 'Nine Nights of Devotion, Garba & Dandiya Raas' })
  @IsOptional()
  @IsString()
  tagline?: string;

  @ApiPropertyOptional({ example: '9 Nights of Garba' })
  @IsOptional()
  @IsString()
  shortTagline?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: '/images/garba-hero.jpg' })
  @IsOptional()
  @IsString()
  heroImageUrl?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  galleryImageUrls?: string[];

  @ApiPropertyOptional({ example: 'Dandiya Sticks' })
  @IsOptional()
  @IsString()
  addonLabel?: string;

  @ApiPropertyOptional({ type: [EventProductDto] })
  @IsOptional()
  @IsArray()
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
  displayOrder?: number;

  @ApiPropertyOptional({ example: 'USD' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ example: 12, description: 'Minimum age (inclusive) for Adult ticket' })
  @IsOptional()
  @IsInt()
  @Min(1)
  adultMinAge?: number;

  @ApiPropertyOptional({ example: 5, description: 'Minimum age (inclusive) for Child ticket; younger is free' })
  @IsOptional()
  @IsInt()
  @Min(0)
  childMinAge?: number;

  @ApiPropertyOptional({ example: 18, description: 'Minimum age (inclusive) for payer' })
  @IsOptional()
  @IsInt()
  @Min(1)
  payerMinAge?: number;

  @ApiPropertyOptional({ example: 15 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  dayPassAdultPrice?: number;

  @ApiPropertyOptional({ example: 8 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  dayPassChildPrice?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  allDaysEnabled?: boolean;

  @ApiPropertyOptional({ example: 60 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  allDaysAdultPrice?: number;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  allDaysChildPrice?: number;

  @ApiPropertyOptional({ example: 40 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  familyPassPrice?: number;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsInt()
  @Min(1)
  familyPassAdults?: number;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsInt()
  @Min(1)
  familyPassChildren?: number;

  @ApiPropertyOptional({ example: 5 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  dandiyaStickPrice?: number;

  @ApiPropertyOptional({ type: [FestivalDayDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FestivalDayDto)
  festivalDays?: FestivalDayDto[];
}
