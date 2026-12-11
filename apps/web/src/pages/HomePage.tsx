import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardMedia,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  Grid2 as Grid,
  IconButton,
  Link,
  Paper,
  Skeleton,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import ConfirmationNumberIcon from '@mui/icons-material/ConfirmationNumber';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import SearchIcon from '@mui/icons-material/Search';
import {
  resolveLocalizedEventConfig,
  type BookingRecord,
  type FestivalPricingConfig,
} from '@garba/shared';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { ConfirmationReceipt } from '../components/organisms/ConfirmationReceipt';
import { apiClient } from '../services/api';
import { hasMeaningfulBookingProgress, loadBookingProgress } from '../utils/bookingProgress';

// QR decoding loads only when a visitor actually opens the scanner.
const QrScannerDialog = lazy(() =>
  import('../components/molecules/QrScannerDialog').then((m) => ({
    default: m.QrScannerDialog,
  })),
);

const MAX_SYNOPSIS_LENGTH = 210;

function buildSynopsis(description: string, maxLength = MAX_SYNOPSIS_LENGTH): {
  text: string;
  isTruncated: boolean;
} {
  const normalized = description.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) {
    return { text: normalized, isTruncated: false };
  }
  const slice = normalized.slice(0, maxLength);
  const lastSpace = slice.lastIndexOf(' ');
  const trimmed = (lastSpace > maxLength * 0.6 ? slice.slice(0, lastSpace) : slice).trim();
  return { text: `${trimmed}...`, isTruncated: true };
}

const INTL_LOCALE_MAP: Record<string, string> = {
  en: 'en-US',
  hi: 'hi-IN',
  gu: 'gu-IN',
  bn: 'bn-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
};

function formatEventDatesLabel(
  ev: FestivalPricingConfig,
  t: (key: string, options?: Record<string, unknown>) => string,
  language: string,
): string {
  const activeDays = ev.festivalDays.filter((d) => d.isActive);
  if (activeDays.length === 0) return t('home.datesTbd');

  const startStr = activeDays[0].date;
  const endStr = activeDays[activeDays.length - 1].date;
  const startDate = new Date(`${startStr}T00:00:00`);
  const endDate = new Date(`${endStr}T00:00:00`);

  let range = activeDays.length > 1 ? `${startStr} – ${endStr}` : startStr;
  if (!Number.isNaN(startDate.getTime()) && !Number.isNaN(endDate.getTime())) {
    const intlLocale = INTL_LOCALE_MAP[language] ?? 'en-US';
    const formatter = new Intl.DateTimeFormat(intlLocale, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    if (activeDays.length > 1 && startStr !== endStr) {
      range =
        typeof formatter.formatRange === 'function'
          ? formatter.formatRange(startDate, endDate)
          : `${formatter.format(startDate)} – ${formatter.format(endDate)}`;
    } else {
      range = formatter.format(startDate);
    }
  }

  return `${t('home.daysCount', { count: activeDays.length })} • ${range}`;
}

/**
 * Customer-facing landing homepage:
 * 1. Prominent booking lookup at the top.
 * 2. Eye-catching published temple event cards below with concise synopses and
 *    a fixed-height, always-scrollable "Read more" description dialog.
 */
export function HomePage() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [events, setEvents] = useState<FestivalPricingConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);
  const [lookupCode, setLookupCode] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [readMoreEvent, setReadMoreEvent] = useState<FestivalPricingConfig | null>(null);
  const [readMoreOpen, setReadMoreOpen] = useState(false);
  const [gallerySlide, setGallerySlide] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const [drawerDragY, setDrawerDragY] = useState(0);
  const [isDraggingDrawer, setIsDraggingDrawer] = useState(false);
  const dragStartYRef = useRef<number | null>(null);
  // Carousel swipe: live drag offset (px) + pointer start, so slides follow
  // the finger/mouse and snap on release instead of swapping on touch-end.
  const [galleryDragOffset, setGalleryDragOffset] = useState(0);
  const galleryDragStartRef = useRef<{ x: number; pointerId: number } | null>(null);
  const galleryViewportRef = useRef<HTMLDivElement | null>(null);
  const galleryHoverRef = useRef(false);

  // Auto-advance the event-detail carousel every 3s while the modal/drawer
  // is open; pauses during drag/hover, resets after manual navigation,
  // and respects prefers-reduced-motion.
  useEffect(() => {
    if (!readMoreOpen || !readMoreEvent) return;
    const gallery = Array.from(
      new Set((readMoreEvent.galleryImageUrls ?? []).filter(Boolean)),
    );
    if (gallery.length <= 1) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (carouselPaused) return;
    const id = setInterval(() => {
      if (galleryDragStartRef.current !== null || galleryHoverRef.current) return;
      setGallerySlide((prev) => (prev + 1) % gallery.length);
    }, 3000);
    return () => clearInterval(id);
  }, [readMoreOpen, readMoreEvent, gallerySlide, carouselPaused]);

  const openReadMore = (ev: FestivalPricingConfig) => {
    setDrawerDragY(0);
    setIsDraggingDrawer(false);
    setGallerySlide(0);
    setCarouselPaused(false);
    setGalleryDragOffset(0);
    setReadMoreEvent(ev);
    setReadMoreOpen(true);
  };

  const closeReadMore = () => {
    setIsDraggingDrawer(false);
    setDrawerDragY(0);
    setReadMoreOpen(false);
  };

  const handleDrawerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartYRef.current = e.clientY;
    setIsDraggingDrawer(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleDrawerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const delta = Math.max(0, e.clientY - dragStartYRef.current);
    setDrawerDragY(delta);
  };

  const handleDrawerPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const delta = Math.max(0, e.clientY - dragStartYRef.current);
    dragStartYRef.current = null;
    setIsDraggingDrawer(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (delta > 80 || delta < 4) {
      closeReadMore();
    } else {
      setDrawerDragY(0);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        // Server-side locale projection keeps payloads small and localized.
        const list = await apiClient.listPublishedEvents(i18n.language);
        if (active) setEvents(list);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : t('home.loadError'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i18n.language]);

  const performLookup = async (code: string) => {
    if (!code.trim()) return;
    setLookupError(null);
    try {
      const record = await apiClient.getBookingByCode(code);
      setConfirmedBooking(record);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : t('home.bookingNotFound'));
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLookup(lookupCode);
  };

  const localizedEvents = useMemo(
    () => events.map((ev) => resolveLocalizedEventConfig(ev, i18n.language)),
    [events, i18n.language],
  );

  if (loading) {
    return (
      <Stack spacing={2} aria-busy="true">
        <Skeleton variant="rectangular" height={220} sx={{ borderRadius: 2 }} />
        <Skeleton variant="text" width="60%" height={40} />
        <Skeleton variant="text" width="40%" />
        <Skeleton variant="rectangular" height={120} sx={{ borderRadius: 2 }} />
        <Typography variant="body2" color="text.secondary" align="center">
          {t('booking.wakingUp')}
        </Typography>
      </Stack>
    );
  }

  if (error || localizedEvents.length === 0) {
    return <Alert severity="error">{error ?? t('home.noEvents')}</Alert>;
  }

  const primaryEvent = localizedEvents[0];
  const matchedBookingEvent = confirmedBooking
    ? localizedEvents.find((e) => e.id === confirmedBooking.eventId) ?? primaryEvent
    : primaryEvent;

  return (
    <Stack spacing={{ xs: 1.5, sm: 3.5 }}>
      <Box>
        <Typography
          variant="h4"
          component="h1"
          fontWeight={800}
          color="primary.main"
          sx={{ fontSize: { xs: '1.45rem', sm: '2.125rem' } }}
        >
          {t('home.heading')}
        </Typography>
      </Box>

      {/* Top Quick Booking Search */}
      <Paper
        component="form"
        onSubmit={handleLookup}
        elevation={2}
        sx={{
          p: { xs: 1.75, sm: 3 },
          borderRadius: 1.5,
          background:
            'linear-gradient(135deg, rgba(107, 29, 47, 0.96) 0%, rgba(145, 42, 62, 0.94) 65%, rgba(196, 118, 28, 0.9) 100%)',
          color: '#FFFFFF',
        }}
      >
        <Grid container spacing={{ xs: 1.25, sm: 2 }} alignItems="center">
          <Grid size={{ xs: 12, md: 6 }}>
            <Typography variant="subtitle1" fontWeight={800} sx={{ fontSize: { xs: '1rem', sm: '1.2rem' } }}>
              {t('confirmation.lookupTitle')}
            </Typography>
            <Typography
              variant="body2"
              sx={{ color: 'rgba(255,255,255,0.86)', display: { xs: 'none', sm: 'block' } }}
            >
              {t('home.lookupSubtitle')}
            </Typography>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <Stack direction="row" spacing={1}>
              <TextField
                fullWidth
                placeholder={t('confirmation.lookupPlaceholder')}
                inputProps={{ 'aria-label': t('confirmation.lookupPlaceholder') }}
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
                sx={{
                  height: 44,
                  bgcolor: '#FFFFFF',
                  borderRadius: 1,
                  '& .MuiOutlinedInput-notchedOutline': { borderColor: 'transparent' },
                  '& .MuiOutlinedInput-root': { height: '100%' },
                  '& .MuiInputBase-input': { height: '100%', boxSizing: 'border-box' },
                }}
              />
              <Button
                type="submit"
                variant="contained"
                size="medium"
                aria-label={t('confirmation.lookupButton')}
                sx={{
                  height: 44,
                  bgcolor: '#FFD54F',
                  color: '#4A101E',
                  fontWeight: 800,
                  whiteSpace: 'nowrap',
                  minWidth: { xs: 42, sm: 'auto' },
                  px: { xs: 1.25, sm: 2.5 },
                  flexShrink: 0,
                  gap: { xs: 0, sm: 0.75 },
                  '&:hover': { bgcolor: '#FFE082' },
                }}
              >
                <SearchIcon fontSize="small" />
                <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                  {t('confirmation.lookupButton')}
                </Box>
              </Button>
              <Button
                type="button"
                variant="outlined"
                size="medium"
                aria-label={t('home.scanQr')}
                onClick={() => setScannerOpen(true)}
                sx={{
                  height: 44,
                  borderColor: 'rgba(255, 255, 255, 0.5)',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  minWidth: { xs: 42, sm: 'auto' },
                  px: { xs: 1.25, sm: 2.25 },
                  flexShrink: 0,
                  gap: { xs: 0, sm: 0.75 },
                  '&:hover': {
                    borderColor: '#FFFFFF',
                    bgcolor: 'rgba(255, 255, 255, 0.12)',
                  },
                }}
              >
                <QrCodeScannerIcon fontSize="small" />
                <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                  {t('home.scanQr')}
                </Box>
              </Button>
            </Stack>
            {lookupError && (
              <Typography variant="caption" sx={{ mt: 0.75, display: 'block', color: '#FFE082' }}>
                {lookupError}
              </Typography>
            )}
          </Grid>
        </Grid>
      </Paper>

      {confirmedBooking && (
        <ConfirmationReceipt
          booking={confirmedBooking}
          config={matchedBookingEvent}
          onBookAnother={() => setConfirmedBooking(null)}
        />
      )}

      {/* Events List */}
      <Stack spacing={{ xs: 1.75, sm: 3 }}>
        {localizedEvents.map((ev, index) => {
          const synopsis = ev.description ? buildSynopsis(ev.description) : null;
          const hasSavedProgress = hasMeaningfulBookingProgress(loadBookingProgress(ev.id));

          const shortBadge = ev.shortTagline || ev.tagline || t('hero.badge');

          const buyButton = (
            <Button
              component={RouterLink}
              to={`/book/${ev.slug || ev.id}`}
              variant="contained"
              size="medium"
              startIcon={<ConfirmationNumberIcon />}
              sx={{
                bgcolor: '#FFD54F',
                color: '#4A101E',
                fontWeight: 800,
                px: { xs: 2, sm: 2.75 },
                py: { xs: 0.75, sm: 1.1 },
                fontSize: { xs: '0.875rem', sm: '0.975rem' },
                whiteSpace: 'nowrap',
                flexShrink: 0,
                boxShadow: 3,
                '&:hover': { bgcolor: '#FFE082' },
              }}
            >
              {t('home.buyPasses')}
            </Button>
          );

          const heroTitle = (
            <Typography
              variant="h3"
              component="h2"
              fontWeight={800}
              sx={{
                fontSize: { xs: '1.3rem', sm: '2.2rem' },
                lineHeight: 1.2,
              }}
            >
              {ev.festivalName}
            </Typography>
          );

          const heroChips = (
            <Stack
              direction="row"
              spacing={0.75}
              alignItems="flex-start"
              flexWrap="wrap"
              useFlexGap
              sx={{ minWidth: 0, flex: 1 }}
            >
              <Chip
                label={shortBadge}
                size="small"
                sx={{
                  bgcolor: 'rgba(255, 255, 255, 0.16)',
                  color: '#FFFFFF',
                  border: '1px solid rgba(255, 255, 255, 0.3)',
                  backdropFilter: 'blur(6px)',
                  fontWeight: 600,
                  fontSize: { xs: '0.72rem', sm: '0.78rem' },
                  height: { xs: 24, sm: 26 },
                  maxWidth: '100%',
                  '& .MuiChip-label': {
                    px: { xs: 1, sm: 1.25 },
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  },
                }}
              />
            </Stack>
          );

          return (
            <Card
              key={ev.id}
              elevation={index === 0 ? 4 : 2}
              sx={{
                overflow: 'hidden',
                borderRadius: 1.5,
                border: '1px solid',
                borderColor: 'rgba(107, 29, 47, 0.14)',
                transition: 'transform 0.2s ease, box-shadow 0.2s ease',
                '&:hover': {
                  transform: 'translateY(-2px)',
                  boxShadow: 6,
                },
              }}
            >
              {ev.heroImageUrl && (
                <Box sx={{ position: 'relative' }}>
                  <CardMedia
                    component="img"
                    image={ev.heroImageUrl}
                    alt={ev.festivalName}
                    loading="lazy"
                    decoding="async"
                    sx={{
                      height: { xs: 195, sm: 280, md: 320 },
                      objectFit: 'cover',
                    }}
                  />
                  {hasSavedProgress && (
                    <Chip
                      label={t('home.savedProgress')}
                      size="small"
                      sx={{
                        position: 'absolute',
                        top: { xs: 12, sm: 16 },
                        right: { xs: 12, sm: 16 },
                        zIndex: 2,
                        bgcolor: 'rgba(20, 6, 10, 0.72)',
                        color: '#FFFFFF',
                        border: '1px solid rgba(255, 255, 255, 0.32)',
                        backdropFilter: 'blur(6px)',
                        fontWeight: 600,
                      }}
                    />
                  )}
                  <Box
                    sx={{
                      position: 'absolute',
                      inset: 0,
                      background:
                        'linear-gradient(180deg, rgba(20,6,10,0.08) 0%, rgba(74,16,30,0.92) 100%)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'flex-end',
                      gap: { xs: 1, sm: 1.5 },
                      p: { xs: 2, sm: 3.5 },
                      color: '#FFFFFF',
                    }}
                  >
                    {isMobile ? (
                      <>
                        {heroTitle}
                        <Box
                          sx={{
                            display: 'flex',
                            flexDirection: 'row',
                            alignItems: 'flex-start',
                            justifyContent: 'space-between',
                            gap: 1.5,
                            width: '100%',
                          }}
                        >
                          {heroChips}
                          {buyButton}
                        </Box>
                      </>
                    ) : (
                      <Box
                        sx={{
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'flex-start',
                          justifyContent: 'space-between',
                          gap: 2,
                          width: '100%',
                        }}
                      >
                        <Stack spacing={1.25} sx={{ minWidth: 0, flex: 1 }}>
                          {heroTitle}
                          {heroChips}
                        </Stack>
                        {buyButton}
                      </Box>
                    )}
                  </Box>
                </Box>
              )}

              <CardContent sx={{ p: { xs: 1.75, sm: 3.5 } }}>
                <Stack spacing={{ xs: 0.75, sm: 1.5 }}>
                  {!ev.heroImageUrl && (
                    <Stack
                      direction={{ xs: 'column', sm: 'row' }}
                      alignItems={{ xs: 'flex-start', sm: 'center' }}
                      justifyContent="space-between"
                      spacing={2}
                    >
                      <Box>
                        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 1 }}>
                          {ev.tagline && <Chip label={ev.tagline} size="small" color="primary" />}
                          {hasSavedProgress && (
                            <Chip label={t('home.savedProgress')} size="small" color="info" variant="outlined" />
                          )}
                        </Stack>
                        <Typography variant="h4" component="h2" fontWeight={800}>
                          {ev.festivalName}
                        </Typography>
                      </Box>
                      {buyButton}
                    </Stack>
                  )}

                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    <Chip
                      size="small"
                      icon={<CalendarMonthIcon />}
                      label={formatEventDatesLabel(ev, t, i18n.language)}
                    />
                  </Stack>

                  {synopsis && (
                    <Typography variant="body1" color="text.secondary" lineHeight={1.65}>
                      {synopsis.text}{' '}
                      <Link
                        component="button"
                        type="button"
                        underline="hover"
                        onClick={() => openReadMore(ev)}
                        sx={{
                          fontWeight: 700,
                          color: 'primary.main',
                          verticalAlign: 'baseline',
                          cursor: 'pointer',
                        }}
                      >
                        {t('home.readMore')}
                      </Link>
                    </Typography>
                  )}
                </Stack>
              </CardContent>
            </Card>
          );
        })}
      </Stack>

      {/* Read More: Bottom Drawer on mobile, fixed-size scrollable Dialog on desktop */}
      {(() => {
        const scrollableStyles = {
          overflowY: 'scroll' as const,
          scrollbarGutter: 'stable',
          '&::-webkit-scrollbar': {
            width: '10px',
            display: 'block',
          },
          '&::-webkit-scrollbar-track': {
            backgroundColor: 'rgba(107, 29, 47, 0.06)',
            borderRadius: '6px',
          },
          '&::-webkit-scrollbar-thumb': {
            backgroundColor: 'rgba(107, 29, 47, 0.35)',
            borderRadius: '6px',
          },
          '&::-webkit-scrollbar-thumb:hover': {
            backgroundColor: 'rgba(107, 29, 47, 0.55)',
          },
        };

        const headerContent = readMoreEvent ? (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 1.5,
            }}
          >
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="h6" fontWeight={800} sx={{ lineHeight: 1.25 }}>
                {readMoreEvent.festivalName}
              </Typography>
              {readMoreEvent.tagline && (
                <Chip
                  label={readMoreEvent.tagline}
                  size="small"
                  color="primary"
                  sx={{
                    mt: 0.75,
                    height: 'auto',
                    maxWidth: '100%',
                    py: 0.35,
                    '& .MuiChip-label': {
                      whiteSpace: 'normal',
                      lineHeight: 1.3,
                    },
                  }}
                />
              )}
            </Box>
            <IconButton
              aria-label="Close"
              onClick={closeReadMore}
              size="small"
              sx={{ flexShrink: 0 }}
            >
              <CloseIcon />
            </IconButton>
          </Box>
        ) : null;

        const modalGallery = readMoreEvent
          ? Array.from(new Set((readMoreEvent.galleryImageUrls ?? []).filter(Boolean)))
          : [];
        const safeSlideIndex =
          modalGallery.length > 0 ? Math.min(gallerySlide, modalGallery.length - 1) : 0;

        const bodyContent = readMoreEvent ? (
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Chip
                size="small"
                icon={<CalendarMonthIcon />}
                label={formatEventDatesLabel(readMoreEvent, t, i18n.language)}
              />
            </Stack>
            {modalGallery.length > 0 && (
              <Box
                sx={{
                  width: '100%',
                  display: 'flex',
                  justifyContent: 'center',
                }}
              >
               <Box sx={{ width: 'min(440px, 100%)' }}>
                <Box
                  ref={galleryViewportRef}
                  onPointerEnter={() => {
                    galleryHoverRef.current = true;
                  }}
                  onPointerLeave={() => {
                    galleryHoverRef.current = false;
                  }}
                  role="region"
                  aria-roledescription="carousel"
                  aria-label={`${readMoreEvent.festivalName} photos`}
                  onPointerDown={(e) => {
                    if (modalGallery.length <= 1) return;
                    // Arrows/buttons handle their own clicks.
                    if ((e.target as HTMLElement).closest('button')) return;
                    galleryDragStartRef.current = { x: e.clientX, pointerId: e.pointerId };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    const start = galleryDragStartRef.current;
                    if (!start || start.pointerId !== e.pointerId) return;
                    setGalleryDragOffset(e.clientX - start.x);
                  }}
                  onPointerUp={(e) => {
                    const start = galleryDragStartRef.current;
                    galleryDragStartRef.current = null;
                    if (!start || start.pointerId !== e.pointerId) return;
                    const delta = e.clientX - start.x;
                    const width = galleryViewportRef.current?.clientWidth ?? 300;
                    const threshold = Math.max(36, width * 0.15);
                    setGalleryDragOffset(0);
                    if (delta <= -threshold) {
                      setGallerySlide((prev) => (prev + 1) % modalGallery.length);
                    } else if (delta >= threshold) {
                      setGallerySlide(
                        (prev) => (prev - 1 + modalGallery.length) % modalGallery.length,
                      );
                    }
                  }}
                  onPointerCancel={() => {
                    galleryDragStartRef.current = null;
                    setGalleryDragOffset(0);
                  }}
                  sx={{
                    position: 'relative',
                    width: '100%',
                    height: { xs: 200, sm: 240 },
                    borderRadius: 1.5,
                    overflow: 'hidden',
                    border: '1px solid',
                    borderColor: 'divider',
                    // Horizontal drags drive the carousel; vertical pans
                    // (incl. bottom-drawer drag-to-close) keep working.
                    touchAction: 'pan-y',
                    cursor: modalGallery.length > 1 ? 'grab' : 'default',
                    userSelect: 'none',
                    '&:active': { cursor: 'grabbing' },
                  }}
                >
                  {/* Sliding track: every slide is one viewport wide, so the
                      active slide is always exactly centered in the frame. */}
                  <Box
                    sx={{
                      display: 'flex',
                      width: '100%',
                      height: '100%',
                      transform: `translateX(calc(${-100 * safeSlideIndex}% + ${galleryDragOffset}px))`,
                      transition:
                        galleryDragStartRef.current !== null
                          ? 'none'
                          : 'transform 450ms cubic-bezier(0.22, 1, 0.36, 1)',
                      willChange: 'transform',
                    }}
                  >
                    {modalGallery.map((src, idx) => (
                      <Box
                        key={`${src}-${idx}`}
                        component="img"
                        src={src}
                        alt={`${readMoreEvent.festivalName} highlight ${idx + 1}`}
                        draggable={false}
                        sx={{
                          flexShrink: 0,
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          display: 'block',
                          pointerEvents: 'none',
                        }}
                      />
                    ))}
                  </Box>
                  {modalGallery.length > 1 && (
                    <>
                      <IconButton
                        size="small"
                        aria-label="Previous image"
                        onClick={() =>
                          setGallerySlide(
                            (prev) => (prev - 1 + modalGallery.length) % modalGallery.length,
                          )
                        }
                        sx={{
                          position: 'absolute',
                          left: 8,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          bgcolor: 'rgba(0, 0, 0, 0.5)',
                          color: '#FFFFFF',
                          '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.72)' },
                        }}
                      >
                        <ChevronLeftIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        aria-label="Next image"
                        onClick={() =>
                          setGallerySlide((prev) => (prev + 1) % modalGallery.length)
                        }
                        sx={{
                          position: 'absolute',
                          right: 8,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          bgcolor: 'rgba(0, 0, 0, 0.5)',
                          color: '#FFFFFF',
                          '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.72)' },
                        }}
                      >
                        <ChevronRightIcon fontSize="small" />
                      </IconButton>
                      <Chip
                        size="small"
                        label={`${safeSlideIndex + 1} / ${modalGallery.length}`}
                        sx={{
                          position: 'absolute',
                          top: 8,
                          right: 8,
                          height: 22,
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          bgcolor: 'rgba(0, 0, 0, 0.55)',
                          color: '#FFFFFF',
                        }}
                      />
                      <IconButton
                        size="small"
                        aria-label={
                          carouselPaused ? t('booking.playCarousel') : t('booking.pauseCarousel')
                        }
                        aria-pressed={carouselPaused}
                        onClick={() => setCarouselPaused((p) => !p)}
                        sx={{
                          position: 'absolute',
                          right: 8,
                          bottom: 8,
                          bgcolor: 'rgba(0, 0, 0, 0.5)',
                          color: '#FFFFFF',
                          '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.72)' },
                        }}
                      >
                        {carouselPaused ? (
                          <PlayArrowIcon fontSize="small" />
                        ) : (
                          <PauseIcon fontSize="small" />
                        )}
                      </IconButton>
                    </>
                  )}
                </Box>
                {modalGallery.length > 1 && (
                  <Stack direction="row" spacing={0.75} justifyContent="center" sx={{ mt: 1 }}>
                    {modalGallery.map((_, idx) => (
                      <Box
                        key={idx}
                        role="button"
                        tabIndex={0}
                        aria-label={`View image ${idx + 1}`}
                        onClick={() => setGallerySlide(idx)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setGallerySlide(idx);
                          }
                        }}
                        sx={{
                          width: idx === safeSlideIndex ? 18 : 8,
                          height: 8,
                          borderRadius: 4,
                          cursor: 'pointer',
                          transition: 'width 180ms ease, background-color 180ms ease',
                          bgcolor: idx === safeSlideIndex ? 'primary.main' : 'action.disabled',
                        }}
                      />
                    ))}
                  </Stack>
                )}
               </Box>
              </Box>
            )}
            {(readMoreEvent.description ?? '').split(/\n\s*\n/).map((para, idx) => (
              <Typography key={idx} variant="body1" color="text.secondary" lineHeight={1.7}>
                {para.trim()}
              </Typography>
            ))}
          </Stack>
        ) : null;

        const actionsContent = readMoreEvent ? (
          <>
            <Button onClick={closeReadMore}>{t('home.close')}</Button>
            <Button
              component={RouterLink}
              to={`/book/${readMoreEvent.slug || readMoreEvent.id}`}
              variant="contained"
              startIcon={<ConfirmationNumberIcon />}
              onClick={closeReadMore}
            >
              {t('home.buyTickets')}
            </Button>
          </>
        ) : null;

        if (isMobile) {
          return (
            <Drawer
              anchor="bottom"
              open={readMoreOpen}
              onClose={closeReadMore}
              transitionDuration={{ enter: 340, exit: 250 }}
              SlideProps={{
                easing: {
                  enter: 'cubic-bezier(0.22, 1, 0.36, 1)',
                  exit: 'cubic-bezier(0.4, 0, 0.2, 1)',
                },
                onExited: () => {
                  setDrawerDragY(0);
                  setIsDraggingDrawer(false);
                  setReadMoreEvent(null);
                },
              }}
              slotProps={{
                backdrop: {
                  sx: {
                    transition: 'opacity 280ms cubic-bezier(0.22, 1, 0.36, 1) !important',
                  },
                },
                paper: {
                  sx: {
                    borderTopLeftRadius: 12,
                    borderTopRightRadius: 12,
                    maxHeight: '85vh',
                    display: 'flex',
                    flexDirection: 'column',
                    transform: drawerDragY > 0 ? `translateY(${drawerDragY}px) !important` : undefined,
                    transition: isDraggingDrawer
                      ? 'none !important'
                      : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                  },
                },
              }}
            >
              <Box
                role="button"
                aria-label="Drag down or tap to close"
                onPointerDown={handleDrawerPointerDown}
                onPointerMove={handleDrawerPointerMove}
                onPointerUp={handleDrawerPointerEnd}
                onPointerCancel={handleDrawerPointerEnd}
                sx={{
                  pt: 1.5,
                  pb: 1,
                  display: 'flex',
                  justifyContent: 'center',
                  touchAction: 'none',
                  cursor: isDraggingDrawer ? 'grabbing' : 'grab',
                  userSelect: 'none',
                }}
              >
                <Box
                  sx={{
                    width: 44,
                    height: 5,
                    borderRadius: 3,
                    bgcolor: 'rgba(0, 0, 0, 0.25)',
                  }}
                />
              </Box>
              <Box sx={{ px: 2.5, py: 1.5 }}>{headerContent}</Box>
              <Divider />
              <Box
                sx={{
                  px: 2.5,
                  py: 2,
                  flex: 1,
                  minHeight: 0,
                  ...scrollableStyles,
                }}
              >
                {bodyContent}
              </Box>
              <Divider />
              <Box
                sx={{
                  px: 2.5,
                  py: 1.5,
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: 1,
                }}
              >
                {actionsContent}
              </Box>
            </Drawer>
          );
        }

        return (
          <Dialog
            open={readMoreOpen}
            onClose={closeReadMore}
            transitionDuration={{ enter: 280, exit: 200 }}
            TransitionProps={{
              onExited: () => setReadMoreEvent(null),
            }}
            maxWidth="sm"
            fullWidth
          >
            <DialogTitle sx={{ pr: 1.5 }}>{headerContent}</DialogTitle>
            <DialogContent
              dividers
              sx={{
                height: 380,
                ...scrollableStyles,
              }}
            >
              {bodyContent}
            </DialogContent>
            <DialogActions sx={{ px: 3, py: 1.75 }}>
              {actionsContent}
            </DialogActions>
          </Dialog>
        );
      })()}
      {scannerOpen && (
        <Suspense fallback={null}>
          <QrScannerDialog
            open={scannerOpen}
            onClose={() => setScannerOpen(false)}
            onScan={(code) => {
              setLookupCode(code);
              setScannerOpen(false);
              void performLookup(code);
            }}
          />
        </Suspense>
      )}
    </Stack>
  );
}
