import { Alert, Box, Button, Chip, CircularProgress, Stack, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import type { FestivalPricingConfig } from '@garba/shared';
import { useCallback, useEffect, useState } from 'react';
import { AdminConfigForm } from '../components/organisms/AdminConfigForm';
import { staffApi } from '../services/staffApi';

const NEW_EVENT_TEMPLATE: FestivalPricingConfig = {
  id: 'new',
  slug: '',
  festivalName: 'New Temple Event',
  tagline: '',
  shortTagline: '',
  description: '',
  heroImageUrl: '/images/garba-hero.jpg',
  galleryImageUrls: ['/images/garba-hero.jpg'],
  addonLabel: 'Add-On Product',
  isPublished: true,
  displayOrder: 1,
  currency: 'USD',
  adultMinAge: 12,
  childMinAge: 5,
  payerMinAge: 18,
  dayPassAdultPrice: 15,
  dayPassChildPrice: 8,
  allDaysAdultPrice: 50,
  allDaysChildPrice: 25,
  familyPassPrice: 40,
  familyPassAdults: 2,
  familyPassChildren: 2,
  dandiyaStickPrice: 5,
  festivalDays: [
    {
      id: `day-${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      label: 'Day 1',
      isActive: true,
    },
  ],
};

/**
 * Multi-event CMS page allowing Admin users to add/edit events, descriptions,
 * images, add-on products, cost structures, age thresholds, and dates.
 */
export function AdminConfigPage() {
  const [events, setEvents] = useState<FestivalPricingConfig[]>([]);
  const [selectedId, setSelectedId] = useState<string>('new');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(async (preferId?: string) => {
    try {
      setError(null);
      const list = await staffApi.listAllEvents();
      setEvents(list);
      if (preferId && list.some((e) => e.id === preferId)) {
        setSelectedId(preferId);
      } else if (list.length > 0) {
        setSelectedId((prev) => (list.some((e) => e.id === prev) ? prev : list[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load events');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const activeConfig =
    selectedId === 'new'
      ? NEW_EVENT_TEMPLATE
      : events.find((e) => e.id === selectedId) ?? events[0] ?? null;

  const handleSave = async (updated: Partial<FestivalPricingConfig>) => {
    if (selectedId === 'new') {
      const created = await staffApi.createEvent(updated);
      await loadEvents(created.id);
    } else if (activeConfig) {
      const saved = await staffApi.updateEvent(activeConfig.id, updated);
      await loadEvents(saved.id);
    }
  };

  const handleDelete = async () => {
    if (!activeConfig || activeConfig.id === 'new' || events.length <= 1) return;
    try {
      await staffApi.deleteEvent(activeConfig.id);
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete event');
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!activeConfig) {
    return <Alert severity="error">{error ?? 'Configuration unavailable'}</Alert>;
  }

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h4" component="h1">
          Events & Pricing CMS
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Add events with custom dates, descriptions, images, add-on products, and cost structures.
        </Typography>
      </Box>

      {error && <Alert severity="error">{error}</Alert>}

      <Stack direction="row" spacing={1} flexWrap="wrap" alignItems="center" useFlexGap>
        {events.map((ev) => (
          <Chip
            key={ev.id}
            clickable
            color={selectedId === ev.id ? 'primary' : 'default'}
            variant={selectedId === ev.id ? 'filled' : 'outlined'}
            label={`${ev.festivalName}${ev.isPublished === false ? ' (Draft)' : ''}`}
            onClick={() => setSelectedId(ev.id)}
          />
        ))}
        <Button
          size="small"
          variant={selectedId === 'new' ? 'contained' : 'outlined'}
          startIcon={<AddIcon />}
          onClick={() => setSelectedId('new')}
        >
          New Event
        </Button>
        {selectedId !== 'new' && events.length > 1 && (
          <Button
            size="small"
            color="error"
            variant="text"
            startIcon={<DeleteOutlineIcon />}
            onClick={handleDelete}
          >
            Delete Event
          </Button>
        )}
      </Stack>

      <AdminConfigForm key={activeConfig.id} config={activeConfig} onSave={handleSave} />
    </Stack>
  );
}
