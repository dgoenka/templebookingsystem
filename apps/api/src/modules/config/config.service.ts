import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { FestivalDay, FestivalPricingConfig } from '@garba/shared';
import { FestivalConfigEntity } from './entities/festival-config.entity';
import type { UpdateFestivalConfigDto } from './dto/update-config.dto';

export const DEFAULT_GARBA_TAGLINE =
  'Nine Nights of Devotion, Sacred Garba Circles & Energetic Dandiya Raas';

export const DEFAULT_GARBA_DESCRIPTION = `Navratri is one of the most vibrant and spiritually uplifting celebrations of the year, honoring Devi Shakti across nine sacred nights. Originating in Gujarat, Garba (from "Garbha Deep", the glowing lamp inside a perforated earthen garbo pot) symbolizes the divine light within every soul and the cyclical rhythm of life. Dancers move gracefully in concentric circles around the central lamp to live dhol, tabla, and devotional stutis.

As the tempo rises, the evening transitions into Dandiya Raas — a joyful, high-energy folk dance performed with painted wooden dandiya sticks representing the swords of Goddess Durga in her triumph over Mahishasura, echoing Krishna's Raas Leela. Dressed in colorful Chaniya Choli and Kediyu, families and friends of all ages come together at the temple courtyard for nine unforgettable nights of music, devotion, and community.`;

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

function slugifyEventName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/**
 * Service managing configurable multi-event CMS entries, pricing rules, age thresholds, and dates.
 */
@Injectable()
export class FestivalConfigService {
  constructor(
    @InjectRepository(FestivalConfigEntity)
    private readonly configRepo: Repository<FestivalConfigEntity>,
  ) {}

  /**
   * Returns the primary/default festival configuration, creating or backfilling
   * the Garba festival CMS details if needed.
   */
  async getActiveConfig(): Promise<FestivalPricingConfig> {
    const existing = await this.configRepo.find({
      order: { displayOrder: 'ASC', createdAt: 'ASC' },
      take: 1,
    });

    if (existing.length > 0) {
      const first = existing[0];
      let dirty = false;
      if (!first.slug) {
        first.slug = slugifyEventName(first.festivalName) || 'sharad-navratri-garba-2026';
        dirty = true;
      }
      if (!first.tagline) {
        first.tagline = DEFAULT_GARBA_TAGLINE;
        dirty = true;
      }
      if (!first.shortTagline) {
        first.shortTagline = '9 Nights of Garba';
        dirty = true;
      }
      if (!first.description) {
        first.description = DEFAULT_GARBA_DESCRIPTION;
        dirty = true;
      }
      if (!first.heroImageUrl) {
        first.heroImageUrl = '/images/garba-hero.jpg';
        dirty = true;
      }
      if (!first.galleryImageUrls || first.galleryImageUrls.length === 0) {
        first.galleryImageUrls = ['/images/garba-hero.jpg', '/images/garba-dandiya.jpg'];
        dirty = true;
      }
      if (!first.addonLabel) {
        first.addonLabel = 'Dandiya Sticks';
        dirty = true;
      }
      if (dirty) {
        return this.configRepo.save(first);
      }
      return first;
    }

    const initial = this.configRepo.create({
      slug: 'sharad-navratri-garba-2026',
      festivalName: 'Sharad Navratri Garba Festival 2026',
      tagline: DEFAULT_GARBA_TAGLINE,
      shortTagline: '9 Nights of Garba',
      description: DEFAULT_GARBA_DESCRIPTION,
      heroImageUrl: '/images/garba-hero.jpg',
      galleryImageUrls: ['/images/garba-hero.jpg', '/images/garba-dandiya.jpg'],
      addonLabel: 'Dandiya Sticks',
      isPublished: true,
      displayOrder: 0,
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

  async listEvents(includeDrafts = false): Promise<FestivalPricingConfig[]> {
    await this.getActiveConfig();
    const where = includeDrafts ? {} : { isPublished: true };
    return this.configRepo.find({
      where,
      order: { displayOrder: 'ASC', createdAt: 'ASC' },
    });
  }

  async getEventBySlugOrId(slugOrId: string): Promise<FestivalPricingConfig> {
    await this.getActiveConfig();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugOrId);
    const found = await this.configRepo.findOne({
      where: isUuid ? { id: slugOrId } : { slug: slugOrId },
    });
    if (!found) {
      throw new NotFoundException(`Event "${slugOrId}" not found`);
    }
    return found;
  }

  async createEvent(dto: UpdateFestivalConfigDto): Promise<FestivalPricingConfig> {
    const name = (dto.festivalName || '').trim();
    if (!name) {
      throw new BadRequestException('Event name is required');
    }
    const baseSlug = slugifyEventName(dto.slug?.trim() || name) || `event-${Date.now()}`;
    const existingSlug = await this.configRepo.exist({ where: { slug: baseSlug } });
    const slug = existingSlug ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

    const entity = this.configRepo.create({
      slug,
      festivalName: name,
      tagline: dto.tagline?.trim() || '',
      shortTagline: dto.shortTagline?.trim() || '',
      description: dto.description?.trim() || '',
      heroImageUrl: dto.heroImageUrl?.trim() || '/images/garba-hero.jpg',
      galleryImageUrls:
        dto.galleryImageUrls && dto.galleryImageUrls.length > 0
          ? dto.galleryImageUrls
          : ['/images/garba-hero.jpg'],
      addonLabel: dto.addonLabel?.trim() || 'Add-On Pair',
      isPublished: dto.isPublished ?? true,
      displayOrder: dto.displayOrder ?? 10,
      currency: dto.currency ?? 'USD',
      adultMinAge: dto.adultMinAge ?? 12,
      childMinAge: dto.childMinAge ?? 5,
      payerMinAge: dto.payerMinAge ?? 18,
      dayPassAdultPrice: dto.dayPassAdultPrice ?? 15,
      dayPassChildPrice: dto.dayPassChildPrice ?? 8,
      allDaysAdultPrice: dto.allDaysAdultPrice ?? 50,
      allDaysChildPrice: dto.allDaysChildPrice ?? 25,
      familyPassPrice: dto.familyPassPrice ?? 40,
      familyPassAdults: dto.familyPassAdults ?? 2,
      familyPassChildren: dto.familyPassChildren ?? 2,
      dandiyaStickPrice: dto.dandiyaStickPrice ?? 5,
      festivalDays:
        dto.festivalDays && dto.festivalDays.length > 0
          ? dto.festivalDays
          : [
              {
                id: 'day-1',
                date: new Date().toISOString().slice(0, 10),
                label: 'Day 1',
                isActive: true,
              },
            ],
    });
    return this.configRepo.save(entity);
  }

  /**
   * Updates the default active festival configuration (legacy PUT /config).
   */
  async updateConfig(dto: UpdateFestivalConfigDto): Promise<FestivalPricingConfig> {
    const current = await this.getActiveConfig();
    const merged = this.configRepo.merge(current as FestivalConfigEntity, dto);
    return this.configRepo.save(merged);
  }

  async updateEvent(id: string, dto: UpdateFestivalConfigDto): Promise<FestivalPricingConfig> {
    const existing = await this.configRepo.findOne({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Event ${id} not found`);
    }
    const merged = this.configRepo.merge(existing, dto);
    return this.configRepo.save(merged);
  }

  async deleteEvent(id: string): Promise<{ deleted: true }> {
    const total = await this.configRepo.count();
    if (total <= 1) {
      throw new BadRequestException('Cannot delete the last remaining event');
    }
    const existing = await this.configRepo.findOne({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Event ${id} not found`);
    }
    await this.configRepo.remove(existing);
    return { deleted: true };
  }
}
