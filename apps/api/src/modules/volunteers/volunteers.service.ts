import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import {
  getEventProducts,
  getLatestOpenedDay,
  getOrderedProductQuantity,
  type BookingRecord,
  type PaginatedVolunteerBookings,
  type SortDirection,
  type StaffUserProfile,
  type VolunteerDashboardStats,
  type VolunteerSortField,
} from '@garba/shared';
import { BookingEntity } from '../bookings/entities/booking.entity';
import { FestivalConfigService } from '../config/config.service';

/**
 * Filter parameters for the volunteer door check-in list.
 */
export interface VolunteerBookingFilter {
  search?: string;
  status?: string;
  checkedIn?: string;
  dayId?: string;
  page?: number;
  limit?: number;
  sortBy?: VolunteerSortField;
  sortOrder?: SortDirection;
}

/** SQL-safe integer extraction from a jsonb text path (legacy rows tolerated). */
function safeIntExpr(path: string): string {
  return `(CASE WHEN ${path} ~ '^-?[0-9]+$' THEN (${path})::int ELSE 0 END)`;
}

const MONEY_EXPR = `(CASE WHEN "b"."pricing"->>'totalAmount' ~ '^-?[0-9]+(\\.[0-9]+)?$' THEN ("b"."pricing"->>'totalAmount')::numeric ELSE 0 END)`;

/** Escapes LIKE wildcards in user search text. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * Service powering the temple door volunteer dashboard:
 * searching paid bookings, checking attendees in/out, and viewing live headcount stats.
 *
 * Listing/stats run as SQL (filters, ordering, pagination, aggregates are
 * pushed to Postgres with indexes) instead of loading the whole table.
 * Mutations run in a transaction under a pessimistic row lock so concurrent
 * gate actions on the same booking can't lose each other's JSONB updates.
 */
@Injectable()
export class VolunteersService {
  constructor(
    @InjectRepository(BookingEntity)
    private readonly bookingRepo: Repository<BookingEntity>,
    private readonly configService: FestivalConfigService,
  ) {}

  /**
   * Lists bookings with optional search, status, day filters, sorting, and pagination.
   */
  async listBookings(filter: VolunteerBookingFilter): Promise<PaginatedVolunteerBookings> {
    const limit = Math.max(1, Math.min(100, Math.floor(filter.limit || 10)));
    const page = Math.max(1, Math.floor(filter.page || 1));

    const qb = this.bookingRepo.createQueryBuilder('b');

    if (filter.status && filter.status !== 'ALL') {
      qb.andWhere('b.status = :status', { status: filter.status });
    }
    if (filter.checkedIn === 'true') {
      qb.andWhere('b.checkedIn = :checkedIn', { checkedIn: true });
    } else if (filter.checkedIn === 'false') {
      qb.andWhere('b.checkedIn = :checkedIn', { checkedIn: false });
    }
    if (filter.dayId && filter.dayId !== 'ALL') {
      const allDaysTotal = [
        safeIntExpr(`"b"."selection"->>'allDaysAdults'`),
        safeIntExpr(`"b"."selection"->>'allDaysChildren'`),
        safeIntExpr(`"b"."selection"->>'allDaysInfants'`),
      ].join(' + ');
      qb.andWhere(
        `(
          ${allDaysTotal} > 0
          OR EXISTS (
            SELECT 1
            FROM jsonb_array_elements(COALESCE("b"."selection"->'daySelections', '[]'::jsonb)) AS d
            WHERE d->>'dayId' = :dayId
              AND ${safeIntExpr(`d->>'adults'`)} + ${safeIntExpr(`d->>'children'`)} + ${safeIntExpr(`d->>'infants'`)} > 0
          )
        )`,
        { dayId: filter.dayId },
      );
    }

    const search = filter.search?.trim();
    if (search) {
      const pattern = `%${escapeLike(search)}%`;
      qb.andWhere(
        `(
          "b"."confirmationCode" ILIKE :search ESCAPE '\\'
          OR "b"."payer"->>'fullName' ILIKE :search ESCAPE '\\'
          OR "b"."payer"->>'email' ILIKE :search ESCAPE '\\'
          OR "b"."payer"->>'phone' ILIKE :search ESCAPE '\\'
        )`,
        { search: pattern },
      );
    }

    const sortBy: VolunteerSortField = filter.sortBy ?? 'createdAt';
    const direction: 'ASC' | 'DESC' = filter.sortOrder === 'asc' ? 'ASC' : 'DESC';
    const sortExpr =
      sortBy === 'confirmationCode'
        ? `"b"."confirmationCode"`
        : sortBy === 'payerName'
          ? `"b"."payer"->>'fullName'`
          : sortBy === 'totalAmount'
            ? MONEY_EXPR
            : sortBy === 'status'
              ? `"b"."status"`
              : `"b"."createdAt"`;
    qb.orderBy(sortExpr, direction).addOrderBy(`"b"."createdAt"`, 'DESC');

    qb.skip((page - 1) * limit).take(limit);
    const [entities, total] = await qb.getManyAndCount();
    const totalPages = Math.max(1, Math.ceil(total / limit));

    return {
      items: entities.map((entity) => entity.toRecord()),
      total,
      page: Math.min(page, totalPages),
      limit,
    };
  }

  /**
   * Loads a booking under a pessimistic write lock inside a transaction so
   * concurrent gate actions serialize instead of clobbering each other.
   */
  private async withLockedBooking<T>(
    bookingId: string,
    work: (booking: BookingEntity, manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    return this.bookingRepo.manager.transaction(async (manager) => {
      const booking = await manager.findOne(BookingEntity, {
        where: { id: bookingId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!booking) {
        throw new NotFoundException('Booking not found');
      }
      return work(booking, manager);
    });
  }

  /**
   * Toggles or sets the door check-in status for a booking.
   *
   * @param bookingId UUID of the booking.
   * @param checkedIn Desired check-in state.
   */
  async setCheckInStatus(
    bookingId: string,
    checkedIn: boolean,
    dayId?: string,
  ): Promise<BookingRecord> {
    return this.withLockedBooking(bookingId, async (booking, manager) => {
      if (checkedIn && booking.status !== 'PAID') {
        throw new BadRequestException('Booking must be marked Paid before check-in');
      }

      const eventConfig = booking.eventId
        ? await this.configService.getEventBySlugOrId(booking.eventId)
        : await this.configService.getActiveConfig();
      const festivalDays = eventConfig.festivalDays ?? [];

      let resolvedDayId = dayId?.trim() || undefined;
      if (dayId !== undefined && dayId.trim() === '') {
        throw new BadRequestException('dayId must not be empty');
      }

      if (resolvedDayId) {
        // The supplied day must exist on this event; opening check-in is
        // additionally restricted to active days the gate has opened.
        const day = festivalDays.find((d) => d && d.id === resolvedDayId);
        if (!day) {
          throw new BadRequestException('Unknown festival day for this event');
        }
        if (checkedIn && (!day.isActive || !day.isOpenForCheckIn)) {
          throw new BadRequestException('Check-in is not open for this day');
        }
      } else {
        resolvedDayId = getLatestOpenedDay(festivalDays)?.id;
      }

      const selection = booking.selection ?? {
        allDaysAdults: 0,
        allDaysChildren: 0,
        allDaysInfants: 0,
        daySelections: [],
        dandiyaPairs: 0,
      };

      if (resolvedDayId) {
        const hasAllDays =
          (selection.allDaysAdults ?? 0) +
            (selection.allDaysChildren ?? 0) +
            (selection.allDaysInfants ?? 0) >
          0;
        const hasDay = (selection.daySelections ?? []).some(
          (d) => d && d.dayId === resolvedDayId && (d.adults ?? 0) + (d.children ?? 0) + (d.infants ?? 0) > 0,
        );
        if (checkedIn && !hasAllDays && !hasDay) {
          throw new BadRequestException('No ticket for the selected day');
        }
        const nextDays = new Set(booking.checkedInDays ?? []);
        if (checkedIn) {
          nextDays.add(resolvedDayId);
        } else {
          nextDays.delete(resolvedDayId);
        }
        booking.checkedInDays = [...nextDays];
        booking.checkedIn = booking.checkedInDays.length > 0;
      } else if (checkedIn) {
        throw new BadRequestException('No festival day is currently open for check-in');
      } else {
        booking.checkedIn = false;
      }

      booking.checkedInAt = booking.checkedIn ? new Date() : null;
      const saved = await manager.save(booking);
      return saved.toRecord();
    });
  }

  /**
   * Updates the delivered quantity for an ordered event product at the gate.
   * Enforces `0 <= deliveredQuantity <= orderedQuantity`, that the product
   * exists on the event (legacy dandiya fallback aside), and that gate
   * distribution is open for it before handing anything out.
   */
  async setProductDistributed(
    bookingId: string,
    productId: string,
    deliveredQuantity?: number,
    distributed?: boolean,
  ): Promise<BookingRecord> {
    if (deliveredQuantity !== undefined && distributed !== undefined) {
      throw new BadRequestException(
        'Provide either deliveredQuantity or distributed, not both',
      );
    }

    return this.withLockedBooking(bookingId, async (booking, manager) => {
      const eventConfig = booking.eventId
        ? await this.configService.getEventBySlugOrId(booking.eventId)
        : await this.configService.getActiveConfig();
      const eventProducts = getEventProducts(eventConfig);
      const product = eventProducts.find((p) => p && p.id === productId);
      const isLegacyDandiyaFallback =
        !product && productId === 'product-dandiya';
      if (!product && !isLegacyDandiyaFallback) {
        throw new BadRequestException('Unknown product for this event');
      }

      const selection = booking.selection ?? {
        allDaysAdults: 0,
        allDaysChildren: 0,
        allDaysInfants: 0,
        daySelections: [],
        dandiyaPairs: 0,
      };
      const orderedQty = getOrderedProductQuantity(selection, productId, eventConfig);

      if (orderedQty <= 0) {
        throw new BadRequestException(
          'This booking has no ordered quantity for the selected product',
        );
      }

      const nextQty =
        typeof deliveredQuantity === 'number'
          ? Math.floor(deliveredQuantity)
          : distributed
            ? orderedQty
            : 0;

      if (nextQty > 0 && booking.status !== 'PAID') {
        throw new BadRequestException(
          'Booking must be marked Paid before distributing products',
        );
      }
      if (nextQty > 0 && product && product.isOpenForDistribution !== true) {
        throw new BadRequestException('Distribution is not open for this product');
      }
      if (nextQty < 0 || nextQty > orderedQty) {
        throw new BadRequestException(
          `Delivered quantity (${nextQty}) must be between 0 and ${orderedQty}`,
        );
      }

      booking.deliveredProductQuantities = {
        ...(booking.deliveredProductQuantities ?? {}),
        [productId]: nextQty,
      };

      const nextProducts = new Set(booking.distributedProductIds ?? []);
      if (nextQty >= orderedQty) {
        nextProducts.add(productId);
      } else {
        nextProducts.delete(productId);
      }
      booking.distributedProductIds = [...nextProducts];

      const saved = await manager.save(booking);
      return saved.toRecord();
    });
  }

  /**
   * Marks a counter-reserved or pending booking as PAID at the temple gate,
   * recording the selected payment mode and (for cash) the staff user who collected it.
   * Idempotent under the row lock: the first PAID transition wins.
   */
  async markPaid(
    bookingId: string,
    paymentMethod: 'CASH' | 'CARD_SIMULATED' | 'UPI_SIMULATED' = 'CASH',
    staffUser?: StaffUserProfile,
  ): Promise<BookingRecord> {
    return this.withLockedBooking(bookingId, async (booking, manager) => {
      if (booking.status !== 'PAID') {
        booking.status = 'PAID';
        booking.paymentMethod = paymentMethod;
        booking.paidAt = new Date();
        if (paymentMethod === 'CASH' && staffUser) {
          booking.paidByUserId = staffUser.id;
          booking.paidByUsername = staffUser.username;
          booking.paidByFullName = staffUser.fullName;
        } else {
          booking.paidByUserId = null;
          booking.paidByUsername = null;
          booking.paidByFullName = null;
        }
        const saved = await manager.save(booking);
        return saved.toRecord();
      }
      return booking.toRecord();
    });
  }

  /**
   * Computes aggregate door & revenue statistics for volunteers in SQL.
   */
  async getDashboardStats(): Promise<VolunteerDashboardStats> {
    const dandiyaExpr = safeIntExpr(`"b"."selection"->>'dandiyaPairs'`);
    const allDaysExpr = `${safeIntExpr(`"b"."selection"->>'allDaysAdults'`)} + ${safeIntExpr(`"b"."selection"->>'allDaysChildren'`)}`;
    const row = await this.bookingRepo
      .createQueryBuilder('b')
      .select('COUNT(*)', 'totalBookings')
      .addSelect(`COUNT(*) FILTER (WHERE "b"."status" = 'PAID')`, 'paidBookings')
      .addSelect(`COUNT(*) FILTER (WHERE "b"."checkedIn" = true)`, 'checkedInBookings')
      .addSelect(
        `COALESCE(SUM(CASE WHEN "b"."status" = 'PAID' THEN ${MONEY_EXPR} ELSE 0 END), 0)`,
        'totalRevenue',
      )
      .addSelect(`COALESCE(SUM(${dandiyaExpr}), 0)`, 'totalDandiyaPairs')
      .addSelect(`COALESCE(SUM(${allDaysExpr}), 0)`, 'totalAllDaysPasses')
      .getRawOne<{
        totalBookings: string;
        paidBookings: string;
        checkedInBookings: string;
        totalRevenue: string;
        totalDandiyaPairs: string;
        totalAllDaysPasses: string;
      }>();

    return {
      totalBookings: Number(row?.totalBookings ?? 0),
      paidBookings: Number(row?.paidBookings ?? 0),
      checkedInBookings: Number(row?.checkedInBookings ?? 0),
      totalRevenue: Math.round((Number(row?.totalRevenue ?? 0) + Number.EPSILON) * 100) / 100,
      totalDandiyaPairs: Number(row?.totalDandiyaPairs ?? 0),
      totalAllDaysPasses: Number(row?.totalAllDaysPasses ?? 0),
    };
  }
}
