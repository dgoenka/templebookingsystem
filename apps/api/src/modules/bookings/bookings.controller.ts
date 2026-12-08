import { Body, Controller, Get, Header, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { BookingRecord, PricingBreakdown } from '@garba/shared';
import { BookingsService } from './bookings.service';
import { BookingSelectionDto, CreateBookingDto } from './dto/create-booking.dto';

/**
 * Controller for ticket price quoting, booking submission, and confirmation lookup.
 */
@ApiTags('Bookings')
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  /**
   * Calculates an itemized price quote without creating a booking.
   */
  @Post('quote')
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
  @ApiOperation({
    summary: 'Create booking and process simulated payment',
    description:
      'Validates payer age and selections, recalculates total server-side, saves booking to PostgreSQL, and stores receipt.',
  })
  @ApiResponse({ status: 201, description: 'Booking created and confirmed.' })
  @ApiResponse({ status: 400, description: 'Validation error (e.g., payer under minimum age).' })
  async createBooking(@Body() dto: CreateBookingDto): Promise<BookingRecord> {
    return this.bookingsService.createBooking(dto);
  }

  /**
   * Retrieves a booking by its confirmation code.
   */
  @Get(':confirmationCode')
  @ApiOperation({ summary: 'Get booking by confirmation code' })
  @ApiParam({ name: 'confirmationCode', example: 'GRB-A1B2C3' })
  @ApiResponse({ status: 200, description: 'Booking found.' })
  @ApiResponse({ status: 404, description: 'Booking not found.' })
  async getBooking(@Param('confirmationCode') confirmationCode: string): Promise<BookingRecord> {
    return this.bookingsService.findByConfirmationCode(confirmationCode);
  }

  /**
   * Downloads the stored receipt JSON artifact for a booking.
   */
  @Get(':confirmationCode/receipt')
  @Header('Content-Type', 'application/json')
  @ApiOperation({ summary: 'Download stored booking receipt' })
  @ApiParam({ name: 'confirmationCode', example: 'GRB-A1B2C3' })
  @ApiResponse({ status: 200, description: 'Stored receipt JSON returned.' })
  async getReceipt(@Param('confirmationCode') confirmationCode: string): Promise<string> {
    return this.bookingsService.getReceiptContent(confirmationCode);
  }
}
