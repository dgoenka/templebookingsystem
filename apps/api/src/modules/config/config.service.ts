import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as crypto from 'node:crypto';
import { OptimisticLockVersionMismatchError, Repository } from 'typeorm';
import {
  SUPPORTED_LOCALES,
  type EventProduct,
  type FestivalDay,
  type FestivalPricingConfig,
  type LocalizedEventContent,
  type SupportedLocale,
} from '@garba/shared';
import { isUniqueViolation } from '../../common/pg-errors.util';
import { BookingEntity } from '../bookings/entities/booking.entity';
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
   * Applies legacy-row defaults IN MEMORY only. Reads must never write:
   * the historical backfill-on-read issued an UPDATE (and could 500 on a
   * slug collision) from public GETs. Defaults persist the next time an
   * admin saves the event (update merges this entity and saves it).
   */
  private applyReadDefaults(first: FestivalConfigEntity): FestivalConfigEntity {
    if (!Array.isArray(first.festivalDays)) {
      first.festivalDays = [];
    }
    if (!first.slug) {
      first.slug = slugifyEventName(first.festivalName ?? '') || 'sharad-navratri-garba-2026';
    }
    if (!first.tagline) {
      first.tagline = DEFAULT_GARBA_TAGLINE;
    }
    if (!first.shortTagline) {
      first.shortTagline = '9 Nights of Garba';
    }
    if (!first.description) {
      first.description = DEFAULT_GARBA_DESCRIPTION;
    }
    first.heroImageUrl = this.toAbsoluteImageUrl(first.heroImageUrl || '/images/garba-hero.jpg');
    const rawGallery =
      first.galleryImageUrls && first.galleryImageUrls.length > 0
        ? first.galleryImageUrls
        : ['/images/garba-hero.jpg', '/images/garba-dandiya.jpg'];
    first.galleryImageUrls = rawGallery.map((u) => this.toAbsoluteImageUrl(u));
    if (!first.addonLabel) {
      first.addonLabel = 'Dandiya Sticks';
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
    }
    if (
      first.festivalDays.length > 0 &&
      !first.festivalDays.some((d) => d && d.isOpenForCheckIn !== undefined)
    ) {
      first.festivalDays = first.festivalDays.map((d, idx) =>
        idx === 0
          ? { ...d, isOpenForCheckIn: true, openedAt: new Date().toISOString() }
          : d,
      );
    }
    if (!first.defaultLocale) {
      first.defaultLocale = 'en';
    }
    if (!first.translations || Object.keys(first.translations).length < 8) {
      first.translations = {
        ...DEFAULT_GARBA_TRANSLATIONS,
        ...(first.translations ?? {}),
      };
    }
    return first;
  }

  /**
   * Returns the primary/default festival configuration (published events
   * first), creating the default Garba event only on an empty database.
   * Pure read otherwise — see {@link applyReadDefaults}.
   */
  async getActiveConfig(): Promise<FestivalPricingConfig> {
    const existing = await this.configRepo.find({
      order: { isPublished: 'DESC', displayOrder: 'ASC', createdAt: 'ASC' },
      take: 1,
    });

    if (existing.length > 0) {
      return this.applyReadDefaults(existing[0]);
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
      festivalDays: DEFAULT_FESTIVAL_DAYS.map((day, idx) =>
        idx === 0
          ? { ...day, isOpenForCheckIn: true, openedAt: new Date().toISOString() }
          : day,
      ),
    });

    try {
      return await this.configRepo.save(initial);
    } catch (error) {
      // Concurrent first requests on an empty database can both attempt the
      // initial insert; the unique slug index rejects the loser. Return the
      // winner's row instead of surfacing a 500.
      if (isUniqueViolation(error)) {
        const existing = await this.configRepo.find({
          order: { isPublished: 'DESC', displayOrder: 'ASC', createdAt: 'ASC' },
          take: 1,
        });
        if (existing.length > 0) {
          return this.applyReadDefaults(existing[0]);
        }
      }
      throw error;
    }
  }

  async listEvents(includeDrafts = false): Promise<FestivalPricingConfig[]> {
    const where = includeDrafts ? {} : { isPublished: true };
    const rows = await this.configRepo.find({
      where,
      order: { displayOrder: 'ASC', createdAt: 'ASC' },
    });
    return rows.map((row) => this.applyReadDefaults(row));
  }

  async getEventBySlugOrId(
    slugOrId: string,
    options?: { requirePublished?: boolean },
  ): Promise<FestivalPricingConfig> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugOrId);
    const found = await this.configRepo.findOne({
      where: isUuid ? { id: slugOrId } : { slug: slugOrId },
    });
    if (!found || (options?.requirePublished && !found.isPublished)) {
      throw new NotFoundException('Event not found');
    }
    return this.applyReadDefaults(found);
  }

  /**
   * Validates the FULLY MERGED config (cross-field rules DTOs can't express):
   * age-band ordering, money sanity (range + 2dp), currency shape, unique
   * day/product IDs, date formats, and translations structure. Applied on
   * create and on every update so an admin mistake can't silently misprice
   * or unbookable-ize a live event.
   */
  private assertValidConfig(cfg: FestivalPricingConfig): void {
    const fail = (message: string): never => {
      throw new BadRequestException(message);
    };
    const isMoney = (v: unknown): boolean =>
      typeof v === 'number' &&
      Number.isFinite(v) &&
      v >= 0 &&
      v <= 1_000_000 &&
      Math.abs(v * 100 - Math.round(v * 100)) < 1e-9;
    const isPlainObject = (v: unknown): v is Record<string, unknown> =>
      typeof v === 'object' && v !== null && !Array.isArray(v);

    if (!cfg.festivalName || !cfg.festivalName.trim()) fail('festivalName is required');
    if (cfg.festivalName.trim().length > 160) fail('festivalName must be at most 160 characters');
    if (cfg.slug !== undefined && cfg.slug !== null) {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cfg.slug) || cfg.slug.length > 120) {
        fail('slug must be lowercase letters, digits, and single hyphens (max 120 chars)');
      }
    }
    const localeCodes = new Set<string>(SUPPORTED_LOCALES.map((l) => l.code));
    if (cfg.defaultLocale !== undefined && !localeCodes.has(cfg.defaultLocale)) {
      fail('defaultLocale must be a supported locale');
    }
    if (cfg.currency !== undefined && !/^[A-Z]{3}$/.test(cfg.currency)) {
      fail('currency must be a 3-letter ISO code (e.g. USD)');
    }
    if (cfg.tagline && cfg.tagline.length > 240) fail('tagline must be at most 240 characters');
    if (cfg.shortTagline && cfg.shortTagline.length > 80) {
      fail('shortTagline must be at most 80 characters');
    }
    if (cfg.heroImageUrl && cfg.heroImageUrl.length > 500) {
      fail('heroImageUrl must be at most 500 characters');
    }
    if (cfg.addonLabel && cfg.addonLabel.length > 120) {
      fail('addonLabel must be at most 120 characters');
    }

    const isIntIn = (v: unknown, min: number, max: number): boolean =>
      typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
    if (!isIntIn(cfg.childMinAge, 0, 120)) fail('childMinAge must be an integer 0..120');
    if (!isIntIn(cfg.adultMinAge, 1, 120)) fail('adultMinAge must be an integer 1..120');
    if (!(cfg.childMinAge < cfg.adultMinAge)) {
      fail('childMinAge must be less than adultMinAge');
    }
    if (!isIntIn(cfg.payerMinAge, 1, 120)) fail('payerMinAge must be an integer 1..120');
    if (!isIntIn(cfg.familyPassAdults, 0, 99)) fail('familyPassAdults must be an integer 0..99');
    if (!isIntIn(cfg.familyPassChildren, 0, 99)) {
      fail('familyPassChildren must be an integer 0..99');
    }
    if (!isIntIn(cfg.displayOrder, 0, 1_000_000)) {
      fail('displayOrder must be an integer 0..1000000');
    }

    const moneyFields: Array<[string, unknown]> = [
      ['dayPassAdultPrice', cfg.dayPassAdultPrice],
      ['dayPassChildPrice', cfg.dayPassChildPrice],
      ['allDaysAdultPrice', cfg.allDaysAdultPrice],
      ['allDaysChildPrice', cfg.allDaysChildPrice],
      ['familyPassPrice', cfg.familyPassPrice],
      ['dandiyaStickPrice', cfg.dandiyaStickPrice],
    ];
    for (const [field, value] of moneyFields) {
      if (!isMoney(value)) fail(`${field} must be a price between 0 and 1000000 with at most 2 decimals`);
    }

    const days = cfg.festivalDays;
    if (!Array.isArray(days) || days.length < 1 || days.length > 366) {
      fail('festivalDays must contain between 1 and 366 days');
    }
    const dayIds = new Set<string>();
    for (const day of days) {
      if (!day || typeof day.id !== 'string' || !day.id.trim() || day.id.length > 64) {
        fail('each festival day needs a non-empty id (max 64 chars)');
      }
      if (dayIds.has(day.id)) fail(`duplicate festival day id "${day.id}"`);
      dayIds.add(day.id);
      if (typeof day.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day.date)) {
        fail(`festival day "${day.id}" date must be YYYY-MM-DD`);
      }
      if (typeof day.label !== 'string' || !day.label.trim() || day.label.length > 120) {
        fail(`festival day "${day.id}" needs a label (max 120 chars)`);
      }
      for (const [f, v] of [
        ['adultPrice', day.adultPrice],
        ['childPrice', day.childPrice],
        ['familyPassPrice', day.familyPassPrice],
      ] as Array<[string, unknown]>) {
        if (v !== undefined && !isMoney(v)) {
          fail(`festival day "${day.id}" ${f} must be a price between 0 and 1000000 with at most 2 decimals`);
        }
      }
    }

    const products = cfg.products;
    if (!Array.isArray(products) || products.length < 1 || products.length > 100) {
      fail('products must contain between 1 and 100 items');
    }
    const productIds = new Set<string>();
    for (const product of products ?? []) {
      if (!product || typeof product.id !== 'string' || !product.id.trim() || product.id.length > 64) {
        fail('each product needs a non-empty id (max 64 chars)');
      }
      if (productIds.has(product.id)) fail(`duplicate product id "${product.id}"`);
      productIds.add(product.id);
      if (typeof product.name !== 'string' || !product.name.trim() || product.name.length > 120) {
        fail(`product "${product.id}" needs a name (max 120 chars)`);
      }
      if (!isMoney(product.price)) {
        fail(`product "${product.id}" price must be between 0 and 1000000 with at most 2 decimals`);
      }
    }

    if (cfg.galleryImageUrls !== undefined) {
      if (!Array.isArray(cfg.galleryImageUrls) || cfg.galleryImageUrls.length > 100) {
        fail('galleryImageUrls must contain at most 100 entries');
      }
      for (const url of cfg.galleryImageUrls) {
        if (typeof url !== 'string' || url.length > 500) {
          fail('galleryImageUrls entries must be strings of at most 500 characters');
        }
      }
    }

    if (cfg.translations !== undefined) {
      if (!isPlainObject(cfg.translations)) fail('translations must be an object keyed by locale');
      const allowedKeys = new Set([
        'festivalName',
        'tagline',
        'shortTagline',
        'description',
        'dayLabels',
        'productNames',
      ]);
      for (const [locale, content] of Object.entries(cfg.translations)) {
        if (!localeCodes.has(locale)) fail(`translations key "${locale}" is not a supported locale`);
        if (content === undefined || content === null) continue;
        if (!isPlainObject(content)) fail(`translations.${locale} must be an object`);
        for (const [field, value] of Object.entries(content)) {
          if (!allowedKeys.has(field)) fail(`translations.${locale}.${field} is not a known field`);
          if (field === 'dayLabels' || field === 'productNames') {
            if (!isPlainObject(value)) fail(`translations.${locale}.${field} must be an object`);
            const entries = Object.entries(value);
            if (entries.length > 400) fail(`translations.${locale}.${field} has too many entries`);
            for (const [k, v] of entries) {
              if (k.length > 64 || typeof v !== 'string' || v.length > 200) {
                fail(`translations.${locale}.${field} values must be strings of at most 200 characters`);
              }
            }
          } else if (typeof value !== 'string' || value.length > 5000) {
            fail(`translations.${locale}.${field} must be a string of at most 5000 characters`);
          }
        }
      }
    }
  }

  /** Normalizes a client idempotency key the same way bookings do. */
  private normalizeConfigIdempotencyKey(key?: string): string | undefined {
    const trimmed = key?.trim();
    if (!trimmed || !/^[A-Za-z0-9\-_]{8,64}$/.test(trimmed)) return undefined;
    return trimmed;
  }

  async createEvent(
    dto: UpdateFestivalConfigDto,
    idempotencyKey?: string,
  ): Promise<FestivalPricingConfig> {
    const name = (dto.festivalName || '').trim();
    if (!name) {
      throw new BadRequestException('Event name is required');
    }

    const normalizedKey = this.normalizeConfigIdempotencyKey(idempotencyKey);
    if (normalizedKey) {
      const replay = await this.configRepo.findOne({
        where: { idempotencyKey: normalizedKey },
      });
      if (replay) {
        return replay;
      }
    }
    const baseSlug = slugifyEventName(dto.slug?.trim() || name) || `event-${Date.now()}`;
    const existingSlug = await this.configRepo.exist({ where: { slug: baseSlug } });
    const initialSlug = existingSlug
      ? `${baseSlug}-${Date.now().toString().slice(-4)}`
      : baseSlug;

    // Concurrent duplicate submissions can both pass the slug existence check
    // above; the unique slug index rejects the loser. Retry with a fresh
    // suffixed slug instead of surfacing a 500.
    let lastUniqueError: unknown;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const slug =
        attempt === 0 ? initialSlug : `${baseSlug}-${crypto.randomUUID().slice(0, 6)}`;
      const entity = this.buildNewEventEntity(dto, name, slug);
      if (normalizedKey) {
        entity.idempotencyKey = normalizedKey;
      }
      this.assertValidConfig(entity);
      try {
        return await this.configRepo.save(entity);
      } catch (error) {
        if (!isUniqueViolation(error)) {
          throw error;
        }
        if (normalizedKey) {
          const replay = await this.configRepo.findOne({
            where: { idempotencyKey: normalizedKey },
          });
          if (replay) {
            return replay;
          }
        }
        lastUniqueError = error;
      }
    }
    throw lastUniqueError;
  }

  private buildNewEventEntity(
    dto: UpdateFestivalConfigDto,
    name: string,
    slug: string,
  ): FestivalConfigEntity {
    return this.configRepo.create({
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
    if (merged.slug) {
      merged.slug = merged.slug.trim();
    }
    this.assertValidConfig(merged);
    return this.saveConfigOrConflict(merged);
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
    if (merged.slug) {
      merged.slug = merged.slug.trim();
    }
    this.assertValidConfig(merged);
    return this.saveConfigOrConflict(merged);
  }

  /**
   * Saves an event config, translating a unique-slug violation (e.g. saving
   * a slug another event already owns, or a concurrent duplicate save) into
   * a 409 Conflict instead of a 500.
   */
  private async saveConfigOrConflict(
    entity: FestivalConfigEntity,
  ): Promise<FestivalPricingConfig> {
    try {
      return await this.configRepo.save(entity);
    } catch (error) {
      if (error instanceof OptimisticLockVersionMismatchError) {
        throw new ConflictException(
          'This event was modified by another user. Please reload and try again.',
        );
      }
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          `An event with slug "${entity.slug}" already exists`,
        );
      }
      throw error;
    }
  }

  /**
   * Duplicates an existing event with fresh IDs for the event, days, and products,
   * appending "(Copy)" to the title for clarity.
   */
  async duplicateEvent(
    id: string,
    idempotencyKey?: string,
  ): Promise<FestivalPricingConfig> {
    const normalizedKey = this.normalizeConfigIdempotencyKey(idempotencyKey);
    if (normalizedKey) {
      const replay = await this.configRepo.findOne({
        where: { idempotencyKey: normalizedKey },
      });
      if (replay) {
        return replay;
      }
    }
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

    if (normalizedKey) {
      duplicate.idempotencyKey = normalizedKey;
    }

    // The generated slug suffix makes collisions vanishingly unlikely, but
    // retry with a fresh suffix rather than ever surfacing a 500 here.
    let lastUniqueError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.configRepo.save(duplicate);
      } catch (error) {
        if (!isUniqueViolation(error)) {
          throw error;
        }
        if (normalizedKey) {
          const replay = await this.configRepo.findOne({
            where: { idempotencyKey: normalizedKey },
          });
          if (replay) {
            return replay;
          }
        }
        lastUniqueError = error;
        duplicate.slug = `${slugifyEventName(candidateName) || 'event'}-${crypto.randomUUID().slice(0, 6)}`;
      }
    }
    throw lastUniqueError;
  }

  /**
   * Opens or closes a festival day for gate check-in.
   */
  async setDayCheckInOpen(
    eventId: string,
    dayId: string,
    isOpen: boolean,
  ): Promise<FestivalPricingConfig> {
    return this.configRepo.manager.transaction(async (manager) => {
      const existing = await manager.findOne(FestivalConfigEntity, {
        where: { id: eventId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!existing) {
        throw new NotFoundException('Event not found');
      }
      const days = Array.isArray(existing.festivalDays) ? existing.festivalDays : [];
      const found = days.some((d) => d && d.id === dayId);
      if (!found) {
        throw new NotFoundException('Day not found on this event');
      }
      const nowIso = new Date().toISOString();
      existing.festivalDays = days.map((d) =>
        d.id === dayId
          ? {
              ...d,
              isOpenForCheckIn: isOpen,
              openedAt: isOpen ? nowIso : undefined,
            }
          : d,
      );
      return manager.save(existing);
    });
  }

  /**
   * Opens or closes an event product for gate distribution.
   */
  async setProductDistributionOpen(
    eventId: string,
    productId: string,
    isOpen: boolean,
  ): Promise<FestivalPricingConfig> {
    return this.configRepo.manager.transaction(async (manager) => {
      const existing = await manager.findOne(FestivalConfigEntity, {
        where: { id: eventId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!existing) {
        throw new NotFoundException('Event not found');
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

      const found = products.some((p) => p && p.id === productId);
      if (!found) {
        throw new NotFoundException('Product not found on this event');
      }
      existing.products = products.map((p) =>
        p.id === productId ? { ...p, isOpenForDistribution: isOpen } : p,
      );
      return manager.save(existing);
    });
  }

  async deleteEvent(id: string): Promise<{ deleted: true }> {
    return this.configRepo.manager.transaction(async (manager) => {
      // Lock every config row so the "at least one event remains" check and
      // the delete are atomic against concurrent deletions.
      const rows = await manager.find(FestivalConfigEntity, {
        lock: { mode: 'pessimistic_write' },
      });
      if (rows.length <= 1) {
        throw new BadRequestException('Cannot delete the last remaining event');
      }
      const target = rows.find((row) => row.id === id);
      if (!target) {
        throw new NotFoundException('Event not found');
      }
      const bookingCount = await manager.count(BookingEntity, {
        where: { eventId: id },
      });
      if (bookingCount > 0) {
        throw new BadRequestException(
          'Cannot delete an event that already has bookings. Unpublish it instead.',
        );
      }
      await manager.remove(target);
      return { deleted: true } as const;
    });
  }
}
