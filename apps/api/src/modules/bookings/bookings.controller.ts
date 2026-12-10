import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { BookingRecord, PricingBreakdown } from '@garba/shared';
import { RateLimit } from '../../common/rate-limit.decorator';
import { BookingsService } from './bookings.service';
import { WalletService } from './wallet.service';
import { BookingSelectionDto, CreateBookingDto } from './dto/create-booking.dto';

/**
 * Controller for ticket price quoting, booking submission, and confirmation lookup.
 */
@ApiTags('Bookings')
@Controller('bookings')
export class BookingsController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly walletService: WalletService,
  ) {}

  /**
   * Calculates an itemized price quote without creating a booking.
   */
  @Post('quote')
  @RateLimit({ limit: 180, windowMs: 60_000 })
  @ApiOperation({
    summary: 'Calculate live booking quote',
    description:
      'Computes itemized pricing including automatic Family Pass bundling using active festival config.',
  })
  @ApiResponse({ status: 201, description: 'Itemized pricing breakdown returned.' })
  async getQuote(@Body() selection: BookingSelectionDto): Promise<PricingBreakdown> {
    return this.bookingsService.calculateQuote(selection);
  }

  /**
   * Creates a new booking, simulates payment, and generates a stored receipt.
   */
  @Post()
  @RateLimit({ limit: 120, windowMs: 60_000 })
  @ApiOperation({
    summary: 'Create booking and process simulated payment',
    description:
      'Validates payer age and selections, recalculates total server-side, saves booking to PostgreSQL, and stores receipt.',
  })
  @ApiResponse({ status: 201, description: 'Booking created and confirmed.' })
  @ApiResponse({ status: 400, description: 'Validation error (e.g., payer under minimum age).' })
  async createBooking(
    @Body() dto: CreateBookingDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<BookingRecord> {
    // Retries/double-submits carrying the same Idempotency-Key return the
    // booking created by the first attempt instead of a duplicate.
    return this.bookingsService.createBooking(dto, idempotencyKey);
  }

  /**
   * Retrieves a booking by its confirmation code.
   */
  @Get(':confirmationCode')
  @RateLimit({ limit: 60, windowMs: 60_000 })
  @ApiOperation({ summary: 'Get booking by confirmation code' })
  @ApiParam({ name: 'confirmationCode', example: 'GRB-A1B2C3' })
  @ApiResponse({ status: 200, description: 'Booking found.' })
  @ApiResponse({ status: 404, description: 'Booking not found.' })
  async getBooking(
    @Param('confirmationCode') confirmationCode: string,
  ): Promise<
    Omit<BookingRecord, 'paidByUserId' | 'paidByUsername' | 'paidByFullName' | 'receiptStorageKey'>
  > {
    // Public endpoint: never leak internal staff attribution or storage keys.
    return this.bookingsService.findPublicByConfirmationCode(confirmationCode);
  }

  /**
   * Downloads the booking receipt: JSON by default, PDF with `?format=pdf`.
   */
  @Get(':confirmationCode/receipt')
  @RateLimit({ limit: 60, windowMs: 60_000 })
  @ApiOperation({ summary: 'Download booking receipt (JSON or PDF)' })
  @ApiParam({ name: 'confirmationCode', example: 'GRB-A1B2C3' })
  @ApiResponse({ status: 200, description: 'Stored receipt JSON or generated PDF returned.' })
  async getReceipt(
    @Param('confirmationCode') confirmationCode: string,
    @Query('format') format: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string | StreamableFile> {
    if (format === 'pdf') {
      const pdf = await this.bookingsService.getReceiptPdf(confirmationCode);
      return new StreamableFile(pdf, {
        type: 'application/pdf',
        disposition: `attachment; filename="receipt-${confirmationCode.toUpperCase()}.pdf"`,
      });
    }
    res.setHeader('Content-Type', 'application/json');
    return this.bookingsService.getReceiptContent(confirmationCode);
  }

  /**
   * Downloads an Apple Wallet pass (.pkpass). Requires Apple pass
   * certificates to be configured server-side (501 otherwise).
   */
  @Get(':confirmationCode/wallet/apple')
  @RateLimit({ limit: 20, windowMs: 60_000 })
  @ApiOperation({ summary: 'Download Apple Wallet pass (.pkpass)' })
  @ApiParam({ name: 'confirmationCode', example: 'GRB-A1B2C3' })
  @ApiResponse({ status: 200, description: 'Signed .pkpass bundle.' })
  @ApiResponse({ status: 501, description: 'Apple Wallet not configured on this server.' })
  async getAppleWalletPass(
    @Param('confirmationCode') confirmationCode: string,
  ): Promise<StreamableFile> {
    const pass = await this.walletService.getApplePass(confirmationCode);
    return new StreamableFile(pass, {
      type: 'application/vnd.apple.pkpass',
      disposition: `attachment; filename="pass-${confirmationCode.toUpperCase()}.pkpass"`,
    });
  }

  /**
   * Returns a Google Wallet "Save to Google Wallet" URL for the booking.
   * Requires Google Wallet service-account credentials (501 otherwise).
   */
  @Get(':confirmationCode/wallet/google')
  @RateLimit({ limit: 20, windowMs: 60_000 })
  @ApiOperation({ summary: 'Get Google Wallet save URL' })
  @ApiParam({ name: 'confirmationCode', example: 'GRB-A1B2C3' })
  @ApiResponse({ status: 200, description: 'Save-to-Google-Wallet URL.' })
  @ApiResponse({ status: 501, description: 'Google Wallet not configured on this server.' })
  async getGoogleWallet(
    @Param('confirmationCode') confirmationCode: string,
  ): Promise<{ saveUrl: string }> {
    return this.walletService.getGoogleWalletSaveUrl(confirmationCode);
  }
}
