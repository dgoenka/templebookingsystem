import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { BookingRecord, StaffUserProfile, VolunteerDashboardStats } from '@garba/shared';
import { BookingEntity } from '../bookings/entities/booking.entity';

/**
 * Filter parameters for the volunteer door check-in list.
 */
export interface VolunteerBookingFilter {
  search?: string;
  status?: string;
  checkedIn?: string;
  dayId?: string;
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
  ) {}

  /**
   * Lists bookings ordered newest-first with optional search and status filters.
   */
  async listBookings(filter: VolunteerBookingFilter): Promise<BookingRecord[]> {
    const all = await this.bookingRepo.find({
      order: { createdAt: 'DESC' },
    });

    const searchLower = filter.search?.trim().toLowerCase();

    return all
      .filter((booking) => {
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
      })
      .map((entity) => entity.toRecord());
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

    if (dayId) {
      const hasAllDays =
        (booking.selection.allDaysAdults ?? 0) +
          (booking.selection.allDaysChildren ?? 0) +
          (booking.selection.allDaysInfants ?? 0) >
        0;
      const hasDay = booking.selection.daySelections.some(
        (d) => d.dayId === dayId && d.adults + d.children + d.infants > 0,
      );
      if (checkedIn && !hasAllDays && !hasDay) {
        throw new BadRequestException('No ticket for the selected day');
      }
      const nextDays = new Set(booking.checkedInDays ?? []);
      if (checkedIn) {
        nextDays.add(dayId);
      } else {
        nextDays.delete(dayId);
      }
      booking.checkedInDays = [...nextDays];
      booking.checkedIn = booking.checkedInDays.length > 0;
    } else {
      booking.checkedIn = checkedIn;
    }

    booking.checkedInAt = booking.checkedIn ? new Date() : null;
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
