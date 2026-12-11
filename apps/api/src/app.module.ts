import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Module } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { isProduction } from './common/secrets.util';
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
 * Liveness (`/health`, process only) and readiness (`/health/ready`, also
 * verifies database connectivity) probes for orchestration.
 */
@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  @Get()
  @ApiOperation({ summary: 'Liveness check (process only)' })
  getHealth(): { status: string; timestamp: string } {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness check (includes database ping)' })
  async getReadiness(): Promise<{ status: string; timestamp: string }> {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException({ status: 'error', message: 'Database unavailable' });
    }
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
      useFactory: (config: ConfigService) => {
        const password = config.get<string>('POSTGRES_PASSWORD');
        // Split-stack hosts (Neon/Render/Cloud SQL) provide one URL instead
        // of discrete POSTGRES_* vars. When DATABASE_URL is set it wins.
        const databaseUrl = config.get<string>('DATABASE_URL')?.trim();
        if (isProduction() && !password && !databaseUrl) {
          throw new Error(
            'POSTGRES_PASSWORD or DATABASE_URL must be set in production',
          );
        }
        const common = {
          entities: [FestivalConfigEntity, BookingEntity, StaffUserEntity],
          // Schema auto-sync is a development convenience only; production
          // must use reviewed migrations (see production-schema.sql). For a
          // FRESH production database, first boot can set DB_SYNCHRONIZE=true
          // once to create the schema, then remove it.
          synchronize:
            config.get<string>('DB_SYNCHRONIZE') === 'true'
              ? true
              : !isProduction(),
          extra: {
            max: Number(config.get<string>('DB_POOL_MAX', '10')) || 10,
            idleTimeoutMillis: 30_000,
            connectionTimeoutMillis: 10_000,
          },
        };
        if (databaseUrl) {
          // Managed Postgres (Neon pooled endpoint etc.) requires TLS.
          // Enabled explicitly via DB_SSL=true or sslmode=require in the URL.
          const sslRequired =
            config.get<string>('DB_SSL') === 'true' ||
            /sslmode=require/i.test(databaseUrl);
          // TypeORM re-derives SSL from the URL's sslmode param and would
          // override the option below, so strip it (and channel_binding,
          // which node-postgres does not implement) before handing over.
          let url = databaseUrl;
          try {
            const parsed = new URL(databaseUrl);
            parsed.searchParams.delete('sslmode');
            parsed.searchParams.delete('channel_binding');
            url = parsed.toString();
          } catch {
            url = databaseUrl;
          }
          return {
            type: 'postgres' as const,
            url,
            ssl: sslRequired ? { rejectUnauthorized: false } : false,
            ...common,
          };
        }
        return {
          type: 'postgres' as const,
          host: config.get<string>('POSTGRES_HOST', 'localhost'),
          port: Number(config.get<string>('POSTGRES_PORT', '5432')),
          username: config.get<string>('POSTGRES_USER', 'garba_user'),
          password: password ?? 'change_me_in_production',
          database: config.get<string>('POSTGRES_DB', 'garba_booking'),
          ...common,
        };
      },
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
