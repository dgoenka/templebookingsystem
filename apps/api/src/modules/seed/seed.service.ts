import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { calculateBookingPrice, type CreateBookingPayload } from '@garba/shared';
import { AuthService } from '../auth/auth.service';
import { FestivalConfigService } from '../config/config.service';
import { BookingEntity } from '../bookings/entities/booking.entity';

/**
 * Automatically initializes default configurable pricing/dates, staff accounts
 * (from environment variables), and realistic dummy bookings when the database is empty.
 */
@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    private readonly configService: FestivalConfigService,
    private readonly authService: AuthService,
    private readonly envConfig: ConfigService,
    @InjectRepository(BookingEntity)
    private readonly bookingRepo: Repository<BookingEntity>,
  ) {}

  /**
   * Lifecycle hook executed once the Nest application has bootstrapped.
   */
  async onApplicationBootstrap(): Promise<void> {
    const config = await this.configService.getActiveConfig();

    const adminPassword = this.envConfig.get<string>('SEED_ADMIN_PASSWORD');
    const adminEmail = this.envConfig.get<string>('SEED_ADMIN_EMAIL', 'admin@templeevents.local');
    if (adminPassword) {
      await this.authService.ensureStaffUser({
        email: adminEmail,
        legacyUsername: 'admin',
        fullName: 'Temple Festival Admin',
        password: adminPassword,
        role: 'ADMIN',
      });
    } else {
      this.logger.warn('SEED_ADMIN_PASSWORD not set; skipping default admin user seed.');
    }

    const volunteerPassword = this.envConfig.get<string>('SEED_VOLUNTEER_PASSWORD');
    const volunteerEmail = this.envConfig.get<string>(
      'SEED_VOLUNTEER_EMAIL',
      'volunteer@templeevents.local',
    );
    if (volunteerPassword) {
      await this.authService.ensureStaffUser({
        email: volunteerEmail,
        legacyUsername: 'volunteer',
        fullName: 'Door Check-In Volunteer',
        password: volunteerPassword,
        role: 'VOLUNTEER',
      });
    } else {
      this.logger.warn('SEED_VOLUNTEER_PASSWORD not set; skipping default volunteer user seed.');
    }

    const seniorVolunteerPassword =
      this.envConfig.get<string>('SEED_SENIOR_VOLUNTEER_PASSWORD') || volunteerPassword;
    const seniorVolunteerEmail = this.envConfig.get<string>(
      'SEED_SENIOR_VOLUNTEER_EMAIL',
      'senior.volunteer@templeevents.local',
    );
    if (seniorVolunteerPassword) {
      await this.authService.ensureStaffUser({
        email: seniorVolunteerEmail,
        legacyUsername: 'senior_volunteer',
        fullName: 'Senior Gate Lead',
        password: seniorVolunteerPassword,
        role: 'SENIOR_VOLUNTEER',
      });
    }
    const existingCount = await this.bookingRepo.count();
    if (existingCount > 0) {
      this.logger.log(`Database already contains ${existingCount} bookings; skipping seed.`);
      return;
    }

    const dummySamples: Array<{
      code: string;
      checkedIn: boolean;
      payload: CreateBookingPayload;
    }> = [
      {
        code: 'GRB-1001A',
        checkedIn: true,
        payload: {
          payer: {
            fullName: 'Priya & Rohan Shah',
            email: 'priya.shah@example.com',
            phone: '+1 555-201-8891',
            age: 36,
            preferredLocale: 'gu',
          },
          selection: {
            allDaysAdults: 0,
            allDaysChildren: 0,
            allDaysInfants: 0,
            daySelections: [
              { dayId: 'day-6', adults: 2, children: 2, infants: 1 },
              { dayId: 'day-7', adults: 2, children: 2, infants: 1 },
            ],
            dandiyaPairs: 4,
          },
          paymentMethod: 'CARD_SIMULATED',
          notes: 'Stroller parking needed near entrance',
        },
      },
      {
        code: 'GRB-1002B',
        checkedIn: true,
        payload: {
          payer: {
            fullName: 'Ananya Chatterjee',
            email: 'ananya.c@example.com',
            phone: '+1 555-349-1102',
            age: 29,
            preferredLocale: 'bn',
          },
          selection: {
            allDaysAdults: 2,
            allDaysChildren: 0,
            allDaysInfants: 0,
            daySelections: [],
            dandiyaPairs: 2,
          },
          paymentMethod: 'UPI_SIMULATED',
        },
      },
      {
        code: 'GRB-1003C',
        checkedIn: false,
        payload: {
          payer: {
            fullName: 'Vikramaditya Nair',
            email: 'vikram.nair@example.com',
            phone: '+1 555-482-7740',
            age: 42,
            preferredLocale: 'ml',
          },
          selection: {
            allDaysAdults: 1,
            allDaysChildren: 1,
            allDaysInfants: 0,
            daySelections: [{ dayId: 'day-8', adults: 2, children: 1, infants: 0 }],
            dandiyaPairs: 3,
          },
          paymentMethod: 'CARD_SIMULATED',
          notes: 'Grandparents joining on Ashtami night',
        },
      },
      {
        code: 'GRB-1004D',
        checkedIn: false,
        payload: {
          payer: {
            fullName: 'Karthik Subramanian',
            email: 'karthik.s@example.com',
            phone: '+1 555-619-3321',
            age: 31,
            preferredLocale: 'ta',
          },
          selection: {
            allDaysAdults: 0,
            allDaysChildren: 0,
            allDaysInfants: 0,
            daySelections: [{ dayId: 'day-1', adults: 3, children: 0, infants: 0 }],
            dandiyaPairs: 3,
          },
          paymentMethod: 'COUNTER_RESERVED',
          notes: 'Paying cash at temple counter on arrival',
        },
      },
      {
        code: 'GRB-1005E',
        checkedIn: false,
        payload: {
          payer: {
            fullName: 'Meera Deshmukh',
            email: 'meera.d@example.com',
            phone: '+1 555-774-9023',
            age: 26,
            preferredLocale: 'hi',
          },
          selection: {
            allDaysAdults: 1,
            allDaysChildren: 0,
            allDaysInfants: 1,
            daySelections: [],
            dandiyaPairs: 1,
          },
          paymentMethod: 'CARD_SIMULATED',
        },
      },
      {
        code: 'GRB-1006F',
        checkedIn: true,
        payload: {
          payer: {
            fullName: 'Siddharth Reddy',
            email: 'siddharth.r@example.com',
            phone: '+1 555-890-4512',
            age: 38,
            preferredLocale: 'te',
          },
          selection: {
            allDaysAdults: 0,
            allDaysChildren: 0,
            allDaysInfants: 0,
            daySelections: [{ dayId: 'day-9', adults: 4, children: 2, infants: 0 }],
            dandiyaPairs: 5,
          },
          paymentMethod: 'UPI_SIMULATED',
        },
      },
      {
        code: 'GRB-1007G',
        checkedIn: false,
        payload: {
          payer: {
            fullName: 'Deepa Kulkarni',
            email: 'deepa.k@example.com',
            phone: '+1 555-912-6678',
            age: 45,
            preferredLocale: 'kn',
          },
          selection: {
            allDaysAdults: 2,
            allDaysChildren: 2,
            allDaysInfants: 0,
            daySelections: [],
            dandiyaPairs: 4,
          },
          paymentMethod: 'CARD_SIMULATED',
        },
      },
    ];

    for (const sample of dummySamples) {
      const pricing = calculateBookingPrice(sample.payload.selection, config);
      const status =
        sample.payload.paymentMethod === 'COUNTER_RESERVED' ? 'PENDING_COUNTER' : 'PAID';

      const entity = this.bookingRepo.create({
        confirmationCode: sample.code,
        status,
        paymentMethod: sample.payload.paymentMethod,
        payer: sample.payload.payer,
        selection: sample.payload.selection,
        pricing,
        notes: sample.payload.notes,
        checkedIn: sample.checkedIn,
        checkedInAt: sample.checkedIn ? new Date() : null,
      });

      await this.bookingRepo.save(entity);
    }

    this.logger.log(`Seeded ${dummySamples.length} sample Garba bookings.`);
  }
}
