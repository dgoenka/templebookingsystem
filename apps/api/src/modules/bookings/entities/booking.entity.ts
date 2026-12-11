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

/** Coerces Date|string|number timestamps to ISO, tolerating legacy shapes. */
function toIsoString(value: Date | string | number): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString();
}

/**
 * TypeORM entity representing a Garba festival booking.
 * Persists payer details, ticket selections, authoritative server-calculated pricing,
 * receipt storage key, and volunteer door check-in state.
 */
@Entity({ name: 'bookings' })
@Index(['status', 'createdAt'])
@Index(['eventId', 'createdAt'])
@Index(['checkedIn', 'createdAt'])
export class BookingEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  eventId?: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 24 })
  confirmationCode: string;

  /**
   * Client-supplied `Idempotency-Key` for the create-booking request.
   * Unique so retried/double-submitted purchases resolve to the single
   * booking created by the first attempt instead of creating duplicates.
   * Null for bookings created without a key (legacy/API clients).
   */
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64, nullable: true })
  idempotencyKey?: string | null;

  /**
   * SHA-256 fingerprint of the original create payload, bound to the
   * idempotency key. A replay with the same key but a different payload is
   * rejected with 409 instead of silently returning the wrong booking.
   */
  @Column({ type: 'varchar', length: 64, nullable: true })
  idempotencyPayloadHash?: string | null;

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

  @Column({ type: 'jsonb', default: {} })
  checkedInQuantities!: Record<string, { adults: number; children: number; infants: number }>;

  /**
   * Cached WalletWallet artifacts (base64 .pkpass + Google save URL) so the
   * vendor pass is created once per booking. Internal only — deliberately
   * NOT exposed in toRecord()/BookingRecord API responses.
   */
  @Column({ type: 'jsonb', nullable: true })
  walletPassCache?: { applePass?: string; googleSaveUrl?: string } | null;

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
    // Legacy/imported rows can carry null or partial jsonb; never crash
    // serialization (which would 500 whole list endpoints) over one row.
    const payer = this.payer ?? ({} as BookingRecord['payer']);
    const selection: BookingSelectionInput = this.selection ?? {
      allDaysAdults: 0,
      allDaysChildren: 0,
      allDaysInfants: 0,
      daySelections: [],
    };
    const pricing: PricingBreakdown = this.pricing ?? {
      lineItems: [],
      familyPassesApplied: 0,
      familyPassSavings: 0,
      totalHeadcountSummary: { allDaysPeople: 0, maxSingleDayPeople: 0, totalProductQty: 0 },
      totalAmount: 0,
      currency: 'USD',
      suggestAllDaysUpgrade: false,
    };
    return {
      id: this.id,
      eventId: this.eventId ?? undefined,
      confirmationCode: this.confirmationCode,
      status: this.status,
      paymentMethod: this.paymentMethod,
      payer: {
        fullName: payer.fullName ?? '',
        email: payer.email ?? '',
        phone: payer.phone ?? '',
        age: payer.age ?? 0,
        preferredLocale: payer.preferredLocale,
      },
      selection: {
        ...selection,
        daySelections: selection.daySelections ?? [],
      },
      pricing: { ...pricing, lineItems: pricing.lineItems ?? [] },
      notes: this.notes ?? undefined,
      receiptStorageKey: this.receiptStorageKey ?? undefined,
      paidByUserId: this.paidByUserId ?? undefined,
      paidByUsername: this.paidByUsername ?? undefined,
      paidByFullName: this.paidByFullName ?? undefined,
      paidAt: this.paidAt ? toIsoString(this.paidAt) : undefined,
      checkedIn: this.checkedIn,
      checkedInDays: this.checkedInDays ?? [],
      checkedInQuantities: this.checkedInQuantities ?? {},
      distributedProductIds: this.distributedProductIds ?? [],
      deliveredProductQuantities: this.deliveredProductQuantities ?? {},
      checkedInAt: this.checkedInAt ? toIsoString(this.checkedInAt) : undefined,
      createdAt: toIsoString(this.createdAt),
      updatedAt: toIsoString(this.updatedAt),
    };
  }
}
