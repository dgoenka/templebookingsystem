import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Stack,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import type { BookingRecord, FestivalPricingConfig } from '@garba/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { BookingConfigurator } from '../components/organisms/BookingConfigurator';
import { ConfirmationReceipt } from '../components/organisms/ConfirmationReceipt';
import { apiClient } from '../services/api';

/**
 * Dedicated ticket booking wizard page (`/book` or `/book/:slug`).
 */
export function BookingPage() {
  const { t } = useTranslation();
  const { slug } = useParams<{ slug?: string }>();
  const [config, setConfig] = useState<FestivalPricingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const cfg = slug ? await apiClient.getEvent(slug) : await apiClient.getConfig();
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
  }, [slug]);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (error || !config) {
    return <Alert severity="error">{error ?? t('booking.configUnavailable')}</Alert>;
  }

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
            {config.festivalName}
          </Typography>
        </Box>
      </Box>

      {confirmedBooking ? (
        <ConfirmationReceipt
          booking={confirmedBooking}
          config={config}
          onBookAnother={() => setConfirmedBooking(null)}
        />
      ) : (
        <BookingConfigurator config={config} onBookingConfirmed={setConfirmedBooking} />
      )}
    </Stack>
  );
}
