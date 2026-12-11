import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  FormControl,
  FormControlLabel,
  Grid2 as Grid,
  Radio,
  RadioGroup,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AllInclusiveIcon from '@mui/icons-material/AllInclusive';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CreditCardIcon from '@mui/icons-material/CreditCard';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import {
  calculateBookingPrice,
  getEventProducts,
  hasUnaccompaniedChildren,
  SUPPORTED_LOCALES,
  validateBookingPayload,
  type BookingRecord,
  type BookingSelectionInput,
  type CreateBookingPayload,
  type FestivalPricingConfig,
  type PaymentMethod,
  type SupportedLocale,
} from '@garba/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, apiClient } from '../../services/api';
import {
  clearBookingProgress,
  hasMeaningfulBookingProgress,
  loadBookingProgress,
  saveBookingProgress,
} from '../../utils/bookingProgress';
import { formatCurrency } from '../atoms/PriceTag';
import { SectionHeader } from '../atoms/SectionHeader';
import { DaySelectionCard, formatFestivalDate } from '../molecules/DaySelectionCard';
import { PriceBreakdownList } from '../molecules/PriceBreakdownList';
import { QuantityStepper } from '../molecules/QuantityStepper';

/**
 * Props for {@link BookingConfigurator}.
 */
export interface BookingConfiguratorProps {
  config: FestivalPricingConfig;
  onBookingConfirmed: (record: BookingRecord) => void;
}

/**
 * Generates a stable idempotency key for one purchase attempt. The same key
 * is resent on retries so the API returns the original booking instead of
 * creating a duplicate when a click is repeated or a response is lost.
 */
function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random()
    .toString(36)
    .slice(2)}`;
}

const EMPTY_SELECTION: BookingSelectionInput = {
  allDaysAdults: 0,
  allDaysChildren: 0,
  allDaysInfants: 0,
  daySelections: [],
};

/**
 * Organism orchestrating the complete Garba ticket selection, real-time pricing
 * using the shared `@garba/shared` engine, payer validation, and simulated payment.
 */
export function BookingConfigurator({ config, onBookingConfirmed }: BookingConfiguratorProps) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  const activeDays = useMemo(
    () => config.festivalDays.filter((d) => d.isActive),
    [config.festivalDays],
  );
  const activeDayIdSet = useMemo(() => new Set(activeDays.map((d) => d.id)), [activeDays]);

  const initialProgress = useMemo(() => loadBookingProgress(config.id), [config.id]);

  const allDaysEnabled = config.allDaysEnabled !== false;
  const [selection, setSelection] = useState<BookingSelectionInput>(() => {
    if (!initialProgress) return EMPTY_SELECTION;
    // Drop restored product entries that no longer exist on this event
    // (e.g. renamed product IDs) or carry a zero quantity, so a resumed
    // draft can never submit phantom add-ons.
    const knownProductIds = new Set(getEventProducts(config).map((p) => p.id));
    return {
      ...initialProgress.selection,
      ...(allDaysEnabled
        ? {}
        : { allDaysAdults: 0, allDaysChildren: 0, allDaysInfants: 0 }),
      daySelections: initialProgress.selection.daySelections.filter((d) =>
        activeDayIdSet.has(d.dayId),
      ),
      productSelections: (initialProgress.selection.productSelections ?? []).filter(
        (p) => knownProductIds.has(p.productId) && p.quantity > 0,
      ),
    };
  });
  const [passMode, setPassMode] = useState<'ALL_DAYS' | 'SPECIFIC_DAYS'>(() =>
    !allDaysEnabled ? 'SPECIFIC_DAYS' : (initialProgress?.passMode ?? 'ALL_DAYS'),
  );
  const [selectedDayIds, setSelectedDayIds] = useState<string[]>(() =>
    initialProgress
      ? initialProgress.selectedDayIds.filter((id) => activeDayIdSet.has(id))
      : [],
  );
  const [activeStep, setActiveStep] = useState<number>(() => initialProgress?.activeStep ?? 0);
  const [resumedNotice, setResumedNotice] = useState<boolean>(() =>
    hasMeaningfulBookingProgress(initialProgress),
  );
  const [stepWarning, setStepWarning] = useState<string | null>(null);
  const [fullName, setFullName] = useState(() => initialProgress?.fullName ?? '');
  const [email, setEmail] = useState(() => initialProgress?.email ?? '');
  const [phone, setPhone] = useState(() => initialProgress?.phone ?? '');
  const [age, setAge] = useState<string>(() => initialProgress?.age ?? '30');
  const [notes, setNotes] = useState(() => initialProgress?.notes ?? '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    () => initialProgress?.paymentMethod ?? 'CARD_SIMULATED',
  );
  const [submitting, setSubmitting] = useState(false);
  // Synchronous in-flight guard: `submitting` state alone cannot stop a
  // second click/Enter that lands before React re-renders the disabled
  // button, so the ref is set immediately on submit.
  const submittingRef = useRef(false);
  // Resume the purchase-attempt key across reloads: if the first submit
  // committed server-side but the response was lost, a resubmit after
  // refresh replays the original booking instead of duplicating it.
  const idempotencyKeyRef = useRef<string | null>(initialProgress?.idempotencyKey ?? null);
  const [errorMessages, setErrorMessages] = useState<string[]>([]);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (errorMessages.length > 0) {
      errorSummaryRef.current?.focus();
    }
  }, [errorMessages]);

  useEffect(() => {
    // Debounced: typing fires this per keystroke; storage writes are cheap
    // but there's no benefit to writing on every single keystroke.
    const timer = setTimeout(() => {
      saveBookingProgress(config.id, {
        selection,
        passMode,
        selectedDayIds,
        activeStep,
        fullName,
        email,
        phone,
        age,
        notes,
        paymentMethod,
        idempotencyKey: idempotencyKeyRef.current ?? undefined,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [
    config.id,
    selection,
    passMode,
    selectedDayIds,
    activeStep,
    fullName,
    email,
    phone,
    age,
    notes,
    paymentMethod,
  ]);

  // Live deterministic pricing computed immediately via shared engine
  const pricing = useMemo(() => calculateBookingPrice(selection, config), [selection, config]);

  const getDaySelection = (dayId: string) =>
    selection.daySelections.find((d) => d.dayId === dayId) ?? {
      dayId,
      adults: 0,
      children: 0,
      infants: 0,
    };

  const updateDaySelection = (dayId: string, nextCounts: { adults: number; children: number; infants: number }) => {
    setSelection((prev) => {
      const filtered = prev.daySelections.filter((d) => d.dayId !== dayId);
      if (nextCounts.adults + nextCounts.children + nextCounts.infants === 0) {
        return { ...prev, daySelections: filtered };
      }
      return {
        ...prev,
        daySelections: [...filtered, { dayId, ...nextCounts }],
      };
    });
  };

  const handleReset = () => {
    // Next submission is a new purchase intent: mint a fresh idempotency key.
    submittingRef.current = false;
    idempotencyKeyRef.current = null;
    clearBookingProgress(config.id);
    setSelection(EMPTY_SELECTION);
    setPassMode(allDaysEnabled ? 'ALL_DAYS' : 'SPECIFIC_DAYS');
    setSelectedDayIds([]);
    setFullName('');
    setEmail('');
    setPhone('');
    setAge('30');
    setNotes('');
    setPaymentMethod('CARD_SIMULATED');
    setErrorMessages([]);
    setStepWarning(null);
    setResumedNotice(false);
    setActiveStep(0);
  };

  const handlePassModeChange = (nextMode: 'ALL_DAYS' | 'SPECIFIC_DAYS') => {
    setPassMode(nextMode);
    setStepWarning(null);
    setSelection((prev) =>
      nextMode === 'ALL_DAYS'
        ? { ...prev, daySelections: [] }
        : { ...prev, allDaysAdults: 0, allDaysChildren: 0, allDaysInfants: 0 },
    );
    if (nextMode === 'SPECIFIC_DAYS' && selectedDayIds.length === 0 && activeDays[0]) {
      setSelectedDayIds([activeDays[0].id]);
    }
  };

  const toggleSelectedDay = (dayId: string) => {
    setStepWarning(null);
    setSelectedDayIds((prev) => {
      const exists = prev.includes(dayId);
      const next = exists ? prev.filter((id) => id !== dayId) : [...prev, dayId];
      if (exists) {
        setSelection((sel) => ({
          ...sel,
          daySelections: sel.daySelections.filter((d) => d.dayId !== dayId),
        }));
      }
      return next;
    });
  };

  const totalSelectedPasses =
    selection.allDaysAdults +
    selection.allDaysChildren +
    selection.allDaysInfants +
    selection.daySelections.reduce((sum, d) => sum + d.adults + d.children + d.infants, 0);

  const totalProductsQty = (selection.productSelections ?? []).reduce(
    (sum, p) => sum + p.quantity,
    0,
  );

  const goToStep = (nextStep: number) => {
    setStepWarning(null);
    if (nextStep > 0 && passMode === 'SPECIFIC_DAYS' && selectedDayIds.length === 0) {
      setStepWarning(t('booking.warnSelectDay'));
      return;
    }
    if (nextStep > 1 && totalSelectedPasses === 0) {
      setStepWarning(t('booking.warnSelectTicket'));
      return;
    }
    if (nextStep > 1 && hasUnaccompaniedChildren(selection)) {
      setStepWarning(t('validation.adultRequiredForChildren'));
      return;
    }
    setActiveStep(Math.max(0, Math.min(2, nextStep)));
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

    // Move focus to the newly expanded step heading (desktop accordions)
  // so keyboard/screen-reader users land on the step they advanced to.
  const prevActiveStepRef = useRef(activeStep);
  useEffect(() => {
    if (isMobile) {
      prevActiveStepRef.current = activeStep;
      return;
    }
    if (prevActiveStepRef.current === activeStep) return;
    prevActiveStepRef.current = activeStep;
    const el = document.getElementById(`booking-step-${activeStep}-summary`);
    if (el) {
      el.focus({ preventScroll: true });
      el.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
        block: 'start',
      });
    }
  }, [activeStep, isMobile]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    // Synchronous re-entry guard (double-click / repeated Enter before the
    // disabled state re-renders). Reset on the validation-failure return and
    // in the finally below; the idempotency key makes any retry that still
    // slips through resolve to the same booking server-side.
    if (submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setErrorMessages([]);

    try {
      const payload: CreateBookingPayload = {
        eventId: config.id,
        payer: {
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          age: Number(age),
          preferredLocale: SUPPORTED_LOCALES.some((l) => l.code === i18n.language)
            ? (i18n.language as SupportedLocale)
            : undefined,
        },
        selection: {
          ...selection,
          // Never submit zero-quantity or unknown product entries: they mean
          // "not selected" and must not trip server-side add-on validation.
          productSelections: (selection.productSelections ?? []).filter((p) => p.quantity > 0),
        },
        paymentMethod,
        notes: notes.trim() || undefined,
      };

      const issues = validateBookingPayload(payload, config);
      if (issues.length > 0) {
        setErrorMessages(issues.map((issue) => t(issue.messageKey, issue.params)));
        return;
      }

      setSubmitting(true);
      idempotencyKeyRef.current ??= createIdempotencyKey();
      // Persist the attempt key BEFORE the request so a lost response +
      // page refresh still replays this exact purchase on resubmit.
      saveBookingProgress(config.id, {
        selection,
        passMode,
        selectedDayIds,
        activeStep,
        fullName,
        email,
        phone,
        age,
        notes,
        paymentMethod,
        idempotencyKey: idempotencyKeyRef.current,
      });
      const confirmed = await apiClient.createBooking(payload, idempotencyKeyRef.current);
      // Purchase completed: a subsequent booking must use a fresh key.
      idempotencyKeyRef.current = null;
      clearBookingProgress(config.id);
      onBookingConfirmed(confirmed);
    } catch (error) {
      if (error instanceof ApiError && error.issues && error.issues.length > 0) {
        // Localized, field-level server validation (same messageKeys as local checks).
        setErrorMessages(
          error.issues.map((issue) => t(issue.messageKey, issue.params)),
        );
      } else {
        setErrorMessages([
          error instanceof Error ? error.message : t('booking.submitError'),
        ]);
      }
      if (error instanceof ApiError && error.status === 409) {
        // Key was bound to a different payload: the next submit is a new
        // purchase intent and must mint a fresh key.
        idempotencyKeyRef.current = null;
      }
    } finally {
      setSubmitting(false);
      submittingRef.current = false;
    }
  };

  const allDaysCard = (
    <Card>
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        <SectionHeader
          title={t('booking.stepAllDays')}
          subtitle={t('booking.stepAllDaysDesc')}
          icon={<AllInclusiveIcon color="primary" />}
        />
        <Stack spacing={1.5}>
          <QuantityStepper
            label={t('booking.adultLabel', { minAge: config.adultMinAge })}
            caption={t('booking.perPersonAllDays', {
              price: formatCurrency(config.allDaysAdultPrice, config.currency),
            })}
            value={selection.allDaysAdults}
            onChange={(allDaysAdults) => setSelection((s) => ({ ...s, allDaysAdults }))}
          />
          <QuantityStepper
            label={t('booking.childLabel', {
              minAge: config.childMinAge,
              maxAge: config.adultMinAge - 1,
            })}
            caption={t('booking.perPersonAllDays', {
              price: formatCurrency(config.allDaysChildPrice, config.currency),
            })}
            value={selection.allDaysChildren}
            onChange={(allDaysChildren) =>
              setSelection((s) => ({ ...s, allDaysChildren }))
            }
          />
          <QuantityStepper
            label={t('booking.infantLabel', { minAge: config.childMinAge })}
            caption={t('booking.freeLabel')}
            value={selection.allDaysInfants}
            onChange={(allDaysInfants) => setSelection((s) => ({ ...s, allDaysInfants }))}
          />
        </Stack>
      </CardContent>
    </Card>
  );

  const perDayCard = (
    <Card>
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        <SectionHeader
          title={t('booking.stepPerDay')}
          subtitle={t('booking.stepPerDayDesc', {
            adults: config.familyPassAdults,
            children: config.familyPassChildren,
            price: formatCurrency(config.familyPassPrice, config.currency),
          })}
          icon={<CalendarMonthIcon color="primary" />}
        />
        <Stack spacing={1.5}>
          {activeDays.map((day) => (
            <DaySelectionCard
              key={day.id}
              day={day}
              config={config}
              selection={getDaySelection(day.id)}
              onChange={(next) => updateDaySelection(day.id, next)}
            />
          ))}
        </Stack>
      </CardContent>
    </Card>
  );

  const eventProducts = useMemo(() => getEventProducts(config), [config]);

  const getProductQuantity = (productId: string) => {
    return selection.productSelections?.find((p) => p.productId === productId)?.quantity ?? 0;
  };

  const setProductQuantity = (productId: string, quantity: number) => {
    setSelection((prev) => {
      const base =
        prev.productSelections && prev.productSelections.length > 0
          ? prev.productSelections
          : eventProducts.map((p) => ({ productId: p.id, quantity: 0 }));
      const nextSelections = base.some((p) => p.productId === productId)
        ? base.map((p) => (p.productId === productId ? { ...p, quantity } : p))
        : [...base, { productId, quantity }];
      return {
        ...prev,
        productSelections: nextSelections,
      };
    });
  };

  const productsCard =
    eventProducts.length > 0 ? (
      <Card>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <SectionHeader
            title={
              eventProducts.length === 1
                ? eventProducts[0].name
                : t('booking.stepProducts')
            }
            subtitle={t('booking.stepProductsDesc')}
            icon={<Inventory2Icon color="primary" />}
          />
          <Stack spacing={1.5}>
            {eventProducts.map((prod, idx) => (
              <QuantityStepper
                key={prod.id}
                label={prod.name}
                caption={t('booking.perPair', {
                  price: formatCurrency(prod.price, config.currency),
                })}
                value={getProductQuantity(prod.id)}
                onChange={(qty) => setProductQuantity(prod.id, qty)}
              />
            ))}
          </Stack>
        </CardContent>
      </Card>
    ) : null;

  const payerCard = (
    <Card>
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        <SectionHeader
          title={t('booking.stepPayer')}
          subtitle={t('booking.stepPayerDesc', { minAge: config.payerMinAge })}
          icon={<CreditCardIcon color="primary" />}
        />

        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField
              required
              fullWidth
              label={t('booking.fullName')}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField
              required
              fullWidth
              type="number"
              label={t('booking.age')}
              value={age}
              onChange={(e) => setAge(e.target.value)}
              slotProps={{ htmlInput: { min: 1, max: 120 } }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField
              required
              fullWidth
              type="email"
              label={t('booking.email')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField
              required
              fullWidth
              type="tel"
              label={t('booking.phone')}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </Grid>
          <Grid size={{ xs: 12 }}>
            <TextField
              fullWidth
              multiline
              minRows={2}
              label={t('booking.notes')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Grid>
        </Grid>

        <Box sx={{ mt: 3 }}>
          <FormControl component="fieldset">
            <Typography variant="subtitle2" fontWeight={700} gutterBottom>
              {t('booking.paymentMethod')}
            </Typography>
            <RadioGroup
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            >
              <FormControlLabel
                value="CARD_SIMULATED"
                control={<Radio />}
                label={t('booking.paymentCard')}
              />
              <FormControlLabel
                value="UPI_SIMULATED"
                control={<Radio />}
                label={t('booking.paymentUpi')}
              />
              <FormControlLabel
                value="COUNTER_RESERVED"
                control={<Radio />}
                label={t('booking.paymentCounter')}
              />
            </RadioGroup>
          </FormControl>

          <Alert severity="info" sx={{ mt: 1.5 }}>
            {t('booking.simulatedNotice')}
          </Alert>
        </Box>
      </CardContent>
    </Card>
  );

  const selectedDays = activeDays.filter((d) => selectedDayIds.includes(d.id));

  const step1PassTypeContent = (
    <Stack spacing={2.5}>
      {allDaysEnabled && (
        <FormControl component="fieldset">
          <RadioGroup
            value={passMode}
            onChange={(e) => handlePassModeChange(e.target.value as 'ALL_DAYS' | 'SPECIFIC_DAYS')}
          >
            <Grid container spacing={1.5}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Card
                  variant="outlined"
                  onClick={() => handlePassModeChange('ALL_DAYS')}
                  sx={{
                    cursor: 'pointer',
                    borderColor: passMode === 'ALL_DAYS' ? 'primary.main' : 'divider',
                    bgcolor: passMode === 'ALL_DAYS' ? 'rgba(184, 59, 29, 0.04)' : 'background.paper',
                  }}
                >
                  <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                    <FormControlLabel
                      value="ALL_DAYS"
                      control={<Radio />}
                      sx={{ m: 0, width: '100%', alignItems: 'flex-start' }}
                      label={
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pt: 0.25 }}>
                          <AllInclusiveIcon color="primary" fontSize="small" />
                          <Box>
                            <Typography variant="subtitle2" fontWeight={700}>
                              {t('booking.stepAllDays')}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" display="block">
                              {t('booking.allDaysCardSub')}
                            </Typography>
                          </Box>
                        </Box>
                      }
                    />
                  </CardContent>
                </Card>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Card
                  variant="outlined"
                  onClick={() => handlePassModeChange('SPECIFIC_DAYS')}
                  sx={{
                    cursor: 'pointer',
                    borderColor: passMode === 'SPECIFIC_DAYS' ? 'primary.main' : 'divider',
                    bgcolor:
                      passMode === 'SPECIFIC_DAYS' ? 'rgba(184, 59, 29, 0.04)' : 'background.paper',
                  }}
                >
                  <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                    <FormControlLabel
                      value="SPECIFIC_DAYS"
                      control={<Radio />}
                      sx={{ m: 0, width: '100%', alignItems: 'flex-start' }}
                      label={
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pt: 0.25 }}>
                          <CalendarMonthIcon color="primary" fontSize="small" />
                          <Box>
                            <Typography variant="subtitle2" fontWeight={700}>
                              {t('booking.stepPerDay')}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" display="block">
                              {t('booking.specificDaysCardSub')}
                            </Typography>
                          </Box>
                        </Box>
                      }
                    />
                  </CardContent>
                </Card>
              </Grid>
            </Grid>
          </RadioGroup>
        </FormControl>
      )}

      {(passMode === 'SPECIFIC_DAYS' || !allDaysEnabled) && (
        <Box>
          <Typography variant="subtitle2" fontWeight={700} gutterBottom>
            {t('booking.selectDaysHeading')}
          </Typography>
          <Stack spacing={1}>
            {activeDays.map((day) => {
              const checked = selectedDayIds.includes(day.id);
              return (
                <Card
                  key={day.id}
                  variant="outlined"
                  onClick={() => toggleSelectedDay(day.id)}
                  sx={{
                    cursor: 'pointer',
                    borderColor: checked ? 'primary.main' : 'divider',
                    borderLeftWidth: checked ? 4 : 1,
                    borderLeftStyle: 'solid',
                    bgcolor: checked ? 'rgba(184, 59, 29, 0.04)' : 'background.paper',
                    transition: 'border-color 0.15s ease',
                  }}
                >
                  <CardContent
                    sx={{
                      py: 1,
                      px: 1.5,
                      '&:last-child': { pb: 1 },
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                    }}
                  >
                    <Checkbox checked={checked} color="primary" sx={{ p: 0.5 }} />
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="subtitle2" fontWeight={700} noWrap>
                        {day.label}
                      </Typography>
                      <Typography variant="subtitle2" fontWeight={700} noWrap>
                        {formatFestivalDate(day.date, i18n.language)}
                      </Typography>
                    </Box>
                    <Box sx={{ flexShrink: 0, textAlign: 'right' }}>
                      {day.isOpenForCheckIn && day.isActive ? (
                        <Chip
                          size="small"
                          color="success"
                          variant="outlined"
                          label={t('booking.gateOpen')}
                          sx={{ mb: 0.5 }}
                        />
                      ) : null}
                      <Typography variant="caption" color="text.secondary" display="block">
                        {t('booking.fromPrice', {
                          price: formatCurrency(
                            day.adultPrice ?? config.dayPassAdultPrice,
                            config.currency,
                          ),
                        })}
                      </Typography>
                    </Box>
                  </CardContent>
                </Card>
              );
            })}
          </Stack>
        </Box>
      )}
    </Stack>
  );

  const step2TicketsContent = (
    <Stack spacing={2.5}>
      {passMode === 'ALL_DAYS' ? (
        allDaysCard
      ) : selectedDays.length === 0 ? (
        <Alert severity="info">
          {t('booking.selectDaysFirst')}
        </Alert>
      ) : (
        <Stack spacing={1.5}>
          <SectionHeader
            title={t('booking.perDayTitle')}
            subtitle={t('booking.stepPerDayDesc', {
              adults: config.familyPassAdults,
              children: config.familyPassChildren,
              price: formatCurrency(config.familyPassPrice, config.currency),
            })}
            icon={<CalendarMonthIcon color="primary" />}
          />
          {selectedDays.map((day) => (
            <DaySelectionCard
              key={day.id}
              day={day}
              config={config}
              selection={getDaySelection(day.id)}
              onChange={(next) => updateDaySelection(day.id, next)}
            />
          ))}
        </Stack>
      )}
      {productsCard}
    </Stack>
  );

  const step3PaymentContent = (
    <Stack spacing={2.5}>
      {payerCard}
      <Card variant="outlined">
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <PriceBreakdownList pricing={pricing} config={config} />

          {errorMessages.length > 0 && (
            <Alert severity="error" role="alert" ref={errorSummaryRef} tabIndex={-1} sx={{ mt: 2, '&:focus': { outline: 'none' } }}>
              <Stack spacing={0.5}>
                {errorMessages.map((msg, idx) => (
                  <Typography key={idx} variant="body2">
                    {msg}
                  </Typography>
                ))}
              </Stack>
            </Alert>
          )}

          <Button
            type="submit"
            variant="contained"
            size="large"
            fullWidth
            disabled={submitting}
            sx={{ mt: 2.5, py: 1.5, fontSize: '1rem' }}
          >
            {submitting
              ? t('booking.processing')
              : t('booking.proceedToPay', {
                  total: formatCurrency(pricing.totalAmount, pricing.currency),
                })}
          </Button>
          <Typography
            variant="caption"
            color="text.secondary"
            align="center"
            display="block"
            sx={{ mt: 1.25 }}
          >
            {t('booking.nonRefundable')}
          </Typography>
        </CardContent>
      </Card>
    </Stack>
  );

  const step1Summary =
    passMode === 'ALL_DAYS'
      ? t('booking.allDaysShort')
      : selectedDays.length > 0
        ? t('booking.daysSelected', { count: selectedDays.length })
        : t('booking.chooseDays');

  const step2Summary =
    totalSelectedPasses > 0
      ? `${t('booking.ticketsSelected', { count: totalSelectedPasses })}${totalProductsQty > 0 ? ` ${t('booking.addonShort', { count: totalProductsQty })}` : ''}`
      : t('booking.selectCounts');

  const resumeAlert = resumedNotice ? (
    <Alert
      severity="info"
      sx={{
        py: 0.75,
        alignItems: 'center',
        '& .MuiAlert-icon': { py: 0, mr: 1.25, alignItems: 'center' },
        '& .MuiAlert-message': { width: '100%', py: 0.25 },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
          width: '100%',
        }}
      >
        <Typography variant="body2" sx={{ minWidth: 0, flex: 1 }}>
          {t('booking.resumedProgress')}
        </Typography>
        <Button
          color="inherit"
          size="small"
          variant="outlined"
          startIcon={<RestartAltIcon sx={{ fontSize: 16 }} />}
          onClick={handleReset}
          sx={{
            flexShrink: 0,
            whiteSpace: 'nowrap',
            px: { xs: 1.25, sm: 1.5 },
            py: 0.5,
            minHeight: 34,
            fontSize: '0.8rem',
            lineHeight: 1.2,
          }}
        >
          {t('booking.startOver')}
        </Button>
      </Box>
    </Alert>
  ) : null;

  const renderMobileStepTabLabel = (stepNum: number, label: string, completed: boolean) => {
    const isActive = activeStep === stepNum - 1;
    return (
      <Stack spacing={0.5} alignItems="center">
        <Box
          sx={{
            width: 24,
            height: 24,
            borderRadius: '50%',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '0.75rem',
            fontWeight: 700,
            bgcolor: completed
              ? 'success.main'
              : isActive
                ? 'primary.main'
                : 'action.hover',
            color: completed || isActive ? '#FFFFFF' : 'text.secondary',
          }}
        >
          {completed ? <CheckCircleIcon sx={{ fontSize: 16 }} /> : stepNum}
        </Box>
        <Typography
          variant="caption"
          fontWeight={isActive ? 700 : 600}
          sx={{ lineHeight: 1.2, textTransform: 'none' }}
        >
          {label}
        </Typography>
      </Stack>
    );
  };

  // Shared sticky total/nav bar (mobile + desktop): steps 1-2 only; on
  // step 3 the itemised breakdown + Pay button already end the flow.
  const stickyNavBar =
    activeStep < 2 ? (
      <Card variant="outlined" sx={{ position: 'sticky', bottom: 8, zIndex: 2 }}>
        <CardContent
          sx={{
            p: 1.5,
            '&:last-child': { pb: 1.5 },
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.5,
          }}
        >
          <Box>
            <Typography variant="caption" color="text.secondary" display="block">
              {t('booking.totalShort')}
            </Typography>
            <Typography
              variant="subtitle1"
              fontWeight={800}
              color="primary.main"
              aria-live="polite"
              aria-atomic="true"
            >
              {formatCurrency(pricing.totalAmount, pricing.currency)}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1}>
            {activeStep > 0 && (
              <Button
                variant="outlined"
                size="medium"
                startIcon={<ArrowBackIcon />}
                onClick={() => goToStep(activeStep - 1)}
              >
                {t('booking.back')}
              </Button>
            )}
            <Button
              variant="contained"
              size="medium"
              endIcon={<ArrowForwardIcon />}
              onClick={() => goToStep(activeStep + 1)}
            >
              {t('booking.next')}
            </Button>
          </Stack>
        </CardContent>
      </Card>
    ) : null;

  if (isMobile) {
    return (
      <Box component="form" onSubmit={handleSubmit} noValidate>
        <Stack spacing={2.5}>
          {resumeAlert}
          <Card
            variant="outlined"
            sx={{
              mx: -1.5,
              borderRadius: 0,
              borderLeft: 0,
              borderRight: 0,
            }}
          >
            <Tabs
              value={activeStep}
              onChange={(_, next) => goToStep(next)}
              variant="fullWidth"
              indicatorColor="primary"
              textColor="primary"
            >
              <Tab
                label={renderMobileStepTabLabel(1, t('booking.tabPassDays'), activeStep > 0)}
                sx={{ minHeight: 60, py: 1, px: 0.5 }}
              />
              <Tab
                label={renderMobileStepTabLabel(
                  2,
                  t('booking.tabTickets'),
                  activeStep > 1 && totalSelectedPasses > 0,
                )}
                sx={{ minHeight: 60, py: 1, px: 0.5 }}
              />
              <Tab
                label={renderMobileStepTabLabel(3, t('booking.tabPay'), false)}
                sx={{ minHeight: 60, py: 1, px: 0.5 }}
              />
            </Tabs>
          </Card>

          {activeStep === 0 && (
            <Card>
              <CardContent sx={{ p: 2 }}>{step1PassTypeContent}</CardContent>
            </Card>
          )}
          {activeStep === 1 && step2TicketsContent}
          {activeStep === 2 && step3PaymentContent}

          {stepWarning && <Alert severity="warning" role="alert">{stepWarning}</Alert>}

          {stickyNavBar}
        </Stack>
      </Box>
    );
  }

  return (
    <Box component="form" onSubmit={handleSubmit} noValidate>
      <Stack spacing={2}>
        {resumeAlert}
        <Accordion expanded={activeStep === 0} onChange={() => goToStep(0)}>
          <AccordionSummary id={`booking-step-0-summary`} tabIndex={-1} sx={{ '&:focus': { outline: 'none' } }} expandIcon={<ExpandMoreIcon />}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', pr: 1.5 }}>
              <Typography variant="h6" fontWeight={700}>
                {t('booking.step1Title')}
              </Typography>
              <Chip size="small" color={activeStep > 0 ? 'success' : 'default'} label={step1Summary} />
            </Box>
          </AccordionSummary>
          <AccordionDetails>
            <Stack spacing={2}>
              {step1PassTypeContent}
              <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button
                  variant="contained"
                  endIcon={<ArrowForwardIcon />}
                  onClick={() => goToStep(1)}
                >
                  {t('booking.continueToTickets')}
                </Button>
              </Box>
            </Stack>
          </AccordionDetails>
        </Accordion>

        <Accordion expanded={activeStep === 1} onChange={() => goToStep(1)}>
          <AccordionSummary id={`booking-step-1-summary`} tabIndex={-1} sx={{ '&:focus': { outline: 'none' } }} expandIcon={<ExpandMoreIcon />}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', pr: 1.5 }}>
              <Typography variant="h6" fontWeight={700}>
                {t('booking.step2Title')}
              </Typography>
              <Chip size="small" color={totalSelectedPasses > 0 ? 'primary' : 'default'} label={step2Summary} />
            </Box>
          </AccordionSummary>
          <AccordionDetails>
            <Stack spacing={2}>
              {step2TicketsContent}
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <Button variant="outlined" startIcon={<ArrowBackIcon />} onClick={() => goToStep(0)}>
                  {t('booking.back')}
                </Button>
                <Button
                  variant="contained"
                  endIcon={<ArrowForwardIcon />}
                  onClick={() => goToStep(2)}
                >
                  {t('booking.continueToPayment')}
                </Button>
              </Box>
            </Stack>
          </AccordionDetails>
        </Accordion>

        <Accordion expanded={activeStep === 2} onChange={() => goToStep(2)}>
          <AccordionSummary id={`booking-step-2-summary`} tabIndex={-1} sx={{ '&:focus': { outline: 'none' } }} expandIcon={<ExpandMoreIcon />}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', pr: 1.5 }}>
              <Typography variant="h6" fontWeight={700}>
                {t('booking.step3Title')}
              </Typography>
              <Chip
                size="small"
                color="primary"
                variant="outlined"
                label={formatCurrency(pricing.totalAmount, pricing.currency)}
              />
            </Box>
          </AccordionSummary>
          <AccordionDetails>
            <Stack spacing={2}>
              {step3PaymentContent}
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Button variant="outlined" startIcon={<ArrowBackIcon />} onClick={() => goToStep(1)}>
                  {t('booking.backToTickets')}
                </Button>
                <Button
                  size="small"
                  color="inherit"
                  startIcon={<RestartAltIcon />}
                  onClick={handleReset}
                >
                  {t('booking.startOver')}
                </Button>
              </Box>
            </Stack>
          </AccordionDetails>
        </Accordion>

        {stepWarning && <Alert severity="warning" role="alert">{stepWarning}</Alert>}
      </Stack>
    </Box>
  );
}
