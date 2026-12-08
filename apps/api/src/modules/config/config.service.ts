import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { FestivalDay, FestivalPricingConfig } from '@garba/shared';
import { FestivalConfigEntity } from './entities/festival-config.entity';
import type { UpdateFestivalConfigDto } from './dto/update-config.dto';

/**
 * Default 9-night Navratri Garba schedule used when initializing a fresh database.
 */
export const DEFAULT_FESTIVAL_DAYS: FestivalDay[] = [
  { id: 'day-1', date: '2026-10-12', label: 'Night 1 - Pratipada Opening', isActive: true },
  { id: 'day-2', date: '2026-10-13', label: 'Night 2 - Dwitiya Garba', isActive: true },
  { id: 'day-3', date: '2026-10-14', label: 'Night 3 - Tritiya Garba', isActive: true },
  { id: 'day-4', date: '2026-10-15', label: 'Night 4 - Chaturthi Garba', isActive: true },
  { id: 'day-5', date: '2026-10-16', label: 'Night 5 - Panchami Special', isActive: true },
  { id: 'day-6', date: '2026-10-17', label: 'Night 6 - Shashthi Weekend', isActive: true },
  { id: 'day-7', date: '2026-10-18', label: 'Night 7 - Saptami Maha Garba', isActive: true },
  { id: 'day-8', date: '2026-10-19', label: 'Night 8 - Ashtami Aarti & Raas', isActive: true },
  { id: 'day-9', date: '2026-10-20', label: 'Night 9 - Navami Finale', isActive: true },
];

/**
 * Service managing configurable festival pricing, age thresholds, and dates.
 */
@Injectable()
export class FestivalConfigService {
  constructor(
    @InjectRepository(FestivalConfigEntity)
    private readonly configRepo: Repository<FestivalConfigEntity>,
  ) {}

  /**
   * Returns the active festival configuration, creating the initial default
   * record if none exists yet.
   */
  async getActiveConfig(): Promise<FestivalPricingConfig> {
    const existing = await this.configRepo.find({
      order: { createdAt: 'ASC' },
      take: 1,
    });

    if (existing.length > 0) {
      return existing[0];
    }

    const initial = this.configRepo.create({
      festivalName: 'Sharad Navratri Garba Festival 2026',
      currency: 'USD',
      adultMinAge: 12,
      childMinAge: 5,
      payerMinAge: 18,
      dayPassAdultPrice: 15,
      dayPassChildPrice: 8,
      allDaysAdultPrice: 60,
      allDaysChildPrice: 30,
      familyPassPrice: 40,
      familyPassAdults: 2,
      familyPassChildren: 2,
      dandiyaStickPrice: 5,
      festivalDays: DEFAULT_FESTIVAL_DAYS,
    });

    return this.configRepo.save(initial);
  }

  /**
   * Updates the active festival configuration with organizer-supplied values.
   *
   * @param dto Partial configuration fields to update.
   */
  async updateConfig(dto: UpdateFestivalConfigDto): Promise<FestivalPricingConfig> {
    const current = await this.getActiveConfig();
    const merged = this.configRepo.merge(current as FestivalConfigEntity, dto);
    return this.configRepo.save(merged);
  }
}
