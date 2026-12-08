import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  calculateBookingPrice,
  validateBookingPayload,
  type BookingRecord,
  type BookingSelectionInput,
  type CreateBookingPayload,
  type PricingBreakdown,
} from '@garba/shared';
import * as crypto from 'node:crypto';
import { FestivalConfigService } from '../config/config.service';
import { STORAGE_PROVIDER, type IStorageProvider } from '../storage/storage.interface';
import { BookingEntity } from './entities/booking.entity';

/**
 * Service handling booking price quotes, creation, simulated payment persistence,
 * and receipt artifact generation.
 */
@Injectable()
export class BookingsService {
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
   * @param selection Ticket and Dandiya selections.
   */
  async calculateQuote(selection: BookingSelectionInput): Promise<PricingBreakdown> {
    const config = await this.configService.getActiveConfig();
    return calculateBookingPrice(selection, config);
  }

  /**
   * Validates, prices, persists a booking, and writes a confirmation receipt
   * to the configured storage provider.
   *
   * @param payload Booking submission payload.
   */
  async createBooking(payload: CreateBookingPayload): Promise<BookingRecord> {
    const config = payload.eventId
      ? await this.configService.getEventBySlugOrId(payload.eventId)
      : await this.configService.getActiveConfig();
    const issues = validateBookingPayload(payload, config);

    if (issues.length > 0) {
      throw new BadRequestException({
        message: 'Booking validation failed',
        issues,
      });
    }

    // Always recalculate pricing server-side from active config
    const pricing = calculateBookingPrice(payload.selection, config);
    const confirmationCode = await this.generateUniqueConfirmationCode();

    const status =
      payload.paymentMethod === 'COUNTER_RESERVED' ? 'PENDING_COUNTER' : 'PAID';

    const entity = this.bookingRepo.create({
      eventId: config.id,
      confirmationCode,
      status,
      paymentMethod: payload.paymentMethod,
      payer: payload.payer,
      selection: payload.selection,
      pricing,
      notes: payload.notes?.trim() || undefined,
      checkedIn: false,
      checkedInAt: null,
    });

    const saved = await this.bookingRepo.save(entity);

    // Persist receipt artifact in configurable storage (local folder or S3)
    const receiptKey = `receipts/${saved.confirmationCode}.json`;
    const receiptPayload = JSON.stringify(
      {
        festivalName: config.festivalName,
        confirmationCode: saved.confirmationCode,
        status: saved.status,
        paymentMethod: saved.paymentMethod,
        payer: saved.payer,
        pricing: saved.pricing,
        notes: saved.notes,
        issuedAt: saved.createdAt.toISOString(),
        storageProvider: this.storageProvider.getProviderName(),
      },
      null,
      2,
    );

    await this.storageProvider.putObject(receiptKey, receiptPayload, 'application/json');
    saved.receiptStorageKey = receiptKey;
    const updated = await this.bookingRepo.save(saved);

    return updated.toRecord();
  }

  /**
   * Looks up a booking by its human-friendly confirmation code.
   *
   * @param confirmationCode Case-insensitive confirmation code (e.g., "GRB-8492A").
   */
  async findByConfirmationCode(confirmationCode: string): Promise<BookingRecord> {
    const normalized = confirmationCode.trim().toUpperCase();
    const booking = await this.bookingRepo.findOne({
      where: { confirmationCode: normalized },
    });

    if (!booking) {
      throw new NotFoundException(`Booking with code ${normalized} not found`);
    }

    return booking.toRecord();
  }

  /**
   * Retrieves the stored receipt JSON for a booking from the active storage provider.
   *
   * @param confirmationCode Booking confirmation code.
   */
  async getReceiptContent(confirmationCode: string): Promise<string> {
    const record = await this.findByConfirmationCode(confirmationCode);
    if (!record.receiptStorageKey) {
      throw new NotFoundException(`Receipt not generated for ${record.confirmationCode}`);
    }
    const content = await this.storageProvider.getObject(record.receiptStorageKey);
    if (!content) {
      // Fallback: regenerate from record if local storage was cleared
      return JSON.stringify(record, null, 2);
    }
    return content.toString('utf8');
  }

  /**
   * Generates a collision-free confirmation code prefixed with `GRB-`.
   */
  private async generateUniqueConfirmationCode(): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const token = crypto.randomBytes(3).toString('hex').toUpperCase();
      const code = `GRB-${token}`;
      const exists = await this.bookingRepo.exist({ where: { confirmationCode: code } });
      if (!exists) {
        return code;
      }
    }
    return `GRB-${Date.now().toString(36).toUpperCase()}`;
  }
}
