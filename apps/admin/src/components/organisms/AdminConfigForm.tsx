import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  Grid2 as Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ConfirmationNumberIcon from '@mui/icons-material/ConfirmationNumber';
import DeleteIcon from '@mui/icons-material/Delete';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import SaveIcon from '@mui/icons-material/Save';
import VisibilityIcon from '@mui/icons-material/Visibility';
import {
  formatCurrency,
} from '../atoms/PriceTag';
import {
  getEventProducts,
  resolveLocalizedEventConfig,
  SUPPORTED_LOCALES,
  type EventProduct,
  type FestivalDay,
  type FestivalPricingConfig,
  type LocalizedEventContent,
  type SupportedLocale,
} from '@garba/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { staffApi } from '../../services/staffApi';

export interface AdminConfigFormProps {
  config: FestivalPricingConfig;
  isPublished?: boolean;
  onSave: (updated: Partial<FestivalPricingConfig>) => Promise<void>;
}

function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function validateSlug(slug: string): string | null {
  if (!slug.trim()) {
    return 'URL slug is required.';
  }
  if (/[A-Z]/.test(slug)) {
    return 'Use lowercase letters only (a-z).';
  }
  if (/\s/.test(slug)) {
    return 'Spaces are not allowed; use hyphens (-) between words.';
  }
  if (/[^a-z0-9-]/.test(slug)) {
    return 'Only lowercase letters, numbers, and hyphens (-) are allowed.';
  }
  if (/^-|-$/.test(slug)) {
    return 'URL slug cannot start or end with a hyphen.';
  }
  if (/--/.test(slug)) {
    return 'Avoid consecutive hyphens (--).';
  }
  if (slug.length < 2) {
    return 'URL slug must be at least 2 characters.';
  }
  return null;
}

const CURRENCY_OPTIONS: { code: string; label: string }[] = (() => {
  const priority = ['USD', 'INR', 'CAD', 'GBP', 'EUR', 'AUD', 'SGD', 'AED', 'NZD', 'JPY'];
  let allCodes: string[] = priority;
  try {
    const intlCodes = (
      Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
    ).supportedValuesOf?.('currency');
    if (intlCodes && intlCodes.length > 0) {
      const rest = intlCodes.filter((c) => !priority.includes(c));
      allCodes = [...priority, ...rest];
    }
  } catch {
    // Fallback to priority list
  }
  let displayNames: Intl.DisplayNames | null = null;
  try {
    displayNames = new Intl.DisplayNames(['en'], { type: 'currency' });
  } catch {
    displayNames = null;
  }
  return allCodes.map((code) => {
    const name = displayNames?.of(code);
    return {
      code,
      label: name && name !== code ? `${code} — ${name}` : code,
    };
  });
})();

/**
 * Resolves a stored CMS image path to a loadable URL for the preview:
 * absolute URLs pass through, /api/storage/* goes to the API origin, and
 * site-relative paths (e.g. /images/...) go to the public website origin
 * (VITE_WEB_PORTAL_URL, defaulting to the local dev website on localhost).
 */
function previewImageSrc(url: string | undefined): string {
  if (!url) return '';
  if (/^https?:\/\//.test(url)) return url;
  const apiBase = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
  const apiOrigin = apiBase.replace(/\/api\/?$/, '');
  if (url.startsWith('/api/storage/')) return `${apiOrigin}${url}`;
  if (url.startsWith('/')) {
    const configured = (
      import.meta.env.VITE_WEB_PORTAL_URL as string | undefined
    )?.replace(/\/$/, '');
    const webOrigin =
      configured ||
      (window.location.hostname === 'localhost'
        ? 'http://localhost:5173'
        : window.location.origin);
    return `${webOrigin}${url}`;
  }
  return url;
}

/** "Oct 12 – 20, 2026" style range for the preview, mirroring the home card. */
function formatPreviewDateRange(days: { date: string }[]): string {
  if (!days.length) return '';
  const parse = (iso: string) => new Date(`${iso}T00:00:00`);
  const fmt = (d: Date) =>
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const first = parse(days[0].date);
  const last = parse(days[days.length - 1].date);
  if (Number.isNaN(first.getTime())) return days[0].date;
  if (days.length === 1) return fmt(first);
  const sameMonth =
    first.getFullYear() === last.getFullYear() && first.getMonth() === last.getMonth();
  return sameMonth
    ? `${first.toLocaleDateString('en-US', { month: 'short' })} ${first.getDate()} – ${last.getDate()}, ${last.getFullYear()}`
    : `${fmt(first)} – ${fmt(last)}`;
}

/** Mirrors HomePage buildSynopsis (210 chars, word-boundary trim). */
function buildPreviewSynopsis(description: string): { text: string } {
  const maxLength = 210;
  const normalized = description.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return { text: normalized };
  const slice = normalized.slice(0, maxLength);
  const lastSpace = slice.lastIndexOf(' ');
  const trimmed = (lastSpace > maxLength * 0.6 ? slice.slice(0, lastSpace) : slice).trim();
  return { text: `${trimmed}...` };
}

/**
 * Organism allowing Admin users to configure all ticket prices, age thresholds,
 * currency, and active festival nights dynamically.
 */
export function AdminConfigForm({ config, isPublished, onSave }: AdminConfigFormProps) {
  const buildInitialForm = (): FestivalPricingConfig => ({
    ...config,
    slug: config.slug || slugifyTitle(config.festivalName),
    products: getEventProducts(config),
  });
  const [form, setForm] = useState<FestivalPricingConfig>(buildInitialForm);
  const [initialSnapshot, setInitialSnapshot] = useState(() =>
    JSON.stringify(buildInitialForm()),
  );
  const isDirty = JSON.stringify(form) !== initialSnapshot;
  const [previewOpen, setPreviewOpen] = useState(true);
  const [galleryDragIndex, setGalleryDragIndex] = useState<number | null>(null);
  const galleryDragIndexRef = useRef<number | null>(null);
  const [galleryDropActive, setGalleryDropActive] = useState(false);
  const [slugAutoSync, setSlugAutoSync] = useState<boolean>(
    () => !config.slug || config.slug === slugifyTitle(config.festivalName),
  );
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [uploadingHero, setUploadingHero] = useState(false);
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeLocale, setActiveLocale] = useState<SupportedLocale>(
    () => (config.defaultLocale ?? 'en') as SupportedLocale,
  );

  const defaultLocale = (form.defaultLocale ?? 'en') as SupportedLocale;
  const isDefaultLocale = activeLocale === defaultLocale;
  const activeTranslation: LocalizedEventContent = form.translations?.[activeLocale] ?? {};

  // Warn before leaving with unsaved CMS edits (refresh / navigation away).
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const previewConfig = useMemo(
    () => resolveLocalizedEventConfig(form, activeLocale),
    [form, activeLocale],
  );

  const handleDiscard = () => {
    const parsed = JSON.parse(initialSnapshot) as FestivalPricingConfig;
    setForm(parsed);
    setSlugAutoSync(parsed.slug === slugifyTitle(parsed.festivalName));
    setSavedBanner(false);
    setError(null);
  };

  const updateTranslation = (patch: Partial<LocalizedEventContent>) => {
    setForm((prev) => ({
      ...prev,
      translations: {
        ...(prev.translations ?? {}),
        [activeLocale]: {
          ...(prev.translations?.[activeLocale] ?? {}),
          ...patch,
        },
      },
    }));
  };

  const products = form.products ?? [];

  const syncPrimaryProduct = (nextProducts: EventProduct[]): Partial<FestivalPricingConfig> => ({
    products: nextProducts,
  });

  const updateProduct = (index: number, patch: Partial<EventProduct>) => {
    setForm((prev) => {
      const nextProducts = [...(prev.products ?? [])];
      nextProducts[index] = { ...nextProducts[index], ...patch };
      return { ...prev, ...syncPrimaryProduct(nextProducts) };
    });
  };

  const addProduct = () => {
    setForm((prev) => {
      const nextProducts = [
        ...(prev.products ?? []),
        {
          id: `prod-${Date.now()}`,
          name: 'New Product',
          price: 5,
          isOpenForDistribution: false,
        },
      ];
      return { ...prev, ...syncPrimaryProduct(nextProducts) };
    });
  };

  const removeProduct = (index: number) => {
    setForm((prev) => {
      const nextProducts = (prev.products ?? []).filter((_, idx) => idx !== index);
      return { ...prev, ...syncPrimaryProduct(nextProducts) };
    });
  };

  const updateNumber = (field: keyof FestivalPricingConfig, val: string) => {
    setForm((prev) => ({ ...prev, [field]: Number(val) || 0 }));
  };

  const updateDay = (index: number, patch: Partial<FestivalDay>) => {
    setForm((prev) => {
      const nextDays = [...prev.festivalDays];
      nextDays[index] = { ...nextDays[index], ...patch };
      return { ...prev, festivalDays: nextDays };
    });
  };

  const addDay = () => {
    const nextIdx = form.festivalDays.length + 1;
    setForm((prev) => ({
      ...prev,
      festivalDays: [
        ...prev.festivalDays,
        {
          id: `day-${Date.now()}`,
          date: '2026-10-21',
          label: `Night ${nextIdx}`,
          isActive: true,
        },
      ],
    }));
  };

  const removeDay = (index: number) => {
    setForm((prev) => ({
      ...prev,
      festivalDays: prev.festivalDays.filter((_, idx) => idx !== index),
    }));
  };

  const handleHeroFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setError(null);
      setUploadingHero(true);
      const { url } = await staffApi.uploadEventImage(file);
      setForm((p) => ({ ...p, heroImageUrl: url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload hero image');
    } finally {
      setUploadingHero(false);
    }
  };

  const handleGalleryFilesSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    await handleGalleryFiles(files);
  };

  const handleGalleryFiles = async (files: File[]) => {
    if (files.length === 0) return;
    try {
      setError(null);
      setUploadingGallery(true);
      const results = await Promise.allSettled(files.map((f) => staffApi.uploadEventImage(f)));
      const uploadedUrls = results
        .filter((r): r is PromiseFulfilledResult<{ url: string }> => r.status === 'fulfilled')
        .map((r) => r.value.url);
      const failedCount = results.length - uploadedUrls.length;
      if (uploadedUrls.length > 0) {
        setForm((p) => ({
          ...p,
          galleryImageUrls: [...(p.galleryImageUrls ?? []), ...uploadedUrls],
        }));
      }
      if (failedCount > 0) {
        setError(
          `${failedCount} of ${files.length} gallery image(s) failed to upload. Successful uploads were kept.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload gallery image');
    } finally {
      setUploadingGallery(false);
    }
  };

  const handleGalleryDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setGalleryDropActive(false);
    const files = Array.from(e.dataTransfer.files ?? []).filter((f) =>
      f.type.startsWith('image/'),
    );
    if (files.length > 0) void handleGalleryFiles(files);
  };

  const handleGalleryDragOverItem = (targetIdx: number) => {
    const dragIdx = galleryDragIndexRef.current;
    if (dragIdx === null || dragIdx === targetIdx) return;
    galleryDragIndexRef.current = targetIdx;
    setGalleryDragIndex(targetIdx);
    setForm((prev) => {
      const next = [...(prev.galleryImageUrls ?? [])];
      const [moved] = next.splice(dragIdx, 1);
      next.splice(targetIdx, 0, moved);
      return { ...prev, galleryImageUrls: next };
    });
  };

  const updateGalleryImage = (index: number, url: string) => {
    setForm((prev) => {
      const next = [...(prev.galleryImageUrls ?? [])];
      next[index] = url;
      return { ...prev, galleryImageUrls: next };
    });
  };

  const addGalleryImage = () => {
    setForm((prev) => ({
      ...prev,
      galleryImageUrls: [...(prev.galleryImageUrls ?? []), ''],
    }));
  };

  const removeGalleryImage = (index: number) => {
    setForm((prev) => ({
      ...prev,
      galleryImageUrls: (prev.galleryImageUrls ?? []).filter((_, idx) => idx !== index),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    setError(null);
    setSavedBanner(false);
    const currentSlugError = validateSlug(form.slug ?? '');
    if (currentSlugError) {
      setError(`Invalid URL Slug: ${currentSlugError}`);
      savingRef.current = false;
      return;
    }
    try {
      setSaving(true);
      const finalSlug = (form.slug ?? '').trim();
      const payload = {
        ...form,
        slug: finalSlug,
        ...(isPublished !== undefined ? { isPublished } : {}),
      };
      setForm(payload);
      await onSave(payload);
      setInitialSnapshot(JSON.stringify(payload));
      setSavedBanner(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save configuration');
    } finally {
      setSaving(false);
      savingRef.current = false;
    }
  };

  const previewSynopsis = previewConfig.description
    ? buildPreviewSynopsis(previewConfig.description)
    : null;
  const previewShortBadge = previewConfig.shortTagline || previewConfig.tagline || '';
  const previewDatesLabel = (() => {
    const active = previewConfig.festivalDays.filter((d) => d.isActive);
    if (!active.length) return 'Dates to be announced';
    return `${active.length} days • ${formatPreviewDateRange(active)}`;
  })();
  const previewBuyButton = (
    <Box
      component="span"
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
        borderRadius: 1,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 1,
      }}
    >
      <ConfirmationNumberIcon fontSize="small" />
      Buy Passes
    </Box>
  );

  return (
    <Box component="form" onSubmit={handleSubmit}>
      <Stack spacing={3}>
        {savedBanner && (
          <Alert severity="success">Configuration saved! Live pricing updated immediately.</Alert>
        )}
        {error && <Alert severity="error">{error}</Alert>}
        {isDirty && (
          <Alert
            severity="warning"
            action={
              <Stack direction="row" spacing={1}>
                <Button color="inherit" size="small" onClick={handleDiscard}>
                  Discard
                </Button>
                <Button color="inherit" size="small" type="submit" disabled={saving}>
                  Save changes
                </Button>
              </Stack>
            }
          >
            You have unsaved changes.
          </Alert>
        )}

        <Card>
          <CardContent sx={{ p: 2 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="subtitle1" fontWeight={700}>
                Live preview ({activeLocale.toUpperCase()})
              </Typography>
              <Button
                size="small"
                onClick={() => setPreviewOpen((p) => !p)}
                aria-expanded={previewOpen}
              >
                {previewOpen ? 'Hide preview' : 'Show preview'}
              </Button>
            </Stack>
            <Collapse in={previewOpen}>
              <Stack spacing={1} sx={{ mt: 1 }}>
                {/* 1:1 mirror of the public home event card (apps/web HomePage):
                    same hero overlay, badge, gold Buy button, date chip and
                    synopsis, fed by the localized form state. Inert preview. */}
                <Box aria-hidden="true" sx={{ pointerEvents: 'none' }}>
                  <Card
                    elevation={4}
                    sx={{
                      overflow: 'hidden',
                      borderRadius: 1.5,
                      border: '1px solid',
                      borderColor: 'rgba(107, 29, 47, 0.14)',
                    }}
                  >
                    {previewConfig.heroImageUrl ? (
                      <Box sx={{ position: 'relative' }}>
                        <Box
                          component="img"
                          src={previewImageSrc(previewConfig.heroImageUrl)}
                          alt=""
                          sx={{
                            height: { xs: 195, sm: 280, md: 320 },
                            width: '100%',
                            objectFit: 'cover',
                            display: 'block',
                          }}
                        />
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
                              <Typography
                                variant="h3"
                                component="div"
                                fontWeight={800}
                                sx={{
                                  fontSize: { xs: '1.3rem', sm: '2.2rem' },
                                  lineHeight: 1.2,
                                }}
                              >
                                {previewConfig.festivalName}
                              </Typography>
                              {previewShortBadge ? (
                                <Chip
                                  label={previewShortBadge}
                                  size="small"
                                  sx={{
                                    alignSelf: 'flex-start',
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
                              ) : null}
                            </Stack>
                            {previewBuyButton}
                          </Box>
                        </Box>
                      </Box>
                    ) : null}

                    <CardContent sx={{ p: { xs: 1.75, sm: 3.5 } }}>
                      <Stack spacing={{ xs: 0.75, sm: 1.5 }}>
                        {!previewConfig.heroImageUrl && (
                          <Stack
                            direction={{ xs: 'column', sm: 'row' }}
                            alignItems={{ xs: 'flex-start', sm: 'center' }}
                            justifyContent="space-between"
                            spacing={2}
                          >
                            <Box>
                              {previewConfig.tagline ? (
                                <Chip
                                  label={previewConfig.tagline}
                                  size="small"
                                  color="primary"
                                  sx={{ mb: 1 }}
                                />
                              ) : null}
                              <Typography variant="h4" component="div" fontWeight={800}>
                                {previewConfig.festivalName}
                              </Typography>
                            </Box>
                            {previewBuyButton}
                          </Stack>
                        )}

                        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                          <Chip
                            size="small"
                            icon={<CalendarMonthIcon />}
                            label={previewDatesLabel}
                          />
                        </Stack>

                        {previewSynopsis && (
                          <Typography variant="body1" color="text.secondary" lineHeight={1.65}>
                            {previewSynopsis.text}{' '}
                            <Box
                              component="span"
                              sx={{ fontWeight: 700, color: 'primary.main' }}
                            >
                              Read more
                            </Box>
                          </Typography>
                        )}
                      </Stack>
                    </CardContent>
                  </Card>
                </Box>
              </Stack>
            </Collapse>
          </CardContent>
        </Card>

        <Card>
          <CardContent sx={{ p: 3 }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'stretch', sm: 'center' }}
              spacing={2}
              mb={2}
            >
              <Box>
                <Typography variant="h6">Event Details &amp; Multilingual Content</Typography>
                <Typography variant="caption" color="text.secondary">
                  Define event copy per language. Blank fields fall back to the Default Fallback Language.
                </Typography>
              </Box>
              <FormControl size="small" sx={{ minWidth: 210 }}>
                <InputLabel>Default Fallback Language</InputLabel>
                <Select
                  label="Default Fallback Language"
                  value={defaultLocale}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      defaultLocale: e.target.value as SupportedLocale,
                    }))
                  }
                >
                  {SUPPORTED_LOCALES.map((loc) => (
                    <MenuItem key={loc.code} value={loc.code}>
                      {loc.nativeName} ({loc.englishName})
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Stack>

            <Tabs
              value={activeLocale}
              onChange={(_, val) => setActiveLocale(val as SupportedLocale)}
              variant="scrollable"
              scrollButtons="auto"
              sx={{ borderBottom: 1, borderColor: 'divider', mb: 2.5 }}
            >
              {SUPPORTED_LOCALES.map((loc) => (
                <Tab key={loc.code} value={loc.code} label={`${loc.nativeName} (${loc.code.toUpperCase()})`} />
              ))}
            </Tabs>

            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 5 }}>
                <TextField
                  fullWidth
                  label={`Event Name (${activeLocale.toUpperCase()})`}
                  placeholder={isDefaultLocale ? undefined : form.festivalName}
                  value={
                    isDefaultLocale
                      ? (activeTranslation.festivalName ?? form.festivalName)
                      : (activeTranslation.festivalName ?? '')
                  }
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setForm((p) => ({
                      ...p,
                      ...(isDefaultLocale
                        ? {
                            festivalName: nextName,
                            ...(slugAutoSync ? { slug: slugifyTitle(nextName) } : {}),
                          }
                        : {}),
                      translations: {
                        ...(p.translations ?? {}),
                        [activeLocale]: {
                          ...(p.translations?.[activeLocale] ?? {}),
                          festivalName: nextName,
                        },
                      },
                    }));
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                {(() => {
                  const slugError = validateSlug(form.slug ?? '');
                  return (
                    <TextField
                      fullWidth
                      label="URL Slug"
                      error={Boolean(slugError)}
                      helperText={
                        slugError ??
                        (slugAutoSync ? 'Auto-generated from Event Name' : 'Custom slug')
                      }
                      value={form.slug ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSlugAutoSync(false);
                        setForm((p) => ({ ...p, slug: val }));
                      }}
                    />
                  );
                })()}
              </Grid>
              <Grid size={{ xs: 12, sm: 3 }}>
                <Autocomplete
                  disableClearable
                  autoHighlight
                  options={CURRENCY_OPTIONS}
                  value={
                    CURRENCY_OPTIONS.find((c) => c.code === form.currency) ?? {
                      code: form.currency || 'USD',
                      label: form.currency || 'USD',
                    }
                  }
                  getOptionLabel={(opt) => opt.label}
                  isOptionEqualToValue={(opt, val) => opt.code === val.code}
                  onChange={(_, val) => {
                    if (val) {
                      setForm((p) => ({ ...p, currency: val.code }));
                    }
                  }}
                  renderInput={(params) => (
                    <TextField {...params} fullWidth label="Currency Code" placeholder="Search currency..." />
                  )}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label={`Tagline (${activeLocale.toUpperCase()})`}
                  placeholder={isDefaultLocale ? undefined : (form.tagline ?? '')}
                  value={
                    isDefaultLocale
                      ? (activeTranslation.tagline ?? form.tagline ?? '')
                      : (activeTranslation.tagline ?? '')
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm((p) => ({
                      ...p,
                      ...(isDefaultLocale ? { tagline: val } : {}),
                      translations: {
                        ...(p.translations ?? {}),
                        [activeLocale]: {
                          ...(p.translations?.[activeLocale] ?? {}),
                          tagline: val,
                        },
                      },
                    }));
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label={`Short Card Badge (${activeLocale.toUpperCase()})`}
                  placeholder={
                    isDefaultLocale
                      ? 'e.g., 9 Nights of Garba'
                      : (form.shortTagline || 'e.g., 9 Nights of Garba')
                  }
                  value={
                    isDefaultLocale
                      ? (activeTranslation.shortTagline ?? form.shortTagline ?? '')
                      : (activeTranslation.shortTagline ?? '')
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm((p) => ({
                      ...p,
                      ...(isDefaultLocale ? { shortTagline: val } : {}),
                      translations: {
                        ...(p.translations ?? {}),
                        [activeLocale]: {
                          ...(p.translations?.[activeLocale] ?? {}),
                          shortTagline: val,
                        },
                      },
                    }));
                  }}
                />
              </Grid>

              <Grid size={{ xs: 12 }}>
                <TextField
                  fullWidth
                  multiline
                  minRows={4}
                  label={`Event Description (${activeLocale.toUpperCase()})`}
                  placeholder={isDefaultLocale ? undefined : (form.description ?? '')}
                  value={
                    isDefaultLocale
                      ? (activeTranslation.description ?? form.description ?? '')
                      : (activeTranslation.description ?? '')
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm((p) => ({
                      ...p,
                      ...(isDefaultLocale ? { description: val } : {}),
                      translations: {
                        ...(p.translations ?? {}),
                        [activeLocale]: {
                          ...(p.translations?.[activeLocale] ?? {}),
                          description: val,
                        },
                      },
                    }));
                  }}
                />
              </Grid>

              <Grid size={{ xs: 12 }}>
                <Stack spacing={1.5}>
                  <Box
                    sx={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: { xs: 'flex-start', sm: 'center' },
                      flexWrap: 'wrap',
                      gap: 1,
                    }}
                  >
                    <Box>
                      <Typography variant="subtitle2" fontWeight={700}>
                        Hero Image
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Recommended: 16:9 widescreen (e.g., 1600×900 px or 1200×675 px). Enter an absolute URL or upload.
                      </Typography>
                    </Box>
                    <Button
                      component="label"
                      size="small"
                      variant="outlined"
                      startIcon={<CloudUploadIcon />}
                      disabled={uploadingHero}
                    >
                      {uploadingHero ? 'Uploading...' : 'Upload'}
                      <input type="file" accept="image/*" hidden onChange={handleHeroFileSelect} />
                    </Button>
                  </Box>

                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.5,
                      p: 1,
                      borderRadius: 1,
                      border: '1px solid',
                      borderColor: 'divider',
                    }}
                  >
                    {form.heroImageUrl ? (
                      <Box
                        component="img"
                        src={form.heroImageUrl}
                        alt="Hero preview"
                        sx={{
                          width: 64,
                          height: 44,
                          objectFit: 'cover',
                          borderRadius: 1,
                          flexShrink: 0,
                          border: '1px solid',
                          borderColor: 'divider',
                        }}
                      />
                    ) : (
                      <Box
                        sx={{
                          width: 64,
                          height: 44,
                          borderRadius: 1,
                          bgcolor: 'action.hover',
                          flexShrink: 0,
                        }}
                      />
                    )}
                    <TextField
                      fullWidth
                      size="small"
                      placeholder="https://..."
                      value={form.heroImageUrl ?? ''}
                      onChange={(e) => setForm((p) => ({ ...p, heroImageUrl: e.target.value }))}
                    />
                    <IconButton
                      size="small"
                      color="primary"
                      disabled={!form.heroImageUrl}
                      aria-label="View hero image"
                      onClick={() => setPreviewImageUrl(form.heroImageUrl ?? null)}
                    >
                      <VisibilityIcon fontSize="small" />
                    </IconButton>
                    <IconButton
                      size="small"
                      color="error"
                      disabled={!form.heroImageUrl}
                      aria-label="Clear hero image"
                      onClick={() => setForm((p) => ({ ...p, heroImageUrl: '' }))}
                    >
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Box>
                </Stack>
              </Grid>
              <Grid size={{ xs: 12 }}>
                <Stack spacing={1.5}>
                  <Box
                    sx={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: { xs: 'flex-start', sm: 'center' },
                      flexWrap: 'wrap',
                      gap: 1,
                    }}
                  >
                    <Box>
                      <Typography variant="subtitle2" fontWeight={700}>
                        Gallery Images
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Recommended: 16:10 or 4:3 landscape (e.g., 1200×750 px or 1200×900 px). Enter absolute URLs or upload.
                      </Typography>
                    </Box>
                    <Stack direction="row" spacing={1}>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<AddIcon />}
                        onClick={addGalleryImage}
                      >
                        Add URL
                      </Button>
                      <Button
                        component="label"
                        size="small"
                        variant="outlined"
                        startIcon={<CloudUploadIcon />}
                        disabled={uploadingGallery}
                      >
                        {uploadingGallery ? 'Uploading...' : 'Upload'}
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          hidden
                          onChange={handleGalleryFilesSelect}
                        />
                      </Button>
                    </Stack>
                  </Box>

                  {(form.galleryImageUrls ?? []).length === 0 ? (
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      onDragOver={(e) => {
                        e.preventDefault();
                        setGalleryDropActive(true);
                      }}
                      onDragLeave={() => setGalleryDropActive(false)}
                      onDrop={handleGalleryDrop}
                      sx={{
                        display: 'block',
                        p: 2,
                        textAlign: 'center',
                        borderRadius: 1,
                        border: galleryDropActive ? '2px dashed' : '1px dashed',
                        borderColor: galleryDropActive ? 'primary.main' : 'divider',
                      }}
                    >
                      No gallery images added yet. Click &quot;Upload&quot; or &quot;Add URL&quot; — or drop image files here.
                    </Typography>
                  ) : (
                    <Stack
                      spacing={1}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setGalleryDropActive(true);
                      }}
                      onDragLeave={() => setGalleryDropActive(false)}
                      onDrop={handleGalleryDrop}
                      sx={{
                        borderRadius: 1,
                        border: galleryDropActive ? '2px dashed' : '2px solid transparent',
                        borderColor: galleryDropActive ? 'primary.main' : 'transparent',
                        p: galleryDropActive ? 1 : 0,
                      }}
                    >
                      {(form.galleryImageUrls ?? []).map((url, idx) => (
                        <Box
                          key={idx}
                          draggable
                          onDragStart={(e) => {
                            galleryDragIndexRef.current = idx;
                            setGalleryDragIndex(idx);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            handleGalleryDragOverItem(idx);
                          }}
                          onDragEnd={() => {
                            galleryDragIndexRef.current = null;
                            setGalleryDragIndex(null);
                          }}
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 1.5,
                            opacity: galleryDragIndex === idx ? 0.5 : 1,
                            p: 1,
                            borderRadius: 1,
                            border: '1px solid',
                            borderColor: 'divider',
                          }}
                        >
                          <DragIndicatorIcon
                            sx={{ cursor: 'grab', color: 'action.active', flexShrink: 0 }}
                          />
                          {url ? (
                            <Box
                              component="img"
                              src={url}
                              alt={`Gallery ${idx + 1}`}
                              sx={{
                                width: 64,
                                height: 44,
                                objectFit: 'cover',
                                borderRadius: 1,
                                flexShrink: 0,
                                border: '1px solid',
                                borderColor: 'divider',
                              }}
                            />
                          ) : (
                            <Box
                              sx={{
                                width: 64,
                                height: 44,
                                borderRadius: 1,
                                bgcolor: 'action.hover',
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <TextField
                            fullWidth
                            size="small"
                            placeholder="https://..."
                            value={url}
                            onChange={(e) => updateGalleryImage(idx, e.target.value)}
                          />
                          <IconButton
                            size="small"
                            color="primary"
                            disabled={!url}
                            aria-label={`View gallery image ${idx + 1}`}
                            onClick={() => setPreviewImageUrl(url)}
                          >
                            <VisibilityIcon fontSize="small" />
                          </IconButton>
                          <IconButton
                            size="small"
                            color="error"
                            aria-label={`Delete gallery image ${idx + 1}`}
                            onClick={() => removeGalleryImage(idx)}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Box>
                      ))}
                    </Stack>
                  )}
                </Stack>
              </Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Adult Min Age"
                  value={form.adultMinAge}
                  onChange={(e) => updateNumber('adultMinAge', e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Child Min Age (Below is Free)"
                  value={form.childMinAge}
                  onChange={(e) => updateNumber('childMinAge', e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Payer Min Age"
                  value={form.payerMinAge}
                  onChange={(e) => updateNumber('payerMinAge', e.target.value)}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Default Day Pass Adult Price"
                  value={form.dayPassAdultPrice}
                  onChange={(e) => updateNumber('dayPassAdultPrice', e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Default Day Pass Child Price"
                  value={form.dayPassChildPrice}
                  onChange={(e) => updateNumber('dayPassChildPrice', e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="All-Days Adult Price"
                  disabled={form.allDaysEnabled === false}
                  value={form.allDaysAdultPrice}
                  onChange={(e) => updateNumber('allDaysAdultPrice', e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="All-Days Child Price"
                  disabled={form.allDaysEnabled === false}
                  value={form.allDaysChildPrice}
                  onChange={(e) => updateNumber('allDaysChildPrice', e.target.value)}
                />
              </Grid>

              <Grid size={{ xs: 12 }}>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={form.allDaysEnabled !== false}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, allDaysEnabled: e.target.checked }))
                      }
                    />
                  }
                  label="Enable All-Days Pass option for customers"
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Family Pass Price"
                  value={form.familyPassPrice}
                  onChange={(e) => updateNumber('familyPassPrice', e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Family Pass Adults"
                  value={form.familyPassAdults}
                  onChange={(e) => updateNumber('familyPassAdults', e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Family Pass Children"
                  value={form.familyPassChildren}
                  onChange={(e) => updateNumber('familyPassChildren', e.target.value)}
                />
              </Grid>
            </Grid>
          </CardContent>
        </Card>

        <Card>
          <CardContent sx={{ p: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
              <Typography variant="h6">Event Products (Add-Ons)</Typography>
              <Button startIcon={<AddIcon />} onClick={addProduct} variant="outlined" size="small">
                Add Product
              </Button>
            </Box>

            <Stack spacing={1.5}>
              {products.map((prod, idx) => (
                <Grid container spacing={1.5} key={prod.id} alignItems="center">
                  <Grid size={{ xs: 12, sm: 7 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label={`Product Name (${activeLocale.toUpperCase()})`}
                      placeholder={isDefaultLocale ? undefined : prod.name}
                      value={
                        isDefaultLocale
                          ? (activeTranslation.productNames?.[prod.id] ?? prod.name)
                          : (activeTranslation.productNames?.[prod.id] ?? '')
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (isDefaultLocale) {
                          updateProduct(idx, { name: val });
                        }
                        updateTranslation({
                          productNames: {
                            ...(activeTranslation.productNames ?? {}),
                            [prod.id]: val,
                          },
                        });
                      }}
                    />
                  </Grid>
                  <Grid size={{ xs: 8, sm: 4 }}>
                    <TextField
                      fullWidth
                      size="small"
                      type="number"
                      label={`Price (${form.currency})`}
                      value={prod.price}
                      onChange={(e) => updateProduct(idx, { price: Number(e.target.value) || 0 })}
                    />
                  </Grid>
                  <Grid size={{ xs: 4, sm: 1 }}>
                    <IconButton
                      color="error"
                      onClick={() => removeProduct(idx)}
                      aria-label={`Remove ${prod.name}`}
                    >
                      <DeleteIcon />
                    </IconButton>
                  </Grid>
                </Grid>
              ))}
              {products.length === 0 && (
                <Typography variant="body2" color="text.secondary">
                  No products configured for this event. Click &quot;Add Product&quot; to add one.
                </Typography>
              )}
            </Stack>
          </CardContent>
        </Card>

        <Card>
          <CardContent sx={{ p: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
              <Box>
                <Typography variant="h6">Festival Nights</Typography>
                <Typography variant="caption" color="text.secondary">
                  Leave per-night prices blank to use the default Day Pass and Family Pass prices above.
                </Typography>
              </Box>
              <Button startIcon={<AddIcon />} onClick={addDay} variant="outlined" size="small">
                Add Night
              </Button>
            </Box>

            <Stack spacing={1.5}>
              {form.festivalDays.map((day, idx) => (
                <Box
                  key={day.id}
                  sx={{
                    p: 1.5,
                    borderRadius: 1,
                    border: '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Grid container spacing={1.5} alignItems="center">
                    <Grid size={{ xs: 12, sm: 3 }}>
                      <TextField
                        fullWidth
                        size="small"
                        type="date"
                        value={day.date}
                        onChange={(e) => updateDay(idx, { date: e.target.value })}
                      />
                    </Grid>
                    <Grid size={{ xs: 10, sm: 8 }}>
                      <TextField
                        fullWidth
                        size="small"
                        label={`Night Label (${activeLocale.toUpperCase()})`}
                        placeholder={isDefaultLocale ? undefined : day.label}
                        value={
                          isDefaultLocale
                            ? (activeTranslation.dayLabels?.[day.id] ?? day.label)
                            : (activeTranslation.dayLabels?.[day.id] ?? '')
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (isDefaultLocale) {
                            updateDay(idx, { label: val });
                          }
                          updateTranslation({
                            dayLabels: {
                              ...(activeTranslation.dayLabels ?? {}),
                              [day.id]: val,
                            },
                          });
                        }}
                      />
                    </Grid>
                    <Grid size={{ xs: 2, sm: 1 }} sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <IconButton
                        color="error"
                        onClick={() => removeDay(idx)}
                        aria-label={`Remove ${day.label}`}
                      >
                        <DeleteIcon />
                      </IconButton>
                    </Grid>
                    <Grid size={{ xs: 12, sm: 4 }}>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        label={`Adult Price (${form.currency})`}
                        placeholder={`Default: ${form.dayPassAdultPrice}`}
                        value={day.adultPrice ?? ''}
                        onChange={(e) =>
                          updateDay(idx, {
                            adultPrice:
                              e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                          })
                        }
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 4 }}>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        label={`Child Price (${form.currency})`}
                        placeholder={`Default: ${form.dayPassChildPrice}`}
                        value={day.childPrice ?? ''}
                        onChange={(e) =>
                          updateDay(idx, {
                            childPrice:
                              e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                          })
                        }
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 4 }}>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        label={`Family Pass (${form.currency})`}
                        placeholder={`Default: ${form.familyPassPrice}`}
                        value={day.familyPassPrice ?? ''}
                        onChange={(e) =>
                          updateDay(idx, {
                            familyPassPrice:
                              e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                          })
                        }
                      />
                    </Grid>
                  </Grid>
                </Box>
              ))}
            </Stack>
          </CardContent>
        </Card>

        <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button
            type="submit"
            variant="contained"
            size="large"
            startIcon={<SaveIcon />}
            disabled={saving}
          >
            Save Configuration
          </Button>
        </Box>
      </Stack>

      <Dialog
        open={Boolean(previewImageUrl)}
        onClose={() => setPreviewImageUrl(null)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>Image Preview</DialogTitle>
        <DialogContent dividers>
          {previewImageUrl && (
            <Box
              component="img"
              src={previewImageUrl}
              alt="Gallery preview"
              sx={{
                width: '100%',
                maxHeight: 460,
                objectFit: 'cover',
                borderRadius: 1,
                display: 'block',
              }}
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPreviewImageUrl(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
