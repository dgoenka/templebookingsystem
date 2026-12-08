import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module';
import { FestivalConfigModule } from '../config/config.module';
import { SeedService } from './seed.service';

/**
 * Module that seeds initial configurable festival settings and sample bookings.
 */
@Module({
  imports: [FestivalConfigModule, BookingsModule],
  providers: [SeedService],
})
export class SeedModule {}
