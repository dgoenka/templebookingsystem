import { Alert, Box, CircularProgress, Stack, Typography } from '@mui/material';
import type {
  BookingRecord,
  FestivalPricingConfig,
  PaginatedVolunteerBookings,
  SortDirection,
  VolunteerSortField,
} from '@garba/shared';
import { useCallback, useEffect, useState } from 'react';
import { VolunteerDoorBoard } from '../components/organisms/VolunteerDoorBoard';
import { useAuth } from '../context/AuthContext';
import { staffApi } from '../services/staffApi';

/**
 * Page for temple volunteers and admins to view paid attendees and check guests in.
 */
export function VolunteerDoorPage() {
  const { user } = useAuth();
  const isRegularVolunteer = user?.role === 'VOLUNTEER';

  const [config, setConfig] = useState<FestivalPricingConfig | null>(null);
  const [events, setEvents] = useState<FestivalPricingConfig[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [checkedInFilter, setCheckedInFilter] = useState('ALL');
  const [dayFilter, setDayFilter] = useState('ALL');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [totalBookings, setTotalBookings] = useState(0);
  const [sortBy, setSortBy] = useState<VolunteerSortField>('createdAt');
  const [sortOrder, setSortOrder] = useState<SortDirection>('desc');

  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const trimmedSearch = search.trim();
      const [cfg, allEvents, result] = await Promise.all([
        staffApi.getConfig(),
        staffApi.listAllEvents().catch(() => [] as FestivalPricingConfig[]),
        isRegularVolunteer && !trimmedSearch
          ? Promise.resolve<PaginatedVolunteerBookings>({
              items: [],
              total: 0,
              page: 1,
              limit: rowsPerPage,
            })
          : staffApi.listVolunteerBookings({
              search,
              status: isRegularVolunteer ? 'ALL' : statusFilter,
              checkedIn: isRegularVolunteer ? 'ALL' : checkedInFilter,
              dayId: isRegularVolunteer ? 'ALL' : dayFilter,
              page: page + 1,
              limit: rowsPerPage,
              sortBy,
              sortOrder,
            }),
      ]);
      setConfig(cfg);
      setEvents(allEvents);
      setBookings(result.items);
      setTotalBookings(result.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load door list');
    } finally {
      setLoading(false);
    }
  }, [
    isRegularVolunteer,
    search,
    statusFilter,
    checkedInFilter,
    dayFilter,
    page,
    rowsPerPage,
    sortBy,
    sortOrder,
  ]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleToggleCheckIn = async (bookingId: string, nextCheckedIn: boolean, dayId?: string) => {
    try {
      await staffApi.setCheckIn(bookingId, nextCheckedIn, dayId);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update check-in');
    }
  };

  const handleToggleDistribute = async (
    bookingId: string,
    productId: string,
    deliveredQuantity: number,
  ) => {
    try {
      await staffApi.setProductDistributed(bookingId, productId, deliveredQuantity);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update product distribution');
    }
  };

  const handleMarkPaid = async (
    bookingId: string,
    paymentMethod: 'CASH' | 'CARD_SIMULATED' | 'UPI_SIMULATED',
  ) => {
    try {
      await staffApi.markPaid(bookingId, paymentMethod);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark booking as paid');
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

      {error && <Alert severity="error">{error}</Alert>}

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
        onFind={() => void fetchData()}
      />
    </Stack>
  );
}
