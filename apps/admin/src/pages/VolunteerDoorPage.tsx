import { Alert, Box, CircularProgress, Stack, Typography } from '@mui/material';
import type {
  BookingRecord,
  FestivalPricingConfig,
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

  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const trimmedSearch = search.trim();
      const [cfg, allEvents, list] = await Promise.all([
        staffApi.getConfig(),
        staffApi.listAllEvents().catch(() => [] as FestivalPricingConfig[]),
        isRegularVolunteer && !trimmedSearch
          ? Promise.resolve<BookingRecord[]>([])
          : staffApi.listVolunteerBookings({
              search,
              status: isRegularVolunteer ? 'ALL' : statusFilter,
              checkedIn: isRegularVolunteer ? 'ALL' : checkedInFilter,
              dayId: isRegularVolunteer ? 'ALL' : dayFilter,
            }),
      ]);
      setConfig(cfg);
      setEvents(allEvents);
      setBookings(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load door list');
    } finally {
      setLoading(false);
    }
  }, [isRegularVolunteer, search, statusFilter, checkedInFilter, dayFilter]);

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
        config={config}
        events={events}
        search={search}
        statusFilter={statusFilter}
        checkedInFilter={checkedInFilter}
        dayFilter={dayFilter}
        onSearchChange={setSearch}
        onStatusFilterChange={setStatusFilter}
        onCheckedInFilterChange={setCheckedInFilter}
        onDayFilterChange={setDayFilter}
        onToggleCheckIn={handleToggleCheckIn}
        onToggleDistribute={handleToggleDistribute}
        onMarkPaid={handleMarkPaid}
        onFind={() => void fetchData()}
      />
    </Stack>
  );
}
