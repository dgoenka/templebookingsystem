import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Stack,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import {
  resolveLocalizedEventConfig,
  type BookingRecord,
  type FestivalPricingConfig,
} from '@garba/shared';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { BookingConfigurator } from '../components/organisms/BookingConfigurator';
import { ConfirmationReceipt } from '../components/organisms/ConfirmationReceipt';
import { apiClient } from '../services/api';
import { clearLastBooking, loadLastBooking, saveLastBooking } from '../utils/lastBooking';

/**
 * Dedicated ticket booking wizard page (`/book` or `/book/:slug`).
 */
export function BookingPage() {
  const { t, i18n } = useTranslation();
  const { slug } = useParams<{ slug?: string }>();
  const [config, setConfig] = useState<FestivalPricingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);
  // Most recent confirmed pass persisted in the browser: returning to the
  // booking page (or refreshing) still shows it, with Start Over clearing it.
  const [savedBooking, setSavedBooking] = useState(() => loadLastBooking());

  const handleBookingConfirmed = (booking: BookingRecord) => {
    setConfirmedBooking(booking);
    if (config) {
      saveLastBooking(booking, config);
      setSavedBooking(loadLastBooking());
    }
  };

  const handleBookAnother = () => {
    setConfirmedBooking(null);
    setSavedBooking(null);
    clearLastBooking();
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        // Server-side locale projection: payload arrives already localized
        // (and without the full translations map) for the active language.
        const cfg = slug
          ? await apiClient.getEvent(slug, i18n.language)
          : await apiClient.getConfig(i18n.language);
        if (active) setConfig(cfg);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Configuration unavailable');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [slug, i18n.language]);

  const localizedConfig = useMemo(
    () => (config ? resolveLocalizedEventConfig(config, i18n.language) : null),
    [config, i18n.language],
  );

  // Confirmation replaces the form in place: jump straight to the top
  // (instant, no smooth scroll) so the pass is visible immediately.
  useEffect(() => {
    if (confirmedBooking) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [confirmedBooking]);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (error || !localizedConfig) {
    return <Alert severity="error">{error ?? t('booking.configUnavailable')}</Alert>;
  }

  const savedMatchesPage =
    savedBooking !== null &&
    (!slug || savedBooking.config.slug === slug || savedBooking.config.id === localizedConfig.id);
  const savedLocalizedConfig = savedBooking
    ? resolveLocalizedEventConfig(savedBooking.config, i18n.language)
    : null;

  return (
    <Stack spacing={3}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
        <Box>
          <Button
            component={RouterLink}
            to="/"
            size="small"
            startIcon={<ArrowBackIcon />}
            sx={{ mb: 0.5, px: 0 }}
          >
            {t('booking.backToHome')}
          </Button>
          <Typography variant="h4" component="h1" fontWeight={800}>
            {t('booking.pageTitle')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {localizedConfig.festivalName}
          </Typography>
        </Box>
      </Box>

      {confirmedBooking ? (
        <ConfirmationReceipt
          booking={confirmedBooking}
          config={localizedConfig}
          onBookAnother={handleBookAnother}
        />
      ) : savedMatchesPage && savedLocalizedConfig ? (
        <ConfirmationReceipt
          booking={savedBooking.booking}
          config={savedLocalizedConfig}
          onBookAnother={handleBookAnother}
        />
      ) : (
        <BookingConfigurator
          key={localizedConfig.id}
          config={localizedConfig}
          onBookingConfirmed={handleBookingConfirmed}
        />
      )}
    </Stack>
  );
}
