import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  calculateBookingPrice,
  normalizeBookingSelection,
  validateBookingPayload,
  validateBookingSelection,
  type BookingRecord,
  type BookingSelectionInput,
  type CreateBookingPayload,
  type PricingBreakdown,
} from '@garba/shared';
import * as crypto from 'node:crypto';
import { generateTextPdf, type PdfLine } from '../../common/pdf.util';
import { isUniqueViolation } from '../../common/pg-errors.util';
import { FestivalConfigService } from '../config/config.service';
import { STORAGE_PROVIDER, type IStorageProvider } from '../storage/storage.interface';
import { BookingEntity } from './entities/booking.entity';

/**
 * Service handling booking price quotes, creation, simulated payment persistence,
 * and receipt artifact generation.
 */
@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    @InjectRepository(BookingEntity)
    private readonly bookingRepo: Repository<BookingEntity>,
    private readonly configService: FestivalConfigService,
    @Inject(STORAGE_PROVIDER)
    private readonly storageProvider: IStorageProvider,
  ) {}

  /**
   * Computes an authoritative live price quote using the active festival config.
   *
   * @param selection Ticket and product selections.
   */
  async calculateQuote(
    selection: BookingSelectionInput & { eventId?: string },
  ): Promise<PricingBreakdown> {
    const config = selection.eventId
      ? await this.configService.getEventBySlugOrId(selection.eventId, {
          requirePublished: true,
        })
      : await this.configService.getActiveConfig();
    // Quote and create run identical selection rules so a priced quote is
    // always bookable (and vice versa).
    const issues = validateBookingSelection(selection, config);
    if (issues.length > 0) {
      throw new BadRequestException({
        message: 'Booking validation failed',
        issues,
      });
    }
    return calculateBookingPrice(normalizeBookingSelection(selection), config);
  }

  /**
   * Validates, prices, persists a booking, and writes a confirmation receipt
   * to the configured storage provider.
   *
   * Safe under rapid duplicate submissions (double-clicks, retries, impatient
   * "Buy Now" spam): when the client supplies an `Idempotency-Key`, repeat
   * requests with the same key return the booking created by the first
   * attempt instead of creating duplicate bookings, and a lost insert race
   * on the key resolves to the winning booking. Confirmation-code
   * collisions (check-then-insert race on the unique code) are retried with
   * a fresh code instead of surfacing as a 500.
   *
   * @param payload Booking submission payload.
   * @param idempotencyKey Optional client-generated key (UUID) identifying
   *   this purchase attempt; stable across retries of the same submission.
   */
  async createBooking(
    payload: CreateBookingPayload,
    idempotencyKey?: string,
  ): Promise<BookingRecord> {
    const normalizedKey = this.normalizeIdempotencyKey(idempotencyKey);
    const payloadHash = normalizedKey ? this.hashBookingPayload(payload) : undefined;

    // Idempotent replay runs BEFORE current-config validation: a retry of a
    // committed booking must return that booking even if the event changed
    // (day deactivated etc.) since the first attempt.
    if (normalizedKey) {
      const replay = await this.findIdempotentBooking(normalizedKey, payloadHash);
      if (replay) {
        return replay;
      }
    }

    const config = payload.eventId
      ? await this.configService.getEventBySlugOrId(payload.eventId, {
          requirePublished: true,
        })
      : await this.configService.getActiveConfig();
    const issues = validateBookingPayload(payload, config);

    if (issues.length > 0) {
      throw new BadRequestException({
        message: 'Booking validation failed',
        issues,
      });
    }

    // Persist only the canonical (merged/deduped) selection shape.
    const selection = normalizeBookingSelection(payload.selection);

    // Always recalculate pricing server-side from active config
    const pricing = calculateBookingPrice(selection, config);
    const status =
      payload.paymentMethod === 'COUNTER_RESERVED' ? 'PENDING_COUNTER' : 'PAID';

    let lastUniqueError: unknown;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      // Replay: a previous (possibly concurrent) attempt with this key won.
      if (normalizedKey) {
        const replay = await this.findIdempotentBooking(normalizedKey, payloadHash);
        if (replay) {
          return replay;
        }
      }

      const confirmationCode = await this.generateUniqueConfirmationCode();
      const entity = this.bookingRepo.create({
        eventId: config.id,
        confirmationCode,
        receiptStorageKey: `receipts/${confirmationCode}.json`,
        ...(normalizedKey
          ? { idempotencyKey: normalizedKey, idempotencyPayloadHash: payloadHash }
          : {}),
        status,
        paymentMethod: payload.paymentMethod,
        payer: payload.payer,
        selection,
        pricing,
        notes: payload.notes?.trim() || undefined,
        checkedIn: false,
        checkedInAt: null,
      });

      let saved: BookingEntity;
      try {
        saved = await this.bookingRepo.save(entity);
      } catch (error) {
        if (!isUniqueViolation(error)) {
          throw error;
        }
        // Either the idempotency key or the confirmation code collided with
        // a concurrent insert. The next iteration replays by key if that
        // insert was ours, otherwise retries with a fresh confirmation code.
        lastUniqueError = error;
        continue;
      }

      // Persist receipt artifact in configurable storage (local folder or S3).
      // The deterministic key is already stored on the row (single insert);
      // a storage failure must not fail a booking that is persisted — the
      // receipt is regenerated from the record on read when missing.
      try {
        const receiptPayload = JSON.stringify(
          {
            festivalName: config.festivalName,
            confirmationCode: saved.confirmationCode,
            status: saved.status,
            paymentMethod: saved.paymentMethod,
            payer: saved.payer,
            pricing: saved.pricing,
            notes: saved.notes,
            issuedAt:
              saved.createdAt instanceof Date
                ? saved.createdAt.toISOString()
                : new Date(saved.createdAt).toISOString(),
            storageProvider: this.storageProvider.getProviderName(),
          },
          null,
          2,
        );
        await this.storageProvider.putObject(
          saved.receiptStorageKey ?? `receipts/${saved.confirmationCode}.json`,
          receiptPayload,
          'application/json',
        );
      } catch (error) {
        this.logger.error(
          `Failed to persist receipt artifact for booking ${saved.confirmationCode}`,
          error instanceof Error ? error.stack : String(error),
        );
      }

      return saved.toRecord();
    }

    throw new ConflictException(
      'Could not complete this booking due to a concurrent duplicate submission. Please retry.',
    );
  }

  /**
   * Returns the booking previously created under an idempotency key, or null
   * when the key is new. Throws 409 when the key is reused with a different
   * payload (the fingerprint doesn't match the original submission).
   */
  private async findIdempotentBooking(
    normalizedKey: string,
    payloadHash?: string,
  ): Promise<BookingRecord | null> {
    const existing = await this.bookingRepo.findOne({
      where: { idempotencyKey: normalizedKey },
    });
    if (!existing) {
      return null;
    }
    if (
      existing.idempotencyPayloadHash &&
      payloadHash &&
      existing.idempotencyPayloadHash !== payloadHash
    ) {
      throw new ConflictException(
        'This submission key was already used for a different booking. Review your details and submit again.',
      );
    }
    return existing.toRecord();
  }

  /** Stable fingerprint of a booking submission for idempotency binding. */
  private hashBookingPayload(payload: CreateBookingPayload): string {
    const rawPhone = payload.payer.phone?.trim() ?? '';
    const phoneDigits = rawPhone.replace(/\D/g, '');
    const canonical = {
      eventId: payload.eventId ?? '',
      payer: {
        fullName: payload.payer.fullName?.trim() ?? '',
        email: payload.payer.email?.trim().toLowerCase() ?? '',
        // Formatting-only phone differences (+1 415-… vs +1415…) must not
        // turn a legitimate retry into a 409.
        phone: rawPhone.startsWith('+') ? `+${phoneDigits}` : phoneDigits,
        age: payload.payer.age,
        preferredLocale: payload.payer.preferredLocale ?? '',
      },
      // Hash the canonical (merged/deduped) selection, sorted by id:
      // reordered days/products or split duplicate entries describe the
      // same purchase and must replay, so order must not affect the hash.
      selection: (() => {
        const normalized = normalizeBookingSelection(payload.selection);
        return {
          ...normalized,
          daySelections: [...normalized.daySelections].sort((a, b) =>
            a.dayId.localeCompare(b.dayId),
          ),
          productSelections: [...(normalized.productSelections ?? [])].sort((a, b) =>
            a.productId.localeCompare(b.productId),
          ),
        };
      })(),
      paymentMethod: payload.paymentMethod,
      notes: payload.notes?.trim() ?? '',
    };
    return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
  }

  /**
   * Accepts only well-formed idempotency keys; anything else is ignored so a
   * malformed header degrades to a plain (non-idempotent) create.
   */
  private normalizeIdempotencyKey(idempotencyKey?: string): string | undefined {
    const trimmed = idempotencyKey?.trim();
    if (!trimmed || !/^[A-Za-z0-9\-_]{8,64}$/.test(trimmed)) {
      return undefined;
    }
    return trimmed;
  }

  /**
   * Looks up a booking by its human-friendly confirmation code.
   *
   * @param confirmationCode Case-insensitive confirmation code (e.g., "GRB-8492A").
   */
  async findByConfirmationCode(confirmationCode: string): Promise<BookingRecord> {
    const normalized = confirmationCode.trim().toUpperCase();
    if (normalized.length > 24) {
      throw new NotFoundException('Booking not found');
    }
    const booking = await this.bookingRepo.findOne({
      where: { confirmationCode: normalized },
    });

    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    return booking.toRecord();
  }

  /**
   * Public lookup by confirmation code: same record minus internal fields
   * (`paidBy*` staff attribution, storage keys) that attendees never need.
   */
  async findPublicByConfirmationCode(
    confirmationCode: string,
  ): Promise<Omit<BookingRecord, 'paidByUserId' | 'paidByUsername' | 'paidByFullName' | 'receiptStorageKey'>> {
    const record = await this.findByConfirmationCode(confirmationCode);
    const {
      paidByUserId: _paidByUserId,
      paidByUsername: _paidByUsername,
      paidByFullName: _paidByFullName,
      receiptStorageKey: _receiptStorageKey,
      ...publicRecord
    } = record;
    return publicRecord;
  }

  /**
   * Retrieves the stored receipt JSON for a booking from the active storage provider.
   *
   * @param confirmationCode Booking confirmation code.
   */
  async getReceiptContent(confirmationCode: string): Promise<string> {
    const record = await this.findByConfirmationCode(confirmationCode);
    if (record.receiptStorageKey) {
      const content = await this.storageProvider.getObject(record.receiptStorageKey);
      if (content) {
        return content.toString('utf8');
      }
    }
    // No stored artifact (storage failure at create time, cleared volume):
    // regenerate from the booking record instead of dead-ending the payer.
    return JSON.stringify(record, null, 2);
  }

  /**
   * Generates a printable PDF receipt for a booking (download format).
   * Rendered from the booking record + event config; no stored artifact needed.
   */
  async getReceiptPdf(confirmationCode: string): Promise<Buffer> {
    const record = await this.findByConfirmationCode(confirmationCode);
    let festivalName = 'Temple Festival';
    try {
      const config = record.eventId
        ? await this.configService.getEventBySlugOrId(record.eventId)
        : await this.configService.getActiveConfig();
      festivalName = config.festivalName;
    } catch {
      // Fall through with the generic title for legacy/orphaned bookings.
    }

    const money = (amount: number) => `${amount.toFixed(2)} ${record.pricing.currency}`;
    const lines: PdfLine[] = [
      { text: festivalName, size: 18, bold: true },
      { text: 'Booking Confirmation', size: 13, bold: true },
      { text: '' },
      { text: `Confirmation Code: ${record.confirmationCode}`, size: 13, bold: true },
      { text: `Status: ${record.status}` },
      { text: `Payment Method: ${record.paymentMethod}` },
      {
        text: `Issued: ${record.createdAt ? new Date(record.createdAt).toISOString().replace('T', ' ').slice(0, 19) : ''}`,
      },
      { text: '' },
      { text: 'Guest Details', size: 12, bold: true },
      { text: `Name: ${record.payer.fullName}` },
      { text: `Email: ${record.payer.email}` },
      { text: `Phone: ${record.payer.phone}` },
      { text: `Age: ${record.payer.age}` },
    ];
    if (record.notes) {
      lines.push({ text: `Notes: ${record.notes}` });
    }
    lines.push({ text: '' }, { text: 'Items', size: 12, bold: true });
    for (const item of record.pricing.lineItems) {
      const label = item.productName ?? item.key;
      const daySuffix = item.dayLabel ? ` (${item.dayLabel})` : '';
      lines.push({
        text: `${label}${daySuffix}  x${item.quantity}  @ ${money(item.unitPrice)}  =  ${money(item.subtotal)}`,
      });
    }
    if (record.pricing.familyPassSavings > 0) {
      lines.push({
        text: `Family Pass savings: -${money(record.pricing.familyPassSavings)}`,
      });
    }
    lines.push(
      { text: '' },
      { text: `Total: ${money(record.pricing.totalAmount)}`, size: 14, bold: true },
      { text: '' },
      { text: 'All bookings are non-refundable.' },
      { text: 'Please show this confirmation code at the temple gate.' },
    );
    return generateTextPdf(lines);
  }

  /**
   * Generates a collision-free confirmation code prefixed with `GRB-`.
   */
  private async generateUniqueConfirmationCode(): Promise<string> {
    // 8 random bytes = 64 bits of entropy (16 hex chars): not enumerable,
    // unlike the historical 24-bit codes.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = `GRB-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
      const exists = await this.bookingRepo.exist({ where: { confirmationCode: code } });
      if (!exists) {
        return code;
      }
    }
    // Random (not timestamp) fallback: concurrent callers within the same
    // millisecond must not converge on the same code. Any residual collision
    // against the unique index is retried by the caller.
    return `GRB-${crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()}`;
  }
}
