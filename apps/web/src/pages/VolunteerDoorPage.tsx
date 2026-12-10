import { Alert, Box, CircularProgress, Stack, Typography } from '@mui/material';
import type { BookingRecord, VolunteerDashboardStats } from '@garba/shared';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { VolunteerDoorBoard } from '../components/organisms/VolunteerDoorBoard';
import { useFestivalConfig } from '../hooks/useFestivalConfig';
import { apiClient } from '../services/api';

/**
 * Page dedicated to temple entrance volunteers to view who paid for what
 * and check guests in at the door.
 */
export function VolunteerDoorPage() {
  const { t } = useTranslation();
  const { config, loading: configLoading } = useFestivalConfig();

  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [stats, setStats] = useState<VolunteerDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [checkedInFilter, setCheckedInFilter] = useState('ALL');
  const [dayFilter, setDayFilter] = useState('ALL');

  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [result, summary] = await Promise.all([
        apiClient.listVolunteerBookings({
          search,
          status: statusFilter,
          checkedIn: checkedInFilter,
          dayId: dayFilter,
          limit: 100,
        }),
        apiClient.getVolunteerStats(),
      ]);
      setBookings(result.items);
      setStats(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load volunteer door list');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, checkedInFilter, dayFilter]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleToggleCheckIn = async (bookingId: string, nextCheckedIn: boolean) => {
    try {
      await apiClient.setCheckIn(bookingId, nextCheckedIn);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update check-in');
    }
  };

  if (configLoading || loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!config) {
    return <Alert severity="error">Festival configuration unavailable</Alert>;
  }

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h4" component="h1">
          {t('volunteer.title')}
        </Typography>
        <Typography variant="body1" color="text.secondary">
          {t('volunteer.subtitle')}
        </Typography>
      </Box>

      {error && <Alert severity="error">{error}</Alert>}

      <VolunteerDoorBoard
        bookings={bookings}
        stats={stats}
        config={config}
        search={search}
        statusFilter={statusFilter}
        checkedInFilter={checkedInFilter}
        dayFilter={dayFilter}
        onSearchChange={setSearch}
        onStatusFilterChange={setStatusFilter}
        onCheckedInFilterChange={setCheckedInFilter}
        onDayFilterChange={setDayFilter}
        onToggleCheckIn={handleToggleCheckIn}
      />
    </Stack>
  );
}
