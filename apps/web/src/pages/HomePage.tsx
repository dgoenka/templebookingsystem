import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import ConfirmationNumberIcon from '@mui/icons-material/ConfirmationNumber';
import SearchIcon from '@mui/icons-material/Search';
import type { BookingRecord } from '@garba/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { ConfirmationReceipt } from '../components/organisms/ConfirmationReceipt';
import { useFestivalConfig } from '../hooks/useFestivalConfig';
import { apiClient } from '../services/api';

/**
 * Customer-facing landing homepage with a prominent "Buy Garba Tickets" CTA
 * and optional confirmation-code lookup.
 */
export function HomePage() {
  const { t } = useTranslation();
  const { config, loading, error } = useFestivalConfig();
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);
  const [lookupCode, setLookupCode] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupCode.trim()) return;
    setLookupError(null);
    try {
      const record = await apiClient.getBookingByCode(lookupCode);
      setConfirmedBooking(record);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Booking not found');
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
    return <Alert severity="error">{error ?? 'Configuration unavailable'}</Alert>;
  }

  return (
    <Stack spacing={4}>
      <Paper
        elevation={0}
        sx={{
          p: { xs: 3, sm: 5 },
          borderRadius: 4,
          color: '#FFFFFF',
          background: 'linear-gradient(135deg, #6B1D2F 0%, #B83B1D 55%, #D98200 100%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: 3,
        }}
      >
        <Box sx={{ maxWidth: 640 }}>
          <Chip
            label={t('hero.badge')}
            size="small"
            sx={{ bgcolor: 'rgba(255,255,255,0.2)', color: '#FFF', mb: 1.5 }}
          />
          <Typography
            variant="h3"
            component="h1"
            gutterBottom
            sx={{ fontSize: { xs: '1.85rem', sm: '2.5rem' } }}
          >
            {config.festivalName}
          </Typography>
          <Typography variant="body1" sx={{ opacity: 0.92, mb: 3 }}>
            {t('hero.subheading')}
          </Typography>

          <Button
            component={RouterLink}
            to="/book"
            variant="contained"
            size="large"
            startIcon={<ConfirmationNumberIcon />}
            sx={{
              bgcolor: '#FFD54F',
              color: '#4A101E',
              fontWeight: 800,
              px: 3.5,
              py: 1.5,
              fontSize: '1.05rem',
              '&:hover': { bgcolor: '#FFE082' },
            }}
          >
            Buy Garba Tickets
          </Button>
        </Box>

        <Paper
          component="form"
          onSubmit={handleLookup}
          sx={{
            p: 2,
            width: { xs: '100%', sm: 380 },
            bgcolor: 'rgba(255,255,255,0.96)',
            color: 'text.primary',
          }}
        >
          <Typography variant="subtitle2" fontWeight={700} gutterBottom>
            {t('confirmation.lookupTitle')}
          </Typography>
          <Stack direction="row" spacing={1}>
            <TextField
              size="small"
              fullWidth
              placeholder={t('confirmation.lookupPlaceholder')}
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value)}
            />
            <Button type="submit" variant="contained" size="small" startIcon={<SearchIcon />}>
              {t('confirmation.lookupButton')}
            </Button>
          </Stack>
          {lookupError && (
            <Typography variant="caption" color="error" sx={{ mt: 0.5, display: 'block' }}>
              {lookupError}
            </Typography>
          )}
        </Paper>
      </Paper>

      {confirmedBooking && (
        <ConfirmationReceipt
          booking={confirmedBooking}
          config={config}
          onBookAnother={() => setConfirmedBooking(null)}
        />
      )}
    </Stack>
  );
}
