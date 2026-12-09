import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module';
import { FestivalConfigModule } from '../config/config.module';
import { VolunteersController } from './volunteers.controller';
import { VolunteersService } from './volunteers.service';

/**
 * Module providing door-list and check-in capabilities for temple volunteers.
 */
@Module({
  imports: [BookingsModule, FestivalConfigModule],
  controllers: [VolunteersController],
  providers: [VolunteersService],
})
export class VolunteersModule {}
