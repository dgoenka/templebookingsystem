import { Controller, Get } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Module } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './modules/auth/auth.module';
import { StaffUserEntity } from './modules/auth/entities/staff-user.entity';
import { BookingsModule } from './modules/bookings/bookings.module';
import { FestivalConfigModule } from './modules/config/config.module';
import { FestivalConfigEntity } from './modules/config/entities/festival-config.entity';
import { BookingEntity } from './modules/bookings/entities/booking.entity';
import { MailModule } from './modules/mail/mail.module';
import { SeedModule } from './modules/seed/seed.module';
import { StorageModule } from './modules/storage/storage.module';
import { VolunteersModule } from './modules/volunteers/volunteers.module';

/**
 * Lightweight health-check controller for container orchestration and uptime probes.
 */
@ApiTags('Health')
@Controller('health')
export class HealthController {
  @Get()
  @ApiOperation({ summary: 'Check API readiness' })
  getHealth(): { status: string; timestamp: string } {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }
}

/**
 * Root NestJS application module wiring PostgreSQL, Storage, Config, Bookings,
 * Volunteers, and Seed modules.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['../../.env', '.env'] }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('POSTGRES_HOST', 'localhost'),
        port: Number(config.get<string>('POSTGRES_PORT', '5432')),
        username: config.get<string>('POSTGRES_USER', 'garba_user'),
        password: config.get<string>('POSTGRES_PASSWORD', 'change_me_in_production'),
        database: config.get<string>('POSTGRES_DB', 'garba_booking'),
        entities: [FestivalConfigEntity, BookingEntity, StaffUserEntity],
        synchronize: true,
      }),
    }),
    AuthModule,
    MailModule,
    StorageModule,
    FestivalConfigModule,
    BookingsModule,
    VolunteersModule,
    SeedModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
