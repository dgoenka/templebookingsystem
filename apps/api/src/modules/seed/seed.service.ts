import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { calculateBookingPrice, type CreateBookingPayload } from '@garba/shared';
import { isUniqueViolation } from '../../common/pg-errors.util';
import { isProduction } from '../../common/secrets.util';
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
    try {
      await this.runSeeding();
    } catch (error) {
      // Seeding is best-effort: never crashloop the API process over it.
      this.logger.error(
        'Seeding failed; continuing startup',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async runSeeding(): Promise<void> {
    const config = await this.configService.getActiveConfig();

    // Dummy bookings/staff provisioning must never run in production unless
    // the operator explicitly opts in with SEED_ENABLED=true.
    const seedingEnabled =
      !isProduction() || this.envConfig.get<string>('SEED_ENABLED') === 'true';
    if (!seedingEnabled) {
      this.logger.warn(
        'NODE_ENV=production and SEED_ENABLED!=true: skipping staff/dummy-booking seeding',
      );
      return;
    }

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
    if (existingCount >= 25) {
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
            productSelections: [{ productId: 'product-primary', quantity: 4 }],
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
            productSelections: [{ productId: 'product-primary', quantity: 2 }],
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
            productSelections: [{ productId: 'product-primary', quantity: 3 }],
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
            productSelections: [{ productId: 'product-primary', quantity: 3 }],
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
            productSelections: [{ productId: 'product-primary', quantity: 1 }],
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
            productSelections: [{ productId: 'product-primary', quantity: 5 }],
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
            productSelections: [{ productId: 'product-primary', quantity: 4 }],
          },
          paymentMethod: 'CARD_SIMULATED',
        },
      },
    ];

    const extraSamples: Array<{
      code: string;
      checkedIn: boolean;
      payload: CreateBookingPayload;
    }> = [
      {
        code: 'GRB-2001H',
        checkedIn: false,
        payload: {
          payer: { fullName: 'Aarav Mehta', email: 'aarav.mehta@example.com', phone: '+1 555-301-1101', age: 29, preferredLocale: 'gu' },
          selection: { allDaysAdults: 2, allDaysChildren: 0, allDaysInfants: 0, daySelections: [], productSelections: [{ productId: 'product-primary', quantity: 2 }] },
          paymentMethod: 'CARD_SIMULATED',
        },
      },
      {
        code: 'GRB-2002J',
        checkedIn: true,
        payload: {
          payer: { fullName: 'Neha Sharma', email: 'neha.sharma@example.com', phone: '+1 555-302-1102', age: 34, preferredLocale: 'hi' },
          selection: { allDaysAdults: 0, allDaysChildren: 0, allDaysInfants: 0, daySelections: [{ dayId: 'day-1', adults: 2, children: 1, infants: 0 }], productSelections: [{ productId: 'product-primary', quantity: 3 }] },
          paymentMethod: 'UPI_SIMULATED',
        },
      },
      {
        code: 'GRB-2003K',
        checkedIn: false,
        payload: {
          payer: { fullName: 'Vikram Patel', email: 'vikram.patel@example.com', phone: '+1 555-303-1103', age: 41, preferredLocale: 'gu' },
          selection: { allDaysAdults: 0, allDaysChildren: 0, allDaysInfants: 0, daySelections: [{ dayId: 'day-2', adults: 3, children: 2, infants: 1 }], productSelections: [{ productId: 'product-primary', quantity: 4 }] },
          paymentMethod: 'COUNTER_RESERVED',
        },
      },
      {
        code: 'GRB-2004L',
        checkedIn: false,
        payload: {
          payer: { fullName: 'Kavita Iyer', email: 'kavita.iyer@example.com', phone: '+1 555-304-1104', age: 31, preferredLocale: 'ta' },
          selection: { allDaysAdults: 1, allDaysChildren: 1, allDaysInfants: 0, daySelections: [], productSelections: [{ productId: 'product-primary', quantity: 2 }] },
          paymentMethod: 'CARD_SIMULATED',
        },
      },
      {
        code: 'GRB-2005M',
        checkedIn: true,
        payload: {
          payer: { fullName: 'Arjun Nair', email: 'arjun.nair@example.com', phone: '+1 555-305-1105', age: 27, preferredLocale: 'ml' },
          selection: { allDaysAdults: 0, allDaysChildren: 0, allDaysInfants: 0, daySelections: [{ dayId: 'day-1', adults: 4, children: 0, infants: 0 }, { dayId: 'day-3', adults: 4, children: 0, infants: 0 }], productSelections: [{ productId: 'product-primary', quantity: 4 }] },
          paymentMethod: 'UPI_SIMULATED',
        },
      },
      {
        code: 'GRB-2006N',
        checkedIn: false,
        payload: {
          payer: { fullName: 'Ritu Agarwal', email: 'ritu.agarwal@example.com', phone: '+1 555-306-1106', age: 39, preferredLocale: 'hi' },
          selection: { allDaysAdults: 0, allDaysChildren: 0, allDaysInfants: 0, daySelections: [{ dayId: 'day-4', adults: 2, children: 2, infants: 0 }], productSelections: [] },
          paymentMethod: 'COUNTER_RESERVED',
        },
      },
      {
        code: 'GRB-2007P',
        checkedIn: false,
        payload: {
          payer: { fullName: 'Devansh Joshi', email: 'devansh.j@example.com', phone: '+1 555-307-1107', age: 24, preferredLocale: 'gu' },
          selection: { allDaysAdults: 1, allDaysChildren: 0, allDaysInfants: 0, daySelections: [], productSelections: [{ productId: 'product-primary', quantity: 1 }] },
          paymentMethod: 'CARD_SIMULATED',
        },
      },
      {
        code: 'GRB-2008Q',
        checkedIn: true,
        payload: {
          payer: { fullName: 'Meera Krishnan', email: 'meera.k@example.com', phone: '+1 555-308-1108', age: 44, preferredLocale: 'ta' },
          selection: { allDaysAdults: 0, allDaysChildren: 0, allDaysInfants: 0, daySelections: [{ dayId: 'day-5', adults: 2, children: 3, infants: 1 }], productSelections: [{ productId: 'product-primary', quantity: 5 }] },
          paymentMethod: 'CARD_SIMULATED',
        },
      },
      {
        code: 'GRB-2009R',
        checkedIn: false,
        payload: {
          payer: { fullName: 'Karan Malhotra', email: 'karan.m@example.com', phone: '+1 555-309-1109', age: 33, preferredLocale: 'hi' },
          selection: { allDaysAdults: 0, allDaysChildren: 0, allDaysInfants: 0, daySelections: [{ dayId: 'day-6', adults: 2, children: 0, infants: 0 }], productSelections: [{ productId: 'product-primary', quantity: 2 }] },
          paymentMethod: 'COUNTER_RESERVED',
        },
      },
      {
        code: 'GRB-2010S',
        checkedIn: false,
        payload: {
          payer: { fullName: 'Pooja Desai', email: 'pooja.desai@example.com', phone: '+1 555-310-1110', age: 37, preferredLocale: 'gu' },
          selection: { allDaysAdults: 3, allDaysChildren: 2, allDaysInfants: 0, daySelections: [], productSelections: [{ productId: 'product-primary', quantity: 5 }] },
          paymentMethod: 'UPI_SIMULATED',
        },
      },
      {
        code: 'GRB-2011T',
        checkedIn: true,
        payload: {
          payer: { fullName: 'Suresh Babu', email: 'suresh.babu@example.com', phone: '+1 555-311-1111', age: 52, preferredLocale: 'te' },
          selection: { allDaysAdults: 0, allDaysChildren: 0, allDaysInfants: 0, daySelections: [{ dayId: 'day-7', adults: 2, children: 1, infants: 0 }], productSelections: [{ productId: 'product-primary', quantity: 2 }] },
          paymentMethod: 'CARD_SIMULATED',
        },
      },
      {
        code: 'GRB-2012U',
        checkedIn: false,
        payload: {
          payer: { fullName: 'Ishita Banerjee', email: 'ishita.b@example.com', phone: '+1 555-312-1112', age: 26, preferredLocale: 'bn' },
          selection: { allDaysAdults: 0, allDaysChildren: 0, allDaysInfants: 0, daySelections: [{ dayId: 'day-8', adults: 5, children: 0, infants: 0 }], productSelections: [{ productId: 'product-primary', quantity: 5 }] },
          paymentMethod: 'UPI_SIMULATED',
        },
      },
      {
        code: 'GRB-2013V',
        checkedIn: false,
        payload: {
          payer: { fullName: 'Manish Tiwari', email: 'manish.t@example.com', phone: '+1 555-313-1113', age: 40, preferredLocale: 'hi' },
          selection: { allDaysAdults: 0, allDaysChildren: 0, allDaysInfants: 0, daySelections: [{ dayId: 'day-9', adults: 2, children: 2, infants: 1 }], productSelections: [{ productId: 'product-primary', quantity: 3 }] },
          paymentMethod: 'COUNTER_RESERVED',
        },
      },
      {
        code: 'GRB-2014W',
        checkedIn: true,
        payload: {
          payer: { fullName: 'Nandini Rao', email: 'nandini.rao@example.com', phone: '+1 555-314-1114', age: 35, preferredLocale: 'kn' },
          selection: { allDaysAdults: 2, allDaysChildren: 1, allDaysInfants: 1, daySelections: [], productSelections: [{ productId: 'product-primary', quantity: 3 }] },
          paymentMethod: 'CARD_SIMULATED',
        },
      },
      {
        code: 'GRB-2015X',
        checkedIn: false,
        payload: {
          payer: { fullName: 'Harshvardhan Trivedi', email: 'harsh.t@example.com', phone: '+1 555-315-1115', age: 47, preferredLocale: 'gu' },
          selection: { allDaysAdults: 0, allDaysChildren: 0, allDaysInfants: 0, daySelections: [{ dayId: 'day-1', adults: 1, children: 1, infants: 0 }, { dayId: 'day-2', adults: 1, children: 1, infants: 0 }], productSelections: [{ productId: 'product-primary', quantity: 2 }] },
          paymentMethod: 'CARD_SIMULATED',
        },
      },
      {
        code: 'GRB-2016Y',
        checkedIn: false,
        payload: {
          payer: { fullName: 'Shruti Gokhale', email: 'shruti.g@example.com', phone: '+1 555-316-1116', age: 30, preferredLocale: 'en' },
          selection: { allDaysAdults: 0, allDaysChildren: 0, allDaysInfants: 0, daySelections: [{ dayId: 'day-5', adults: 3, children: 1, infants: 0 }], productSelections: [{ productId: 'product-primary', quantity: 4 }] },
          paymentMethod: 'UPI_SIMULATED',
        },
      },
      {
        code: 'GRB-2017Z',
        checkedIn: false,
        payload: {
          payer: { fullName: 'Gaurav Bansal', email: 'gaurav.b@example.com', phone: '+1 555-317-1117', age: 32, preferredLocale: 'hi' },
          selection: { allDaysAdults: 1, allDaysChildren: 2, allDaysInfants: 0, daySelections: [], productSelections: [{ productId: 'product-primary', quantity: 2 }] },
          paymentMethod: 'COUNTER_RESERVED',
        },
      },
      {
        code: 'GRB-2018A',
        checkedIn: true,
        payload: {
          payer: { fullName: 'Lakshmi Menon', email: 'lakshmi.m@example.com', phone: '+1 555-318-1118', age: 49, preferredLocale: 'ml' },
          selection: { allDaysAdults: 0, allDaysChildren: 0, allDaysInfants: 0, daySelections: [{ dayId: 'day-3', adults: 2, children: 0, infants: 0 }], productSelections: [{ productId: 'product-primary', quantity: 2 }] },
          paymentMethod: 'CARD_SIMULATED',
        },
      },
      {
        code: 'GRB-2019B',
        checkedIn: false,
        payload: {
          payer: { fullName: 'Tanvi Bhatt', email: 'tanvi.bhatt@example.com', phone: '+1 555-319-1119', age: 25, preferredLocale: 'gu' },
          selection: { allDaysAdults: 2, allDaysChildren: 0, allDaysInfants: 0, daySelections: [], productSelections: [{ productId: 'product-primary', quantity: 2 }] },
          paymentMethod: 'UPI_SIMULATED',
        },
      },
      {
        code: 'GRB-2020C',
        checkedIn: false,
        payload: {
          payer: { fullName: 'Raghavendra Kulkarni', email: 'raghav.k@example.com', phone: '+1 555-320-1120', age: 55, preferredLocale: 'kn' },
          selection: { allDaysAdults: 0, allDaysChildren: 0, allDaysInfants: 0, daySelections: [{ dayId: 'day-6', adults: 4, children: 2, infants: 1 }], productSelections: [{ productId: 'product-primary', quantity: 6 }] },
          paymentMethod: 'CARD_SIMULATED',
        },
      },
    ];

    let seededCount = 0;
    for (const sample of [...dummySamples, ...extraSamples]) {
      const exists = await this.bookingRepo.exist({ where: { confirmationCode: sample.code } });
      if (exists) continue;
      const pricing = calculateBookingPrice(sample.payload.selection, config);
      const status =
        sample.payload.paymentMethod === 'COUNTER_RESERVED' ? 'PENDING_COUNTER' : 'PAID';

      const entity = this.bookingRepo.create({
        eventId: config.id,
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

      try {
        await this.bookingRepo.save(entity);
      } catch (error) {
        // Another replica seeded the same fixed code first.
        if (isUniqueViolation(error)) continue;
        throw error;
      }
      seededCount += 1;
    }

    this.logger.log(`Seeded ${seededCount} sample Garba bookings.`);
  }
}
