import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Stack,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import type { BookingRecord } from '@garba/shared';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { BookingConfigurator } from '../components/organisms/BookingConfigurator';
import { ConfirmationReceipt } from '../components/organisms/ConfirmationReceipt';
import { useFestivalConfig } from '../hooks/useFestivalConfig';

/**
 * Dedicated ticket booking wizard page (`/book`).
 */
export function BookingPage() {
  const { config, loading, error } = useFestivalConfig();
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);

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
            Back to Home
          </Button>
          <Typography variant="h4" component="h1" fontWeight={800}>
            Buy Garba Tickets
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
