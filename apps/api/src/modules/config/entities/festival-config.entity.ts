import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type {
  EventProduct,
  FestivalDay,
  FestivalPricingConfig,
  LocalizedEventContent,
  SupportedLocale,
} from '@garba/shared';

/**
 * TypeORM entity storing configurable festival/event pricing, CMS details, age thresholds, and active dates.
 * Eliminates hardcoded business constants so temple organizers can manage multiple events dynamically.
 */
@Entity({ name: 'festival_configs' })
export class FestivalConfigEntity implements FestivalPricingConfig {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 120, nullable: true })
  slug?: string;

  @Column({ type: 'varchar', length: 8, default: 'en' })
  defaultLocale?: SupportedLocale;

  @Column({ type: 'jsonb', default: {} })
  translations?: Partial<Record<SupportedLocale, LocalizedEventContent>>;

  @Column({ type: 'varchar', length: 160, default: 'Sharad Navratri Garba Festival 2026' })
  festivalName: string;

  @Column({ type: 'varchar', length: 240, nullable: true })
  tagline?: string;

  @Column({ type: 'varchar', length: 80, nullable: true })
  shortTagline?: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  heroImageUrl?: string;

  @Column({ type: 'jsonb', default: [] })
  galleryImageUrls?: string[];

  @Column({ type: 'varchar', length: 120, default: 'Dandiya Sticks' })
  addonLabel?: string;

  @Column({ type: 'jsonb', default: [] })
  products?: EventProduct[];

  @Column({ type: 'boolean', default: true })
  isPublished: boolean;

  @Column({ type: 'int', default: 0 })
  displayOrder: number;

  @Column({ type: 'varchar', length: 8, default: 'USD' })
  currency: string;

  @Column({ type: 'int', default: 12 })
  adultMinAge: number;

  @Column({ type: 'int', default: 5 })
  childMinAge: number;

  @Column({ type: 'int', default: 18 })
  payerMinAge: number;

  @Column({ type: 'double precision', default: 15 })
  dayPassAdultPrice: number;

  @Column({ type: 'double precision', default: 8 })
  dayPassChildPrice: number;

  @Column({ type: 'boolean', default: true })
  allDaysEnabled: boolean;

  @Column({ type: 'double precision', default: 60 })
  allDaysAdultPrice: number;

  @Column({ type: 'double precision', default: 30 })
  allDaysChildPrice: number;

  @Column({ type: 'double precision', default: 40 })
  familyPassPrice: number;

  @Column({ type: 'int', default: 2 })
  familyPassAdults: number;

  @Column({ type: 'int', default: 2 })
  familyPassChildren: number;

  @Column({ type: 'double precision', default: 5 })
  dandiyaStickPrice: number;

  @Column({ type: 'jsonb', default: [] })
  festivalDays: FestivalDay[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
