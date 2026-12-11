import { Alert, Box, CircularProgress, Stack, Typography } from '@mui/material';
import type {
  BookingRecord,
  FestivalPricingConfig,
  SortDirection,
  VolunteerSortField,
} from '@garba/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { VolunteerDoorBoard } from '../components/organisms/VolunteerDoorBoard';
import { useAuth } from '../context/AuthContext';
import { staffApi } from '../services/staffApi';

/**
 * Page for temple volunteers and admins to view paid attendees and check guests in.
 *
 * Config/events load once; bookings refetch on filter changes with a
 * debounced, abortable search (stale responses can't overwrite newer ones).
 * Mutations patch local state from the API-returned record and report
 * success/failure to the board's dialogs honestly.
 */
export function VolunteerDoorPage() {
  const { user } = useAuth();
  const isRegularVolunteer = user?.role === 'VOLUNTEER';

  const [config, setConfig] = useState<FestivalPricingConfig | null>(null);
  const [events, setEvents] = useState<FestivalPricingConfig[]>([]);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [checkedInFilter, setCheckedInFilter] = useState('ALL');
  const [dayFilter, setDayFilter] = useState('ALL');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [totalBookings, setTotalBookings] = useState(0);
  const [sortBy, setSortBy] = useState<VolunteerSortField>('createdAt');
  const [sortOrder, setSortOrder] = useState<SortDirection>('desc');

  const bookingsRequestRef = useRef(0);

  // Screen-reader announcements for gate actions + persisted recent scans.
  const [announcement, setAnnouncement] = useState('');
  const [recentScans, setRecentScans] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem('garba_recent_scans');
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((c): c is string => typeof c === 'string').slice(0, 5)
        : [];
    } catch {
      return [];
    }
  });
  const rememberScan = useCallback((code: string) => {
    const normalized = code.trim().toUpperCase();
    if (!normalized) return;
    setRecentScans((prev) => {
      const next = [normalized, ...prev.filter((c) => c !== normalized)].slice(0, 5);
      try {
        window.localStorage.setItem('garba_recent_scans', JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);
  const buzz = () => {
    try {
      navigator.vibrate?.(25);
    } catch {
      /* vibration unsupported */
    }
  };

  // Debounce search typing (300ms) so each keystroke doesn't hit the API.
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Config + event list: load once (they don't depend on search/filters).
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const cfg = await staffApi.getConfig();
        if (active) setConfig(cfg);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load configuration');
      }
      try {
        const allEvents = await staffApi.listAllEvents();
        if (active) setEvents(allEvents);
      } catch {
        // Board falls back to the primary config per booking; surface it.
        if (active) {
          setEventsError(
            'Could not load the full event list — bookings from other events may show the primary event\'s settings.',
          );
        }
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const fetchBookings = useCallback(async () => {
    const requestId = ++bookingsRequestRef.current;
    const controller = new AbortController();
    try {
      setError(null);
      const trimmedSearch = debouncedSearch.trim();
      if (isRegularVolunteer && !trimmedSearch) {
        setBookings([]);
        setTotalBookings(0);
        return;
      }
      const result = await staffApi.listVolunteerBookings(
        {
          search: debouncedSearch,
          status: isRegularVolunteer ? 'ALL' : statusFilter,
          checkedIn: isRegularVolunteer ? 'ALL' : checkedInFilter,
          dayId: isRegularVolunteer ? 'ALL' : dayFilter,
          page: page + 1,
          limit: rowsPerPage,
          sortBy,
          sortOrder,
        },
        { signal: controller.signal },
      );
      if (requestId !== bookingsRequestRef.current) return; // superseded
      setBookings(result.items);
      setTotalBookings(result.total);
    } catch (err) {
      if (controller.signal.aborted || requestId !== bookingsRequestRef.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load door list');
    }
  }, [
    isRegularVolunteer,
    debouncedSearch,
    statusFilter,
    checkedInFilter,
    dayFilter,
    page,
    rowsPerPage,
    sortBy,
    sortOrder,
  ]);

  useEffect(() => {
    void fetchBookings();
  }, [fetchBookings]);

  const patchBooking = useCallback(
    (updated: BookingRecord) => {
      const filtersActive =
        !isRegularVolunteer &&
        (statusFilter !== 'ALL' || checkedInFilter !== 'ALL' || dayFilter !== 'ALL');
      setBookings((prev) => {
        const exists = prev.some((b) => b.id === updated.id);
        if (!exists) return prev;
        // With active filters the patched row may no longer belong to the
        // filtered view — refetch instead of showing stale membership.
        if (filtersActive) {
          void fetchBookings();
          return prev;
        }
        return prev.map((b) => (b.id === updated.id ? updated : b));
      });
    },
    [fetchBookings, isRegularVolunteer, statusFilter, checkedInFilter, dayFilter],
  );

  const handleToggleCheckIn = async (
    bookingId: string,
    nextCheckedIn: boolean,
    dayId?: string,
    quantities?: { adults?: number; children?: number; infants?: number },
  ): Promise<boolean> => {
    try {
      const updated = await staffApi.setCheckIn(bookingId, nextCheckedIn, dayId, quantities);
      patchBooking(updated);
      setAnnouncement(
        quantities
          ? `Checked in ${quantities.adults ?? 0} adults, ${quantities.children ?? 0} children, ${quantities.infants ?? 0} infants for booking ${updated.confirmationCode}`
          : nextCheckedIn
            ? `Checked in booking ${updated.confirmationCode}`
            : `Check-in removed for booking ${updated.confirmationCode}`,
      );
      buzz();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update check-in');
      return false;
    }
  };

  const handleToggleDistribute = async (
    bookingId: string,
    productId: string,
    deliveredQuantity: number,
  ): Promise<boolean> => {
    try {
      const updated = await staffApi.setProductDistributed(
        bookingId,
        productId,
        deliveredQuantity,
      );
      patchBooking(updated);
      setAnnouncement(
        `Delivery updated for booking ${updated.confirmationCode}: ${deliveredQuantity} delivered`,
      );
      buzz();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update product distribution');
      return false;
    }
  };

  const handleMarkPaid = async (
    bookingId: string,
    paymentMethod: 'CASH' | 'CARD_SIMULATED' | 'UPI_SIMULATED',
  ): Promise<boolean> => {
    try {
      const updated = await staffApi.markPaid(bookingId, paymentMethod);
      patchBooking(updated);
      setAnnouncement(`Payment recorded for booking ${updated.confirmationCode}`);
      buzz();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark booking as paid');
      return false;
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!config) {
    return <Alert severity="error">{error ?? 'Configuration unavailable'}</Alert>;
  }

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h4" component="h1">
          Gate Check-In & Distribution
        </Typography>
      </Box>

      <Box
        aria-live="polite"
        aria-atomic="true"
        sx={{
          position: 'absolute',
          width: '1px',
          height: '1px',
          overflow: 'hidden',
          clip: 'rect(0 0 0 0)',
          whiteSpace: 'nowrap',
        }}
      >
        {announcement}
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      {eventsError && <Alert severity="warning">{eventsError}</Alert>}

      <VolunteerDoorBoard
        bookings={bookings}
        totalCount={totalBookings}
        page={page}
        rowsPerPage={rowsPerPage}
        sortBy={sortBy}
        sortOrder={sortOrder}
        config={config}
        events={events}
        search={search}
        statusFilter={statusFilter}
        checkedInFilter={checkedInFilter}
        dayFilter={dayFilter}
        onSearchChange={(val) => {
          setPage(0);
          setSearch(val);
        }}
        onStatusFilterChange={(val) => {
          setPage(0);
          setStatusFilter(val);
        }}
        onCheckedInFilterChange={(val) => {
          setPage(0);
          setCheckedInFilter(val);
        }}
        onDayFilterChange={(val) => {
          setPage(0);
          setDayFilter(val);
        }}
        onPageChange={setPage}
        onRowsPerPageChange={(nextRows) => {
          setPage(0);
          setRowsPerPage(nextRows);
        }}
        onSortChange={(field) => {
          setPage(0);
          if (sortBy === field) {
            setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
          } else {
            setSortBy(field);
            setSortOrder(field === 'createdAt' || field === 'totalAmount' ? 'desc' : 'asc');
          }
        }}
        onToggleCheckIn={handleToggleCheckIn}
        onToggleDistribute={handleToggleDistribute}
        onMarkPaid={handleMarkPaid}
        onFind={() => void fetchBookings()}
        recentScans={recentScans}
        onRecentScan={rememberScan}
      />
    </Stack>
  );
}
