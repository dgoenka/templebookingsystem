import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardMedia,
  Chip,
  CircularProgress,
  Grid2 as Grid,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ConfirmationNumberIcon from '@mui/icons-material/ConfirmationNumber';
import SearchIcon from '@mui/icons-material/Search';
import type { BookingRecord, FestivalPricingConfig } from '@garba/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { formatCurrency } from '../components/atoms/PriceTag';
import { ConfirmationReceipt } from '../components/organisms/ConfirmationReceipt';
import { apiClient } from '../services/api';

/**
 * Customer-facing landing homepage rendering published temple events from the CMS
 * (with imagery, rich descriptions, and "Buy Tickets" CTAs) plus booking lookup.
 */
export function HomePage() {
  const { t } = useTranslation();
  const [events, setEvents] = useState<FestivalPricingConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);
  const [lookupCode, setLookupCode] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await apiClient.listPublishedEvents();
        if (active) setEvents(list);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load events');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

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

  if (error || events.length === 0) {
    return <Alert severity="error">{error ?? 'No published events available'}</Alert>;
  }

  const primaryEvent = events[0];

  return (
    <Stack spacing={4}>
      {events.map((ev, index) => {
        const activeDays = ev.festivalDays.filter((d) => d.isActive);
        const gallery = (ev.galleryImageUrls ?? []).filter(
          (url) => url && url !== ev.heroImageUrl,
        );
        const isGarba = /garba|navratri/i.test(ev.festivalName);

        return (
          <Card
            key={ev.id}
            elevation={index === 0 ? 3 : 1}
            sx={{ overflow: 'hidden', borderRadius: 4 }}
          >
            {ev.heroImageUrl && (
              <Box sx={{ position: 'relative' }}>
                <CardMedia
                  component="img"
                  image={ev.heroImageUrl}
                  alt={ev.festivalName}
                  sx={{
                    height: { xs: 210, sm: 300, md: 340 },
                    objectFit: 'cover',
                  }}
                />
                <Box
                  sx={{
                    position: 'absolute',
                    inset: 0,
                    background:
                      'linear-gradient(180deg, rgba(20,6,10,0.12) 0%, rgba(74,16,30,0.88) 100%)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'flex-end',
                    p: { xs: 2.5, sm: 4 },
                    color: '#FFFFFF',
                  }}
                >
                  <Box sx={{ mb: 1 }}>
                    <Chip
                      label={ev.tagline || t('hero.badge')}
                      size="small"
                      sx={{ bgcolor: 'rgba(255,255,255,0.2)', color: '#FFF' }}
                    />
                  </Box>
                  <Typography
                    variant="h3"
                    component={index === 0 ? 'h1' : 'h2'}
                    fontWeight={800}
                    sx={{ fontSize: { xs: '1.65rem', sm: '2.35rem' } }}
                  >
                    {ev.festivalName}
                  </Typography>
                </Box>
              </Box>
            )}

            <CardContent sx={{ p: { xs: 2.5, sm: 4 } }}>
              <Stack spacing={2.5}>
                {!ev.heroImageUrl && (
                  <Box>
                    {ev.tagline && (
                      <Chip label={ev.tagline} size="small" color="primary" sx={{ mb: 1 }} />
                    )}
                    <Typography variant="h4" component={index === 0 ? 'h1' : 'h2'} fontWeight={800}>
                      {ev.festivalName}
                    </Typography>
                  </Box>
                )}

                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  <Chip
                    size="small"
                    icon={<CalendarMonthIcon />}
                    label={
                      activeDays.length > 0
                        ? `${activeDays.length} Day${activeDays.length > 1 ? 's' : ''} (${activeDays[0].date}${
                            activeDays.length > 1 ? ` – ${activeDays[activeDays.length - 1].date}` : ''
                          })`
                        : 'Dates TBD'
                    }
                  />
                  <Chip
                    size="small"
                    color="primary"
                    variant="outlined"
                    label={`From ${formatCurrency(ev.dayPassAdultPrice, ev.currency)} / person`}
                  />
                  {ev.addonLabel && (
                    <Chip
                      size="small"
                      variant="outlined"
                      label={`${ev.addonLabel}: ${formatCurrency(ev.dandiyaStickPrice, ev.currency)}`}
                    />
                  )}
                </Stack>

                {ev.description && (
                  <Stack spacing={1.25}>
                    {ev.description.split(/\n\s*\n/).map((para, pIdx) => (
                      <Typography key={pIdx} variant="body1" color="text.secondary" lineHeight={1.65}>
                        {para.trim()}
                      </Typography>
                    ))}
                  </Stack>
                )}

                {gallery.length > 0 && (
                  <Grid container spacing={2}>
                    {gallery.map((imgUrl, gIdx) => (
                      <Grid key={`${imgUrl}-${gIdx}`} size={{ xs: 12, sm: 6, md: 4 }}>
                        <Box
                          component="img"
                          src={imgUrl}
                          alt={`${ev.festivalName} highlight ${gIdx + 1}`}
                          sx={{
                            width: '100%',
                            height: 180,
                            objectFit: 'cover',
                            borderRadius: 2.5,
                            display: 'block',
                          }}
                        />
                      </Grid>
                    ))}
                  </Grid>
                )}

                <Box>
                  <Button
                    component={RouterLink}
                    to={`/book/${ev.slug || ev.id}`}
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
                    {isGarba ? 'Buy Garba Tickets' : `Buy Tickets — ${ev.festivalName}`}
                  </Button>
                </Box>
              </Stack>
            </CardContent>
          </Card>
        );
      })}

      {/* Stacked vertically below event cards */}
      <Paper
        component="form"
        onSubmit={handleLookup}
        elevation={1}
        sx={{
          p: 2.5,
          width: { xs: '100%', sm: 420 },
          bgcolor: 'background.paper',
        }}
      >
        <Typography variant="subtitle1" fontWeight={700} gutterBottom>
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

      {confirmedBooking && (
        <ConfirmationReceipt
          booking={confirmedBooking}
          config={primaryEvent}
          onBookAnother={() => setConfirmedBooking(null)}
        />
      )}
    </Stack>
  );
}
