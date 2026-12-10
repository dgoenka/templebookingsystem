import {
  Alert,
  Box,
  Button,
  CircularProgress,
  FormControlLabel,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import type { FestivalPricingConfig } from '@garba/shared';
import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { AdminConfigForm } from '../components/organisms/AdminConfigForm';
import { staffApi } from '../services/staffApi';

function createNewEventTemplate(): FestivalPricingConfig {
  const webPortalUrl = (
    import.meta.env.VITE_WEB_PORTAL_URL || 'http://localhost:5173'
  ).replace(/\/+$/, '');
  const defaultHero = `${webPortalUrl}/images/garba-hero.jpg`;
  return {
    id: 'new',
    slug: '',
    festivalName: 'New Temple Event',
    tagline: '',
    shortTagline: '',
    description: '',
    heroImageUrl: defaultHero,
    galleryImageUrls: [defaultHero],
    addonLabel: 'Add-On Product',
    products: [
      {
        id: `prod-${Date.now()}`,
        name: 'Add-On Product',
        price: 5,
        isOpenForDistribution: false,
      },
    ],
    isPublished: true,
    displayOrder: 1,
    currency: 'USD',
    adultMinAge: 12,
    childMinAge: 5,
    payerMinAge: 18,
    dayPassAdultPrice: 15,
    dayPassChildPrice: 8,
    allDaysEnabled: true,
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
        isOpenForCheckIn: false,
      },
    ],
  };
}

/**
 * Detail page for configuring a single event (or creating a new event at `/config/new`).
 */
export function AdminEventEditPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isNew = id === 'new';

  const [config, setConfig] = useState<FestivalPricingConfig | null>(() =>
    isNew ? createNewEventTemplate() : null,
  );
  const [loading, setLoading] = useState(!isNew);
  const [error, setError] = useState<string | null>(null);
  const [isPublished, setIsPublished] = useState<boolean>(true);

  useEffect(() => {
    if (config) {
      setIsPublished(config.isPublished !== false);
    }
  }, [config]);

  useEffect(() => {
    if (isNew || !id) {
      setConfig(createNewEventTemplate());
      setLoading(false);
      return;
    }

    let active = true;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const found = await staffApi.getEvent(id);
        if (active) {
          setConfig(found);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load event');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [id, isNew]);

  const savingRef = useRef(false);
  const createKeyRef = useRef<string | null>(null);

  const handleSave = async (updated: Partial<FestivalPricingConfig>) => {
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      if (isNew) {
        createKeyRef.current ??= crypto.randomUUID();
        const created = await staffApi.createEvent(updated, createKeyRef.current);
        createKeyRef.current = null;
        navigate(`/config/${created.id}`, { replace: true });
      } else if (config) {
        const saved = await staffApi.updateEvent(config.id, updated);
        setConfig(saved);
      }
    } finally {
      savingRef.current = false;
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (error || !config) {
    return (
      <Stack spacing={2}>
        <Button component={RouterLink} to="/config" startIcon={<ArrowBackIcon />} sx={{ alignSelf: 'flex-start' }}>
          Back to Events
        </Button>
        <Alert severity="error">{error ?? 'Configuration unavailable'}</Alert>
      </Stack>
    );
  }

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
        <Box
          sx={{
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            alignItems: { xs: 'stretch', sm: 'center' },
            justifyContent: 'space-between',
            gap: 2,
          }}
        >
          <Typography variant="h4" component="h1">
            {isNew ? 'Create New Event' : `Configure: ${config.festivalName}`}
          </Typography>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              px: 2,
              py: 0.75,
              borderRadius: 1,
              border: '1px solid',
              borderColor: isPublished ? 'success.main' : 'divider',
              bgcolor: isPublished ? 'rgba(27, 122, 67, 0.08)' : 'action.hover',
              flexShrink: 0,
            }}
          >
            <FormControlLabel
              control={
                <Switch
                  color="success"
                  checked={isPublished}
                  onChange={(e) => setIsPublished(e.target.checked)}
                  sx={{ transform: 'scale(1.15)', mr: 0.5 }}
                />
              }
              label={
                <Typography variant="subtitle2" fontWeight={700}>
                  Published on Homepage
                </Typography>
              }
              sx={{ m: 0, width: '100%', justifyContent: 'space-between', gap: 1.5 }}
              labelPlacement="start"
            />
          </Box>
        </Box>
      </Box>

      <AdminConfigForm
        key={config.id}
        config={config}
        isPublished={isPublished}
        onSave={handleSave}
      />
    </Stack>
  );
}
