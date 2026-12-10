import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FestivalConfigModule } from '../config/config.module';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { WalletService } from './wallet.service';
import { BookingEntity } from './entities/booking.entity';

/**
 * Module handling Garba festival ticket quoting, booking creation, and receipts.
 */
@Module({
  imports: [TypeOrmModule.forFeature([BookingEntity]), FestivalConfigModule],
  controllers: [BookingsController],
  providers: [BookingsService, WalletService],
  exports: [BookingsService, TypeOrmModule],
})
export class BookingsModule {}
