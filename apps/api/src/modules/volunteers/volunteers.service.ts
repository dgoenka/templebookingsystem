import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  getEventProducts,
  getLatestOpenedDay,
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

/**
 * Service powering the temple door volunteer dashboard:
 * searching paid bookings, checking attendees in/out, and viewing live headcount stats.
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
    const all = await this.bookingRepo.find({
      order: { createdAt: 'DESC' },
    });

    const searchLower = filter.search?.trim().toLowerCase();

    const filtered = all.filter((booking) => {
      if (filter.status && filter.status !== 'ALL' && booking.status !== filter.status) {
        return false;
      }
      if (filter.checkedIn === 'true' && !booking.checkedIn) {
        return false;
      }
      if (filter.checkedIn === 'false' && booking.checkedIn) {
        return false;
      }
      if (filter.dayId && filter.dayId !== 'ALL') {
        const hasAllDays =
          booking.selection.allDaysAdults > 0 ||
          booking.selection.allDaysChildren > 0 ||
          booking.selection.allDaysInfants > 0;
        const hasDay = booking.selection.daySelections.some(
          (d) => d.dayId === filter.dayId && d.adults + d.children + d.infants > 0,
        );
        if (!hasAllDays && !hasDay) {
          return false;
        }
      }
      if (searchLower) {
        const matchesCode = booking.confirmationCode.toLowerCase().includes(searchLower);
        const matchesName = booking.payer.fullName.toLowerCase().includes(searchLower);
        const matchesEmail = booking.payer.email.toLowerCase().includes(searchLower);
        const matchesPhone = booking.payer.phone.toLowerCase().includes(searchLower);
        if (!matchesCode && !matchesName && !matchesEmail && !matchesPhone) {
          return false;
        }
      }
      return true;
    });

    const sortBy: VolunteerSortField = filter.sortBy ?? 'createdAt';
    const dir = filter.sortOrder === 'asc' ? 1 : -1;

    filtered.sort((a, b) => {
      let cmp = 0;
      switch (sortBy) {
        case 'confirmationCode':
          cmp = a.confirmationCode.localeCompare(b.confirmationCode);
          break;
        case 'payerName':
          cmp = a.payer.fullName.localeCompare(b.payer.fullName);
          break;
        case 'totalAmount':
          cmp = a.pricing.totalAmount - b.pricing.totalAmount;
          break;
        case 'status':
          cmp = a.status.localeCompare(b.status);
          break;
        case 'createdAt':
        default:
          cmp = a.createdAt.getTime() - b.createdAt.getTime();
          break;
      }
      if (cmp === 0) {
        cmp = a.createdAt.getTime() - b.createdAt.getTime();
      }
      return cmp * dir;
    });

    const limit = Math.max(1, Math.min(100, Math.floor(filter.limit || 10)));
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.max(1, Math.min(totalPages, Math.floor(filter.page || 1)));
    const start = (page - 1) * limit;
    const items = filtered.slice(start, start + limit).map((entity) => entity.toRecord());

    return {
      items,
      total,
      page,
      limit,
    };
  }

  /**
   * Toggles or sets the door check-in status for a booking.
   *
   * @param bookingId UUID of the booking.
   * @param checkedIn Desired check-in state.
   */
  async setCheckInStatus(bookingId: string, checkedIn: boolean, dayId?: string): Promise<BookingRecord> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) {
      throw new NotFoundException(`Booking ${bookingId} not found`);
    }
    if (checkedIn && booking.status !== 'PAID') {
      throw new BadRequestException('Booking must be marked Paid before check-in');
    }

    const eventConfig = booking.eventId
      ? await this.configService.getEventBySlugOrId(booking.eventId)
      : await this.configService.getActiveConfig();
    const resolvedDayId = dayId ?? getLatestOpenedDay(eventConfig.festivalDays)?.id;

    if (resolvedDayId) {
      const hasAllDays =
        (booking.selection.allDaysAdults ?? 0) +
          (booking.selection.allDaysChildren ?? 0) +
          (booking.selection.allDaysInfants ?? 0) >
        0;
      const hasDay = booking.selection.daySelections.some(
        (d) => d.dayId === resolvedDayId && d.adults + d.children + d.infants > 0,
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
    const saved = await this.bookingRepo.save(booking);
    return saved.toRecord();
  }

  /**
   * Updates the delivered quantity for an ordered event product at the gate.
   * Enforces `0 <= deliveredQuantity <= orderedQuantity`.
   */
  async setProductDistributed(
    bookingId: string,
    productId: string,
    deliveredQuantity?: number,
    distributed?: boolean,
  ): Promise<BookingRecord> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) {
      throw new NotFoundException(`Booking ${bookingId} not found`);
    }

    const eventConfig = booking.eventId
      ? await this.configService.getEventBySlugOrId(booking.eventId)
      : await this.configService.getActiveConfig();
    const eventProducts = getEventProducts(eventConfig);
    const productIndex = eventProducts.findIndex((p) => p.id === productId);
    const explicitQty = booking.selection.productSelections?.find(
      (p) => p.productId === productId,
    )?.quantity;
    const orderedQty =
      explicitQty !== undefined
        ? explicitQty
        : productIndex === 0 || productId === 'product-dandiya'
          ? booking.selection.dandiyaPairs ?? 0
          : 0;

    if (orderedQty <= 0) {
      throw new BadRequestException('This booking has no ordered quantity for the selected product');
    }

    const nextQty =
      typeof deliveredQuantity === 'number'
        ? Math.floor(deliveredQuantity)
        : distributed
          ? orderedQty
          : 0;

    if (nextQty > 0 && booking.status !== 'PAID') {
      throw new BadRequestException('Booking must be marked Paid before distributing products');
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

    const saved = await this.bookingRepo.save(booking);
    return saved.toRecord();
  }

  /**
   * Marks a counter-reserved or pending booking as PAID at the temple gate,
   * recording the selected payment mode and (for cash) the staff user who collected it.
   */
  async markPaid(
    bookingId: string,
    paymentMethod: 'CASH' | 'CARD_SIMULATED' | 'UPI_SIMULATED' = 'CASH',
    staffUser?: StaffUserProfile,
  ): Promise<BookingRecord> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) {
      throw new NotFoundException(`Booking ${bookingId} not found`);
    }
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
      const saved = await this.bookingRepo.save(booking);
      return saved.toRecord();
    }
    return booking.toRecord();
  }

  /**
   * Computes aggregate door & revenue statistics for volunteers.
   */
  async getDashboardStats(): Promise<VolunteerDashboardStats> {
    const all = await this.bookingRepo.find();
    let paidBookings = 0;
    let checkedInBookings = 0;
    let totalRevenue = 0;
    let totalDandiyaPairs = 0;
    let totalAllDaysPasses = 0;

    for (const b of all) {
      if (b.status === 'PAID') {
        paidBookings += 1;
        totalRevenue += b.pricing.totalAmount;
      }
      if (b.checkedIn) {
        checkedInBookings += 1;
      }
      totalDandiyaPairs += b.selection.dandiyaPairs ?? 0;
      totalAllDaysPasses +=
        (b.selection.allDaysAdults ?? 0) + (b.selection.allDaysChildren ?? 0);
    }

    return {
      totalBookings: all.length,
      paidBookings,
      checkedInBookings,
      totalRevenue: Math.round((totalRevenue + Number.EPSILON) * 100) / 100,
      totalDandiyaPairs,
      totalAllDaysPasses,
    };
  }
}
