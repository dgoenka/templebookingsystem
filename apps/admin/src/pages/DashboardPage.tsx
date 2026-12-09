import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  CircularProgress,
  Grid2 as Grid,
  Stack,
  Typography,
} from '@mui/material';
import GroupIcon from '@mui/icons-material/Group';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import TuneIcon from '@mui/icons-material/Tune';
import type { FestivalPricingConfig, VolunteerDashboardStats } from '@garba/shared';
import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { formatCurrency } from '../components/atoms/PriceTag';
import { useAuth } from '../context/AuthContext';
import { staffApi } from '../services/staffApi';

/**
 * Post-login homepage displaying live festival booking & check-in KPIs
 * and quick navigation to staff operations tools.
 */
export function DashboardPage() {
  const { user, can } = useAuth();
  const [config, setConfig] = useState<FestivalPricingConfig | null>(null);
  const [stats, setStats] = useState<VolunteerDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setError(null);
        const [cfg, summary] = await Promise.all([
          staffApi.getConfig(),
          staffApi.getVolunteerStats(),
        ]);
        if (!active) return;
        setConfig(cfg);
        setStats(summary);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load dashboard stats');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Stack spacing={3} sx={{ width: '100%' }}>
      <Box>
        <Typography variant="h4" component="h1">
          Operations Overview
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Live booking, revenue, and gate check-in summary
          {user ? ` for ${user.username}` : ''}.
        </Typography>
      </Box>

      {error && <Alert severity="error">{error}</Alert>}

      {stats && config && (
        <Grid container spacing={2}>
          {[
            { label: 'Total Bookings', value: String(stats.totalBookings) },
            { label: 'Paid Bookings', value: String(stats.paidBookings) },
            { label: 'Checked In', value: String(stats.checkedInBookings) },
            {
              label: 'Total Collected',
              value: formatCurrency(stats.totalRevenue, config.currency),
            },
            { label: 'Dandiya Pairs', value: String(stats.totalDandiyaPairs) },
          ].map((stat) => (
            <Grid key={stat.label} size={{ xs: 6, sm: 4, md: 2.4 }}>
              <Card>
                <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                  <Typography variant="caption" color="text.secondary">
                    {stat.label}
                  </Typography>
                  <Typography variant="h5" fontWeight={800} color="primary.main">
                    {stat.value}
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      <Grid container spacing={2}>
        {can('bookings:read') && (
          <Grid size={{ xs: 12, sm: 6 }}>
            <Card sx={{ height: '100%' }}>
              <CardActionArea component={RouterLink} to="/door-list" sx={{ height: '100%' }}>
                <CardContent sx={{ p: 2.5 }}>
                  <Stack direction="row" spacing={1.5} alignItems="center" mb={1}>
                    <HowToRegIcon color="primary" />
                    <Typography variant="h6" fontWeight={700}>
                      Gate Check-In & Distribution
                    </Typography>
                  </Stack>
                  <Typography variant="body2" color="text.secondary" mb={2}>
                    Search paid passes, verify guest details, and check attendees in at the gate.
                  </Typography>
                  <Button variant="contained" size="small">
                    Open Door List
                  </Button>
                </CardContent>
              </CardActionArea>
            </Card>
          </Grid>
        )}

        {can('staff:manage') && (
          <Grid size={{ xs: 12, sm: 6 }}>
            <Card sx={{ height: '100%' }}>
              <CardActionArea component={RouterLink} to="/volunteers" sx={{ height: '100%' }}>
                <CardContent sx={{ p: 2.5 }}>
                  <Stack direction="row" spacing={1.5} alignItems="center" mb={1}>
                    <GroupIcon color="primary" />
                    <Typography variant="h6" fontWeight={700}>
                      Volunteers & Team
                    </Typography>
                  </Stack>
                  <Typography variant="body2" color="text.secondary" mb={2}>
                    Add or remove Volunteers and Senior Volunteers for gate operations.
                  </Typography>
                  <Button variant="outlined" size="small">
                    Manage Volunteers
                  </Button>
                </CardContent>
              </CardActionArea>
            </Card>
          </Grid>
        )}

        {can('config:update') && (
          <Grid size={{ xs: 12, sm: 6 }}>
            <Card sx={{ height: '100%' }}>
              <CardActionArea component={RouterLink} to="/config" sx={{ height: '100%' }}>
                <CardContent sx={{ p: 2.5 }}>
                  <Stack direction="row" spacing={1.5} alignItems="center" mb={1}>
                    <TuneIcon color="primary" />
                    <Typography variant="h6" fontWeight={700}>
                      Organizer Config
                    </Typography>
                  </Stack>
                  <Typography variant="body2" color="text.secondary" mb={2}>
                    Manage festival nights, pass pricing, dandiya add-ons, and capacity settings.
                  </Typography>
                  <Button variant="outlined" size="small">
                    Open Config
                  </Button>
                </CardContent>
              </CardActionArea>
            </Card>
          </Grid>
        )}
      </Grid>
    </Stack>
  );
}
