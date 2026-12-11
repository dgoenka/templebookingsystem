import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import {
  getEventProducts,
  getLatestOpenedDay,
  getOrderedProductQuantity,
  mergeDaySelections,
  type BookingRecord,
  type DayCheckInQuantities,
  type DashboardOverview,
  type EventDashboardStats,
  type EventProductStats,
  type PaginatedVolunteerBookings,
  type SortDirection,
  type StaffUserProfile,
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
    quantities?: Partial<DayCheckInQuantities>,
  ): Promise<BookingRecord> {
    return this.withLockedBooking(bookingId, async (booking, manager) => {
      const eventConfig = booking.eventId
        ? await this.configService.getEventBySlugOrId(booking.eventId)
        : await this.configService.getActiveConfig();
      const festivalDays = eventConfig.festivalDays ?? [];

      let resolvedDayId = dayId?.trim() || undefined;
      if (dayId !== undefined && dayId.trim() === '') {
        throw new BadRequestException('dayId must not be empty');
      }

      let resolvedDay = resolvedDayId
        ? festivalDays.find((d) => d && d.id === resolvedDayId)
        : undefined;
      if (resolvedDayId && !resolvedDay) {
        throw new BadRequestException('Unknown festival day for this event');
      }
      if (!resolvedDayId) {
        // Implicit resolution must never pick an inactive day that was
        // left flagged open; the explicit-dayId path already refuses those.
        resolvedDay = getLatestOpenedDay(festivalDays.filter((d) => d && d.isActive));
        resolvedDayId = resolvedDay?.id;
      }

      const selection = booking.selection ?? {
        allDaysAdults: 0,
        allDaysChildren: 0,
        allDaysInfants: 0,
        daySelections: [],
      };

      if (quantities !== undefined) {
        // Partial check-in: absolute per-category counts for one day, each
        // capped at that day's booked entitlement (all-days passes count
        // toward every day; specific-night counts only toward their day).
        // Increases require a PAID booking and an open, active day;
        // decreases/corrections (incl. zeroing a day) are always allowed,
        // mirroring product delivery.
        if (!resolvedDayId || !resolvedDay) {
          throw new BadRequestException('No festival day is currently open for check-in');
        }
        const entitlement = this.getDayEntitlement(selection, eventConfig, resolvedDayId);
        const current = this.resolveDayQuantities(booking, resolvedDayId, entitlement);
        const next = { ...current };
        for (const category of ['adults', 'children', 'infants'] as const) {
          const raw = quantities[category];
          if (raw === undefined) continue;
          const value = Math.floor(raw);
          if (!Number.isFinite(value) || value < 0) {
            throw new BadRequestException(
              `Checked-in ${category} must be a non-negative whole number`,
            );
          }
          if (value > entitlement[category]) {
            throw new BadRequestException(
              `Cannot check in more ${category} than booked for this day (max ${entitlement[category]})`,
            );
          }
          next[category] = value;
        }
        const increasing = (['adults', 'children', 'infants'] as const).some(
          (c) => next[c] > current[c],
        );
        if (increasing) {
          if (booking.status !== 'PAID') {
            throw new BadRequestException('Booking must be marked Paid before check-in');
          }
          if (!resolvedDay.isActive || !resolvedDay.isOpenForCheckIn) {
            throw new BadRequestException('Check-in is not open for this day');
          }
        }
        const nextQuantities = this.materializeLegacyQuantities(
          booking,
          selection,
          eventConfig,
        );
        if (next.adults + next.children + next.infants > 0) {
          nextQuantities[resolvedDayId] = next;
        } else {
          delete nextQuantities[resolvedDayId];
        }
        booking.checkedInQuantities = nextQuantities;
        booking.checkedInDays = Object.keys(nextQuantities);
        booking.checkedIn = booking.checkedInDays.length > 0;
        booking.checkedInAt = booking.checkedIn ? (booking.checkedInAt ?? new Date()) : null;
        const saved = await manager.save(booking);
        return saved.toRecord();
      }

      // Legacy boolean toggle: full-day check-in / undo, kept in sync with
      // the quantities map (full entitlement on check-in).
      if (checkedIn && booking.status !== 'PAID') {
        throw new BadRequestException('Booking must be marked Paid before check-in');
      }

      if (resolvedDayId) {
        if (checkedIn && (!resolvedDay!.isActive || !resolvedDay!.isOpenForCheckIn)) {
          throw new BadRequestException('Check-in is not open for this day');
        }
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
        const nextQuantities = this.materializeLegacyQuantities(
          booking,
          selection,
          eventConfig,
        );
        if (checkedIn) {
          nextQuantities[resolvedDayId] = this.getDayEntitlement(
            selection,
            eventConfig,
            resolvedDayId,
          );
        } else {
          delete nextQuantities[resolvedDayId];
        }
        booking.checkedInQuantities = nextQuantities;
        booking.checkedInDays = Object.keys(nextQuantities).filter((id) => {
          const q = nextQuantities[id];
          return Boolean(q && q.adults + q.children + q.infants > 0);
        });
        booking.checkedIn = booking.checkedInDays.length > 0;
      } else if (checkedIn) {
        throw new BadRequestException('No festival day is currently open for check-in');
      } else {
        // Whole-booking uncheck: clear per-day stamps too, so checkedInDays
        // can never contradict checkedIn=false.
        booking.checkedIn = false;
        booking.checkedInDays = [];
        booking.checkedInQuantities = {};
      }

      booking.checkedInAt = booking.checkedIn ? new Date() : null;
      const saved = await manager.save(booking);
      return saved.toRecord();
    });
  }

  /**
   * Booked headcount per category for one festival day: All-Days pass
   * holders count toward every day, specific-night selections only toward
   * their own day (merged duplicates). Family Pass bundles still count as
   * their constituent adults/children. Sanitises like the pricing engine.
   */
  private getDayEntitlement(
    selection: BookingEntity['selection'],
    eventConfig: { allDaysEnabled?: boolean },
    dayId: string,
  ): DayCheckInQuantities {
    const count = (v: unknown): number => {
      const n = typeof v === 'number' ? Math.floor(v) : 0;
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    let adults = 0;
    let children = 0;
    let infants = 0;
    if (selection && eventConfig.allDaysEnabled !== false) {
      adults += count(selection.allDaysAdults);
      children += count(selection.allDaysChildren);
      infants += count(selection.allDaysInfants);
    }
    const daySel = selection ? mergeDaySelections(selection).get(dayId) : undefined;
    if (daySel) {
      adults += count(daySel.adults);
      children += count(daySel.children);
      infants += count(daySel.infants);
    }
    return { adults, children, infants };
  }

  /**
   * Copy of the stored quantities map with legacy full-day check-ins
   * (checkedInDays without quantities yet) materialised at entitlement,
   * so syncing checkedInDays from quantities never drops those days.
   */
  private materializeLegacyQuantities(
    booking: BookingEntity,
    selection: BookingEntity['selection'],
    eventConfig: { allDaysEnabled?: boolean },
  ): Record<string, DayCheckInQuantities> {
    const next: Record<string, DayCheckInQuantities> = {
      ...(booking.checkedInQuantities ?? {}),
    };
    for (const id of booking.checkedInDays ?? []) {
      if (!next[id]) {
        next[id] = this.getDayEntitlement(selection, eventConfig, id);
      }
    }
    return next;
  }

  /**
   * Current checked-in quantities for a day. Legacy bookings checked in
   * before quantities existed (checkedInDays only) read as fully checked
   * in at their entitlement, so partial adjustments start from there.
   */
  private resolveDayQuantities(
    booking: BookingEntity,
    dayId: string,
    entitlement: DayCheckInQuantities,
  ): DayCheckInQuantities {
    const stored = booking.checkedInQuantities?.[dayId];
    if (stored) {
      const clean = (v: unknown): number => {
        const n = typeof v === 'number' ? Math.floor(v) : 0;
        return Number.isFinite(n) && n > 0 ? n : 0;
      };
      return {
        adults: clean(stored.adults),
        children: clean(stored.children),
        infants: clean(stored.infants),
      };
    }
    if ((booking.checkedInDays ?? []).includes(dayId)) {
      return { ...entitlement };
    }
    return { adults: 0, children: 0, infants: 0 };
  }

  /**
   * Updates the delivered quantity for an ordered event product at the gate.
   * Enforces `0 <= deliveredQuantity <= orderedQuantity`, that the product
   * exists on the event, and that gate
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
      if (!product) {
        throw new BadRequestException('Unknown product for this event');
      }

      const selection = booking.selection ?? {
        allDaysAdults: 0,
        allDaysChildren: 0,
        allDaysInfants: 0,
        daySelections: [],
      };
      const orderedQty = getOrderedProductQuantity(selection, productId);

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
   * Multi-event operations overview: per-event booking/revenue/check-in
   * aggregates (SQL), per-product ordered-vs-delivered quantities for every
   * product on every event, and a 14-day global booking series. Events with
   * zero bookings are included so drafts/new events are visible.
   */
  async getDashboardOverview(): Promise<DashboardOverview> {
    const configs = await this.configService.listEvents(true);
    const configById = new Map(configs.map((c) => [c.id, c]));

    const allDaysTotalExpr = [
      safeIntExpr(`"b"."selection"->>'allDaysAdults'`),
      safeIntExpr(`"b"."selection"->>'allDaysChildren'`),
      safeIntExpr(`"b"."selection"->>'allDaysInfants'`),
    ].join(' + ');
    const dayHeadcountExpr = `(SELECT COALESCE(SUM(${safeIntExpr(`d->>'adults'`)} + ${safeIntExpr(`d->>'children'`)} + ${safeIntExpr(`d->>'infants'`)}) , 0) FROM jsonb_array_elements(COALESCE("b"."selection"->'daySelections', '[]'::jsonb)) AS d)`;

    interface AggRow {
      eventId: string | null;
      currency: string | null;
      totalBookings: string;
      paidBookings: string;
      pendingBookings: string;
      checkedInBookings: string;
      totalRevenue: string;
      allDaysPasses: string;
      totalAttendees: string;
    }
    const aggRows = await this.bookingRepo
      .createQueryBuilder('b')
      .select(`"b"."eventId"`, 'eventId')
      .addSelect(`MAX("b"."pricing"->>'currency')`, 'currency')
      .addSelect('COUNT(*)', 'totalBookings')
      .addSelect(`COUNT(*) FILTER (WHERE "b"."status" = 'PAID')`, 'paidBookings')
      .addSelect(`COUNT(*) FILTER (WHERE "b"."status" = 'PENDING_COUNTER')`, 'pendingBookings')
      .addSelect(`COUNT(*) FILTER (WHERE "b"."checkedIn" = true)`, 'checkedInBookings')
      .addSelect(
        `COALESCE(SUM(CASE WHEN "b"."status" = 'PAID' THEN ${MONEY_EXPR} ELSE 0 END), 0)`,
        'totalRevenue',
      )
      .addSelect(`COALESCE(SUM(${safeIntExpr(`"b"."selection"->>'allDaysAdults'`)} + ${safeIntExpr(`"b"."selection"->>'allDaysChildren'`)}) , 0)`, 'allDaysPasses')
      .addSelect(`COALESCE(SUM(${allDaysTotalExpr} + ${dayHeadcountExpr}), 0)`, 'totalAttendees')
      .groupBy(`"b"."eventId"`)
      .getRawMany<AggRow>();

    interface ProductQtyRow {
      eventId: string | null;
      productId: string;
      qty: string;
    }
    const orderedRows = (await this.bookingRepo.query(
      `SELECT "b"."eventId" AS "eventId", p->>'productId' AS "productId",
              SUM(${safeIntExpr(`p->>'quantity'`)} ) AS qty
       FROM bookings b,
            jsonb_array_elements(COALESCE("b"."selection"->'productSelections', '[]'::jsonb)) AS p
       GROUP BY "b"."eventId", p->>'productId'`,
    )) as ProductQtyRow[];
    const deliveredRows = (await this.bookingRepo.query(
      `SELECT "b"."eventId" AS "eventId", d.key AS "productId",
              SUM(${safeIntExpr('d.value')}) AS qty
       FROM bookings b,
            jsonb_each_text(COALESCE("b"."deliveredProductQuantities", '{}'::jsonb)) AS d
       GROUP BY "b"."eventId", d.key`,
    )) as ProductQtyRow[];

    const orderedByEvent = new Map<string, Map<string, number>>();
    for (const row of orderedRows) {
      const key = row.eventId ?? '';
      if (!orderedByEvent.has(key)) orderedByEvent.set(key, new Map());
      orderedByEvent.get(key)!.set(row.productId, Number(row.qty ?? 0));
    }
    const deliveredByEvent = new Map<string, Map<string, number>>();
    for (const row of deliveredRows) {
      const key = row.eventId ?? '';
      if (!deliveredByEvent.has(key)) deliveredByEvent.set(key, new Map());
      deliveredByEvent.get(key)!.set(row.productId, Number(row.qty ?? 0));
    }

    const buildProducts = (eventId: string | null): EventProductStats[] => {
      const config = eventId ? configById.get(eventId) : undefined;
      const catalogue = config ? getEventProducts(config) : [];
      const byId = new Map<string, EventProductStats>();
      const ensure = (productId: string, orderedQty: number, deliveredQty: number) => {
        const existing = byId.get(productId);
        if (existing) {
          existing.orderedQty += orderedQty;
          existing.deliveredQty += deliveredQty;
          return existing;
        }
        const meta = catalogue.find((p) => p.id === productId);
        const created: EventProductStats = {
          productId,
          name: meta?.name ?? productId,
          price: meta?.price ?? 0,
          orderedQty,
          deliveredQty,
          pendingDeliveryQty: 0,
        };
        byId.set(productId, created);
        return created;
      };

      const key = eventId ?? '';
      for (const [productId, qty] of orderedByEvent.get(key) ?? []) {
        ensure(productId, qty, 0);
      }
      for (const [productId, qty] of deliveredByEvent.get(key) ?? []) {
        ensure(productId, 0, qty);
      }
      const products = [...byId.values()];
      for (const product of products) {
        product.pendingDeliveryQty = Math.max(
          0,
          product.orderedQty - product.deliveredQty,
        );
      }
      return products.sort((a, b) => b.orderedQty - a.orderedQty);
    };

    const events: EventDashboardStats[] = [];
    const seenEventIds = new Set<string>();

    for (const config of configs) {
      seenEventIds.add(config.id);
      const row = aggRows.find((r) => r.eventId === config.id);
      const paid = Number(row?.paidBookings ?? 0);
      const checkedIn = Number(row?.checkedInBookings ?? 0);
      events.push({
        eventId: config.id,
        festivalName: config.festivalName,
        slug: config.slug,
        isPublished: config.isPublished !== false,
        currency: config.currency,
        totalBookings: Number(row?.totalBookings ?? 0),
        paidBookings: paid,
        pendingBookings: Number(row?.pendingBookings ?? 0),
        checkedInBookings: checkedIn,
        checkInRate: paid > 0 ? Math.round((checkedIn / paid) * 1000) / 10 : 0,
        totalRevenue: Math.round(Number(row?.totalRevenue ?? 0) * 100) / 100,
        allDaysPasses: Number(row?.allDaysPasses ?? 0),
        totalAttendees: Number(row?.totalAttendees ?? 0),
        products: buildProducts(config.id),
      });
    }

    // Bookings whose event no longer exists (or legacy null eventId).
    for (const row of aggRows) {
      if (row.eventId && seenEventIds.has(row.eventId)) continue;
      const paid = Number(row.paidBookings);
      const checkedIn = Number(row.checkedInBookings);
      events.push({
        eventId: row.eventId ?? null,
        festivalName: 'Unknown / legacy event',
        isPublished: false,
        currency: row.currency || 'Unspecified',
        totalBookings: Number(row.totalBookings),
        paidBookings: paid,
        pendingBookings: Number(row.pendingBookings),
        checkedInBookings: checkedIn,
        checkInRate: paid > 0 ? Math.round((checkedIn / paid) * 1000) / 10 : 0,
        totalRevenue: Math.round(Number(row.totalRevenue) * 100) / 100,
        allDaysPasses: Number(row.allDaysPasses),
        totalAttendees: Number(row.totalAttendees),
        products: buildProducts(row.eventId),
      });
    }

    events.sort((a, b) => b.totalRevenue - a.totalRevenue || a.festivalName.localeCompare(b.festivalName));

    const totals = {
      totalBookings: 0,
      paidBookings: 0,
      pendingBookings: 0,
      checkedInBookings: 0,
      totalRevenue: 0,
      revenueByCurrency: {} as Record<string, number>,
      totalAllDaysPasses: 0,
      totalAttendees: 0,
      totalProductsOrdered: 0,
      totalProductsDelivered: 0,
      totalProductsPending: 0,
    };
    for (const ev of events) {
      totals.totalBookings += ev.totalBookings;
      totals.paidBookings += ev.paidBookings;
      totals.pendingBookings += ev.pendingBookings;
      totals.checkedInBookings += ev.checkedInBookings;
      totals.totalRevenue += ev.totalRevenue;
      totals.revenueByCurrency[ev.currency] =
        (totals.revenueByCurrency[ev.currency] ?? 0) + ev.totalRevenue;
      totals.totalAllDaysPasses += ev.allDaysPasses;
      totals.totalAttendees += ev.totalAttendees;
      for (const p of ev.products) {
        totals.totalProductsOrdered += p.orderedQty;
        totals.totalProductsDelivered += p.deliveredQty;
        totals.totalProductsPending += p.pendingDeliveryQty;
      }
    }
    totals.totalRevenue = Math.round(totals.totalRevenue * 100) / 100;
    for (const currency of Object.keys(totals.revenueByCurrency)) {
      totals.revenueByCurrency[currency] =
        Math.round(totals.revenueByCurrency[currency] * 100) / 100;
    }

    const dailyRows = (await this.bookingRepo.query(
      `SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day, COUNT(*)::int AS count
       FROM bookings
       WHERE "createdAt" >= NOW() - INTERVAL '14 days'
       GROUP BY 1
       ORDER BY 1`,
    )) as Array<{ day: string; count: number }>;
    const dailyByDay = new Map(dailyRows.map((r) => [r.day, Number(r.count)]));
    const dailyBookings: DashboardOverview['dailyBookings'] = [];
    for (let offset = 13; offset >= 0; offset -= 1) {
      const d = new Date(Date.now() - offset * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      dailyBookings.push({ date: key, count: dailyByDay.get(key) ?? 0 });
    }

    return {
      totals,
      events,
      dailyBookings,
      generatedAt: new Date().toISOString(),
    };
  }
}
