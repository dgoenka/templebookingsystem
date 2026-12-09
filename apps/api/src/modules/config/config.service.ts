import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as crypto from 'node:crypto';
import { Repository } from 'typeorm';
import type {
  EventProduct,
  FestivalDay,
  FestivalPricingConfig,
  LocalizedEventContent,
  SupportedLocale,
} from '@garba/shared';
import { FestivalConfigEntity } from './entities/festival-config.entity';
import type { UpdateFestivalConfigDto } from './dto/update-config.dto';
import { DEFAULT_GARBA_TRANSLATIONS } from './garba-translations';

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
  private readonly webPortalUrl: string;
  private readonly apiPublicUrl: string;

  constructor(
    @InjectRepository(FestivalConfigEntity)
    private readonly configRepo: Repository<FestivalConfigEntity>,
    private readonly envConfig: ConfigService,
  ) {
    this.webPortalUrl =
      this.envConfig.get<string>('WEB_PORTAL_URL')?.trim()?.replace(/\/+$/, '') ||
      'http://localhost:5173';
    this.apiPublicUrl =
      this.envConfig.get<string>('API_PUBLIC_URL')?.trim()?.replace(/\/+$/, '') ||
      `http://localhost:${this.envConfig.get<string>('API_PORT', '3001')}`;
  }

  private toAbsoluteImageUrl(url?: string): string {
    const trimmed = url?.trim();
    if (!trimmed) {
      return `${this.webPortalUrl}/images/garba-hero.jpg`;
    }
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    if (trimmed.startsWith('/api/')) {
      return `${this.apiPublicUrl}${trimmed}`;
    }
    const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    return `${this.webPortalUrl}${normalizedPath}`;
  }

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
      const absHero = this.toAbsoluteImageUrl(first.heroImageUrl || '/images/garba-hero.jpg');
      if (first.heroImageUrl !== absHero) {
        first.heroImageUrl = absHero;
        dirty = true;
      }
      const rawGallery =
        first.galleryImageUrls && first.galleryImageUrls.length > 0
          ? first.galleryImageUrls
          : ['/images/garba-hero.jpg', '/images/garba-dandiya.jpg'];
      const absGallery = rawGallery.map((u) => this.toAbsoluteImageUrl(u));
      if (
        !first.galleryImageUrls ||
        first.galleryImageUrls.length !== absGallery.length ||
        absGallery.some((u, i) => first.galleryImageUrls?.[i] !== u)
      ) {
        first.galleryImageUrls = absGallery;
        dirty = true;
      }
      if (!first.addonLabel) {
        first.addonLabel = 'Dandiya Sticks';
        dirty = true;
      }
      if (!first.products || first.products.length === 0) {
        first.products = [
          {
            id: 'product-dandiya',
            name: first.addonLabel || 'Dandiya Sticks',
            price: first.dandiyaStickPrice ?? 5,
            isOpenForDistribution: false,
          },
        ];
        dirty = true;
      }
      if (
        first.festivalDays.length > 0 &&
        !first.festivalDays.some((d) => d.isOpenForCheckIn !== undefined)
      ) {
        first.festivalDays = first.festivalDays.map((d, idx) =>
          idx === 0
            ? { ...d, isOpenForCheckIn: true, openedAt: new Date().toISOString() }
            : d,
        );
        dirty = true;
      }
      if (!first.defaultLocale) {
        first.defaultLocale = 'en';
        dirty = true;
      }
      if (!first.translations || Object.keys(first.translations).length < 8) {
        first.translations = {
          ...DEFAULT_GARBA_TRANSLATIONS,
          ...(first.translations ?? {}),
        };
        dirty = true;
      }
      if (dirty) {
        return this.configRepo.save(first);
      }
      return first;
    }

    const initial = this.configRepo.create({
      slug: 'sharad-navratri-garba-2026',
      defaultLocale: 'en',
      translations: DEFAULT_GARBA_TRANSLATIONS,
      festivalName: 'Sharad Navratri Garba Festival 2026',
      tagline: DEFAULT_GARBA_TAGLINE,
      shortTagline: '9 Nights of Garba',
      description: DEFAULT_GARBA_DESCRIPTION,
      heroImageUrl: this.toAbsoluteImageUrl('/images/garba-hero.jpg'),
      galleryImageUrls: [
        this.toAbsoluteImageUrl('/images/garba-hero.jpg'),
        this.toAbsoluteImageUrl('/images/garba-dandiya.jpg'),
      ],
      addonLabel: 'Dandiya Sticks',
      products: [
        {
          id: 'product-dandiya',
          name: 'Dandiya Sticks',
          price: 5,
          isOpenForDistribution: false,
        },
      ],
      isPublished: true,
      displayOrder: 0,
      currency: 'USD',
      adultMinAge: 12,
      childMinAge: 5,
      payerMinAge: 18,
      dayPassAdultPrice: 15,
      dayPassChildPrice: 8,
      allDaysEnabled: true,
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
      defaultLocale: dto.defaultLocale ?? 'en',
      translations: dto.translations ?? {},
      festivalName: name,
      tagline: dto.tagline?.trim() || '',
      shortTagline: dto.shortTagline?.trim() || '',
      description: dto.description?.trim() || '',
      heroImageUrl: this.toAbsoluteImageUrl(dto.heroImageUrl),
      galleryImageUrls:
        dto.galleryImageUrls && dto.galleryImageUrls.length > 0
          ? dto.galleryImageUrls.map((u) => this.toAbsoluteImageUrl(u))
          : [this.toAbsoluteImageUrl('/images/garba-hero.jpg')],
      addonLabel: dto.products?.[0]?.name?.trim() || dto.addonLabel?.trim() || 'Add-On Pair',
      products:
        dto.products && dto.products.length > 0
          ? dto.products
          : [
              {
                id: `prod-${crypto.randomUUID().slice(0, 8)}`,
                name: dto.addonLabel?.trim() || 'Add-On Pair',
                price: dto.dandiyaStickPrice ?? 5,
                isOpenForDistribution: false,
              },
            ],
      isPublished: dto.isPublished ?? true,
      displayOrder: dto.displayOrder ?? 10,
      currency: dto.currency ?? 'USD',
      adultMinAge: dto.adultMinAge ?? 12,
      childMinAge: dto.childMinAge ?? 5,
      payerMinAge: dto.payerMinAge ?? 18,
      dayPassAdultPrice: dto.dayPassAdultPrice ?? 15,
      dayPassChildPrice: dto.dayPassChildPrice ?? 8,
      allDaysEnabled: dto.allDaysEnabled ?? true,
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
    if (merged.heroImageUrl) {
      merged.heroImageUrl = this.toAbsoluteImageUrl(merged.heroImageUrl);
    }
    if (merged.galleryImageUrls) {
      merged.galleryImageUrls = merged.galleryImageUrls.map((u) => this.toAbsoluteImageUrl(u));
    }
    return this.configRepo.save(merged);
  }

  async updateEvent(id: string, dto: UpdateFestivalConfigDto): Promise<FestivalPricingConfig> {
    const existing = await this.configRepo.findOne({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Event ${id} not found`);
    }
    const merged = this.configRepo.merge(existing, dto);
    if (merged.heroImageUrl) {
      merged.heroImageUrl = this.toAbsoluteImageUrl(merged.heroImageUrl);
    }
    if (merged.galleryImageUrls) {
      merged.galleryImageUrls = merged.galleryImageUrls.map((u) => this.toAbsoluteImageUrl(u));
    }
    if (merged.products && merged.products.length > 0) {
      merged.addonLabel = merged.products[0].name;
      merged.dandiyaStickPrice = merged.products[0].price;
    }
    return this.configRepo.save(merged);
  }

  /**
   * Duplicates an existing event with fresh IDs for the event, days, and products,
   * appending "(Copy)" to the title for clarity.
   */
  async duplicateEvent(id: string): Promise<FestivalPricingConfig> {
    const source = await this.configRepo.findOne({ where: { id } });
    if (!source) {
      throw new NotFoundException(`Event ${id} not found`);
    }

    const baseName = `${source.festivalName} (Copy)`;
    const existingNames = new Set(
      (await this.configRepo.find()).map((e) => e.festivalName.toLowerCase()),
    );
    let candidateName = baseName;
    let counter = 2;
    while (existingNames.has(candidateName.toLowerCase())) {
      candidateName = `${source.festivalName} (Copy ${counter})`;
      counter += 1;
    }

    const suffix = crypto.randomUUID().slice(0, 6);
    const slug = `${slugifyEventName(candidateName) || 'event'}-${suffix}`;

    const dayIdMap = new Map<string, string>();
    const clonedDays = (source.festivalDays ?? []).map((day) => {
      const nextId = `day-${crypto.randomUUID().slice(0, 8)}`;
      dayIdMap.set(day.id, nextId);
      return {
        ...day,
        id: nextId,
        isOpenForCheckIn: false,
        openedAt: undefined,
      };
    });

    const sourceProducts: EventProduct[] =
      source.products && source.products.length > 0
        ? source.products
        : [
            {
              id: 'product-dandiya',
              name: source.addonLabel || 'Dandiya Sticks',
              price: source.dandiyaStickPrice ?? 5,
              isOpenForDistribution: false,
            },
          ];

    const productIdMap = new Map<string, string>();
    const clonedProducts = sourceProducts.map((prod) => {
      const nextId = `prod-${crypto.randomUUID().slice(0, 8)}`;
      productIdMap.set(prod.id, nextId);
      return {
        ...prod,
        id: nextId,
        isOpenForDistribution: false,
      };
    });

    const clonedTranslations: Partial<Record<SupportedLocale, LocalizedEventContent>> = {};
    for (const [loc, content] of Object.entries(source.translations ?? {})) {
      if (!content) continue;
      const remappedDays: Record<string, string> = {};
      for (const [oldId, label] of Object.entries(content.dayLabels ?? {})) {
        remappedDays[dayIdMap.get(oldId) ?? oldId] = label;
      }
      const remappedProducts: Record<string, string> = {};
      for (const [oldId, name] of Object.entries(content.productNames ?? {})) {
        remappedProducts[productIdMap.get(oldId) ?? oldId] = name;
      }
      clonedTranslations[loc as SupportedLocale] = {
        ...content,
        festivalName: content.festivalName
          ? `${content.festivalName} (Copy)`
          : undefined,
        dayLabels: remappedDays,
        productNames: remappedProducts,
      };
    }

    const duplicate = this.configRepo.create({
      slug,
      defaultLocale: source.defaultLocale ?? 'en',
      translations: clonedTranslations,
      festivalName: candidateName,
      tagline: source.tagline,
      shortTagline: source.shortTagline,
      description: source.description,
      heroImageUrl: source.heroImageUrl,
      galleryImageUrls: [...(source.galleryImageUrls ?? [])],
      addonLabel: clonedProducts[0]?.name ?? source.addonLabel,
      products: clonedProducts,
      isPublished: false,
      displayOrder: source.displayOrder + 1,
      currency: source.currency,
      adultMinAge: source.adultMinAge,
      childMinAge: source.childMinAge,
      payerMinAge: source.payerMinAge,
      dayPassAdultPrice: source.dayPassAdultPrice,
      dayPassChildPrice: source.dayPassChildPrice,
      allDaysEnabled: source.allDaysEnabled ?? true,
      allDaysAdultPrice: source.allDaysAdultPrice,
      allDaysChildPrice: source.allDaysChildPrice,
      familyPassPrice: source.familyPassPrice,
      familyPassAdults: source.familyPassAdults,
      familyPassChildren: source.familyPassChildren,
      dandiyaStickPrice: clonedProducts[0]?.price ?? source.dandiyaStickPrice,
      festivalDays: clonedDays,
    });

    return this.configRepo.save(duplicate);
  }

  /**
   * Opens or closes a festival day for gate check-in.
   */
  async setDayCheckInOpen(
    eventId: string,
    dayId: string,
    isOpen: boolean,
  ): Promise<FestivalPricingConfig> {
    const existing = await this.configRepo.findOne({ where: { id: eventId } });
    if (!existing) {
      throw new NotFoundException(`Event ${eventId} not found`);
    }
    const found = existing.festivalDays.some((d) => d.id === dayId);
    if (!found) {
      throw new NotFoundException(`Day ${dayId} not found on event ${eventId}`);
    }
    const nowIso = new Date().toISOString();
    existing.festivalDays = existing.festivalDays.map((d) =>
      d.id === dayId
        ? {
            ...d,
            isOpenForCheckIn: isOpen,
            openedAt: isOpen ? nowIso : undefined,
          }
        : d,
    );
    return this.configRepo.save(existing);
  }

  /**
   * Opens or closes an event product for gate distribution.
   */
  async setProductDistributionOpen(
    eventId: string,
    productId: string,
    isOpen: boolean,
  ): Promise<FestivalPricingConfig> {
    const existing = await this.configRepo.findOne({ where: { id: eventId } });
    if (!existing) {
      throw new NotFoundException(`Event ${eventId} not found`);
    }
    const products: EventProduct[] =
      existing.products && existing.products.length > 0
        ? existing.products
        : [
            {
              id: 'product-dandiya',
              name: existing.addonLabel || 'Dandiya Sticks',
              price: existing.dandiyaStickPrice ?? 5,
              isOpenForDistribution: false,
            },
          ];

    const found = products.some((p) => p.id === productId);
    if (!found) {
      throw new NotFoundException(`Product ${productId} not found on event ${eventId}`);
    }
    existing.products = products.map((p) =>
      p.id === productId ? { ...p, isOpenForDistribution: isOpen } : p,
    );
    return this.configRepo.save(existing);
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
