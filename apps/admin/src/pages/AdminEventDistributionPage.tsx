import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Stack,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import { getEventProducts, getLatestOpenedDay, type FestivalPricingConfig } from '@garba/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { staffApi } from '../services/staffApi';

/**
 * Page for opening/closing event days for gate check-in (latest opened day is active at gate)
 * and opening/closing associated event products for gate distribution.
 */
export function AdminEventDistributionPage() {
  const { id } = useParams<{ id: string }>();
  const [event, setEvent] = useState<FestivalPricingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Single-flight: while ANY toggle is pending every toggle button is
  // disabled, so responses can never land out of order against one row.
  const [pendingKeys, setPendingKeys] = useState<ReadonlySet<string>>(new Set());
  const busyRef = useRef(false);

  const loadEvent = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      const found = await staffApi.getEvent(id);
      setEvent(found);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load event');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadEvent();
  }, [loadEvent]);

  const handleToggleDay = async (dayId: string, nextOpen: boolean) => {
    if (!event || busyRef.current) return;
    busyRef.current = true;
    const key = `day:${dayId}`;
    try {
      setPendingKeys((prev) => new Set(prev).add(key));
      setError(null);
      const updated = await staffApi.toggleDayCheckIn(event.id, dayId, nextOpen);
      setEvent(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update day check-in status');
    } finally {
      setPendingKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
      busyRef.current = false;
    }
  };

  const handleToggleProduct = async (productId: string, nextOpen: boolean) => {
    if (!event || busyRef.current) return;
    busyRef.current = true;
    const key = `prod:${productId}`;
    try {
      setPendingKeys((prev) => new Set(prev).add(key));
      setError(null);
      const updated = await staffApi.toggleProductDistribution(event.id, productId, nextOpen);
      setEvent(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update product distribution status');
    } finally {
      setPendingKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
      busyRef.current = false;
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!event) {
    return (
      <Stack spacing={2}>
        <Button component={RouterLink} to="/config" startIcon={<ArrowBackIcon />} sx={{ alignSelf: 'flex-start' }}>
          Back to Events
        </Button>
        <Alert severity="error">{error ?? 'Event not found'}</Alert>
      </Stack>
    );
  }

  const latestOpenedDay = getLatestOpenedDay(event.festivalDays);
  const products = getEventProducts(event);

  return (
    <Stack spacing={3}>
      <Box>
        <Button
          component={RouterLink}
          to="/config"
          size="small"
          startIcon={<ArrowBackIcon />}
          sx={{ mb: 0.5, px: 0 }}
        >
          Back to Events
        </Button>
        <Typography variant="h4" component="h1">
          Days & Distribution — {event.festivalName}
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Open event days for gate check-in and control which products volunteers can distribute.
        </Typography>
      </Box>

      {error && <Alert severity="error">{error}</Alert>}

      {latestOpenedDay ? (
        <Alert severity="info">
          Active gate check-in day: <strong>{latestOpenedDay.label}</strong> ({latestOpenedDay.date}). Gate volunteers will check guests in for this latest opened day.
        </Alert>
      ) : (
        <Alert severity="warning">
          No event day is currently open for check-in. Open a day below to enable gate check-in.
        </Alert>
      )}

      <Card>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography variant="h6" fontWeight={700} gutterBottom>
            Event Days (Gate Check-In)
          </Typography>
          <Stack spacing={1.5}>
            {event.festivalDays.map((day) => {
              const isOpen = Boolean(day.isOpenForCheckIn);
              const isLatest = latestOpenedDay?.id === day.id;
              const isBusy = pendingKeys.size > 0;

              return (
                <Card key={day.id} variant="outlined">
                  <CardContent
                    sx={{
                      p: 1.5,
                      '&:last-child': { pb: 1.5 },
                      display: 'flex',
                      alignItems: { xs: 'flex-start', sm: 'center' },
                      justifyContent: 'space-between',
                      flexDirection: { xs: 'column', sm: 'row' },
                      gap: 1.5,
                    }}
                  >
                    <Box>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                        <Typography variant="subtitle1" fontWeight={700}>
                          {day.label}
                        </Typography>
                        {isLatest ? (
                          <Chip
                            size="small"
                            color="success"
                            icon={<CheckCircleIcon />}
                            label="Latest Opened (Active at Gate)"
                          />
                        ) : isOpen ? (
                          <Chip size="small" color="info" variant="outlined" label="Opened" />
                        ) : (
                          <Chip size="small" label="Closed" />
                        )}
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        {day.date}
                      </Typography>
                    </Box>

                    <Button
                      variant={isOpen ? 'outlined' : 'contained'}
                      color={isOpen ? 'inherit' : 'primary'}
                      size="small"
                      startIcon={isOpen ? undefined : <LockOpenIcon />}
                      disabled={isBusy}
                      onClick={() => void handleToggleDay(day.id, !isOpen)}
                    >
                      {isOpen ? 'Close Check-In' : 'Open for Check-In'}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography variant="h6" fontWeight={700} gutterBottom>
            Associated Products (Gate Distribution)
          </Typography>
          <Stack spacing={1.5}>
            {products.map((prod) => {
              const isOpen = Boolean(prod.isOpenForDistribution);
              const isBusy = pendingKeys.size > 0;

              return (
                <Card key={prod.id} variant="outlined">
                  <CardContent
                    sx={{
                      p: 1.5,
                      '&:last-child': { pb: 1.5 },
                      display: 'flex',
                      alignItems: { xs: 'flex-start', sm: 'center' },
                      justifyContent: 'space-between',
                      flexDirection: { xs: 'column', sm: 'row' },
                      gap: 1.5,
                    }}
                  >
                    <Box>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                        <Inventory2Icon color="primary" fontSize="small" />
                        <Typography variant="subtitle1" fontWeight={700}>
                          {prod.name}
                        </Typography>
                        <Chip
                          size="small"
                          color={isOpen ? 'success' : 'default'}
                          label={isOpen ? 'Open for Distribution' : 'Closed'}
                        />
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        {event.currency} {prod.price}
                      </Typography>
                    </Box>

                    <Button
                      variant={isOpen ? 'outlined' : 'contained'}
                      color={isOpen ? 'inherit' : 'primary'}
                      size="small"
                      disabled={isBusy}
                      onClick={() => void handleToggleProduct(prod.id, !isOpen)}
                    >
                      {isOpen ? 'Close Distribution' : 'Open for Distribution'}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
