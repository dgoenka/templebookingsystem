import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  BookingRecord,
  BookingSelectionInput,
  BookingStatus,
  PayerDetails,
  PaymentMethod,
  PricingBreakdown,
} from '@garba/shared';

/**
 * TypeORM entity representing a Garba festival booking.
 * Persists payer details, ticket selections, authoritative server-calculated pricing,
 * receipt storage key, and volunteer door check-in state.
 */
@Entity({ name: 'bookings' })
export class BookingEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  eventId?: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 24 })
  confirmationCode: string;

  @Column({ type: 'varchar', length: 32, default: 'PAID' })
  status: BookingStatus;

  @Column({ type: 'varchar', length: 32, default: 'CARD_SIMULATED' })
  paymentMethod: PaymentMethod;

  @Column({ type: 'jsonb' })
  payer: PayerDetails;

  @Column({ type: 'jsonb' })
  selection: BookingSelectionInput;

  @Column({ type: 'jsonb' })
  pricing: PricingBreakdown;

  @Column({ type: 'text', nullable: true })
  notes?: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  receiptStorageKey?: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  paidByUserId?: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  paidByUsername?: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  paidByFullName?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  paidAt?: Date | null;

  @Column({ type: 'boolean', default: false })
  checkedIn: boolean;

  @Column({ type: 'jsonb', default: [] })
  checkedInDays!: string[];

  @Column({ type: 'jsonb', default: [] })
  distributedProductIds!: string[];

  @Column({ type: 'jsonb', default: {} })
  deliveredProductQuantities!: Record<string, number>;

  @Column({ type: 'timestamptz', nullable: true })
  checkedInAt?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  /**
   * Maps this database entity to the shared {@link BookingRecord} contract.
   */
  toRecord(): BookingRecord {
    return {
      id: this.id,
      eventId: this.eventId ?? undefined,
      confirmationCode: this.confirmationCode,
      status: this.status,
      paymentMethod: this.paymentMethod,
      payer: this.payer,
      selection: this.selection,
      pricing: this.pricing,
      notes: this.notes ?? undefined,
      receiptStorageKey: this.receiptStorageKey ?? undefined,
      paidByUserId: this.paidByUserId ?? undefined,
      paidByUsername: this.paidByUsername ?? undefined,
      paidByFullName: this.paidByFullName ?? undefined,
      paidAt: this.paidAt ? this.paidAt.toISOString() : undefined,
      checkedIn: this.checkedIn,
      checkedInDays: this.checkedInDays ?? [],
      distributedProductIds: this.distributedProductIds ?? [],
      deliveredProductQuantities: this.deliveredProductQuantities ?? {},
      checkedInAt: this.checkedInAt ? this.checkedInAt.toISOString() : undefined,
      createdAt: this.createdAt.toISOString(),
      updatedAt: this.updatedAt.toISOString(),
    };
  }
}
