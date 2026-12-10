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
import AddIcon from '@mui/icons-material/Add';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/Edit';
import EventAvailableIcon from '@mui/icons-material/EventAvailable';
import { getEventProducts, getLatestOpenedDay, type FestivalPricingConfig } from '@garba/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { staffApi } from '../services/staffApi';

/**
 * Multi-event CMS landing page listing all configured events with actions to:
 * 1. Edit Event Config
 * 2. Manage Days & Product Distribution
 * 3. Duplicate Event
 */
export function AdminConfigPage() {
  const [events, setEvents] = useState<FestivalPricingConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const busyRef = useRef(false);
  const duplicateKeysRef = useRef(new Map<string, string>());

  const loadEvents = useCallback(async () => {
    try {
      setError(null);
      const list = await staffApi.listAllEvents();
      setEvents(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load events');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const handleDuplicate = async (ev: FestivalPricingConfig) => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      setBusyId(ev.id);
      setError(null);
      setNotice(null);
      const key = duplicateKeysRef.current.get(ev.id) ?? crypto.randomUUID();
      duplicateKeysRef.current.set(ev.id, key);
      const created = await staffApi.duplicateEvent(ev.id, key);
      duplicateKeysRef.current.delete(ev.id);
      setNotice(`Duplicated "${ev.festivalName}" as "${created.festivalName}" (Draft).`);
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate event');
    } finally {
      setBusyId(null);
      busyRef.current = false;
    }
  };

  const handleDelete = async (ev: FestivalPricingConfig) => {
    if (events.length <= 1 || busyRef.current) return;
    busyRef.current = true;
    try {
      setBusyId(ev.id);
      setError(null);
      setNotice(null);
      await staffApi.deleteEvent(ev.id);
      setNotice(`Deleted "${ev.festivalName}".`);
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete event');
    } finally {
      setBusyId(null);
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

  return (
    <Stack spacing={3}>
      <Box
        sx={{
          display: 'flex',
          alignItems: { xs: 'flex-start', sm: 'center' },
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 2,
        }}
      >
        <Box>
          <Typography variant="h4" component="h1">
            Events & Pricing CMS
          </Typography>
          <Typography variant="body1" color="text.secondary">
            Manage temple events, pricing structures, check-in days, and product distribution.
          </Typography>
        </Box>
        <Button
          component={RouterLink}
          to="/config/new"
          variant="contained"
          startIcon={<AddIcon />}
        >
          New Event
        </Button>
      </Box>

      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="success">{notice}</Alert>}

      <Stack spacing={2}>
        {events.map((ev) => {
          const products = getEventProducts(ev);
          const latestOpenDay = getLatestOpenedDay(ev.festivalDays);
          const isBusy = busyId === ev.id;

          return (
            <Card key={ev.id}>
              <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                <Stack
                  direction={{ xs: 'column', md: 'row' }}
                  justifyContent="space-between"
                  alignItems={{ xs: 'stretch', md: 'center' }}
                  spacing={2}
                >
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap mb={0.75}>
                      <Typography variant="h6" fontWeight={800}>
                        {ev.festivalName}
                      </Typography>
                      <Chip
                        size="small"
                        color={ev.isPublished === false ? 'default' : 'success'}
                        label={ev.isPublished === false ? 'Draft' : 'Published'}
                      />
                      {latestOpenDay && (
                        <Chip
                          size="small"
                          color="primary"
                          variant="outlined"
                          label={`Check-In Open: ${latestOpenDay.label.split(' - ')[0]}`}
                        />
                      )}
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                      {ev.festivalDays.length} day(s) • {products.length} product(s):{' '}
                      {products.map((p) => `${p.name} (${ev.currency} ${p.price})`).join(', ')}
                    </Typography>
                  </Box>

                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={1}
                    alignItems={{ xs: 'stretch', sm: 'center' }}
                    flexWrap="wrap"
                    useFlexGap
                  >
                    <Button
                      component={RouterLink}
                      to={`/config/${ev.id}`}
                      variant="contained"
                      size="small"
                      startIcon={<EditIcon />}
                      disabled={isBusy}
                    >
                      Configure
                    </Button>
                    <Button
                      component={RouterLink}
                      to={`/config/${ev.id}/distribution`}
                      variant="outlined"
                      size="small"
                      startIcon={<EventAvailableIcon />}
                      disabled={isBusy}
                    >
                      Days & Distribution
                    </Button>
                    <Button
                      variant="outlined"
                      size="small"
                      startIcon={<ContentCopyIcon />}
                      disabled={isBusy}
                      onClick={() => void handleDuplicate(ev)}
                    >
                      Duplicate
                    </Button>
                    {events.length > 1 && (
                      <Button
                        variant="text"
                        color="error"
                        size="small"
                        startIcon={<DeleteOutlineIcon />}
                        disabled={isBusy}
                        onClick={() => void handleDelete(ev)}
                      >
                        Delete
                      </Button>
                    )}
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          );
        })}
      </Stack>
    </Stack>
  );
}
