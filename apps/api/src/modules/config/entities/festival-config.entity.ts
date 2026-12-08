import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { FestivalDay, FestivalPricingConfig } from '@garba/shared';

/**
 * TypeORM entity storing configurable festival pricing, age thresholds, and active dates.
 * Eliminates hardcoded business constants so temple organizers can adjust rules dynamically.
 */
@Entity({ name: 'festival_configs' })
export class FestivalConfigEntity implements FestivalPricingConfig {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 160, default: 'Sharad Navratri Garba Festival 2026' })
  festivalName: string;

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
