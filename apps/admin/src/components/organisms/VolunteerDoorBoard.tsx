import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  Grid2 as Grid,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FilterListIcon from '@mui/icons-material/FilterList';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import PaymentsIcon from '@mui/icons-material/Payments';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import RemoveIcon from '@mui/icons-material/Remove';
import SearchIcon from '@mui/icons-material/Search';
import {
  getEventProducts,
  getOrderedProductQuantity,
  getLatestOpenedDay,
  mergeDaySelections,
  type BookingRecord,
  type EventProduct,
  type FestivalDay,
  type FestivalPricingConfig,
  type PaymentMethod,
  type SortDirection,
  type VolunteerSortField,
} from '@garba/shared';
import { lazy, Suspense, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { PriceTag } from '../atoms/PriceTag';
import { StatusChip } from '../atoms/StatusChip';
// Camera/QR decoding is heavy and only needed on gate stations that scan.
const QrScannerDialog = lazy(() =>
  import('../molecules/QrScannerDialog').then((m) => ({ default: m.QrScannerDialog })),
);

type GatePaymentMode = 'CASH' | 'CARD_SIMULATED' | 'UPI_SIMULATED';

const PAYMENT_MODE_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Cash',
  CARD_SIMULATED: 'Card (Simulated)',
  UPI_SIMULATED: 'UPI (Simulated)',
  COUNTER_RESERVED: 'Pay at Counter',
};

export interface VolunteerDoorBoardProps {
  bookings: BookingRecord[];
  totalCount?: number;
  page?: number;
  rowsPerPage?: number;
  sortBy?: VolunteerSortField;
  sortOrder?: SortDirection;
  config: FestivalPricingConfig;
  events?: FestivalPricingConfig[];
  search: string;
  statusFilter: string;
  checkedInFilter: string;
  dayFilter: string;
  onSearchChange: (val: string) => void;
  onStatusFilterChange: (val: string) => void;
  onCheckedInFilterChange: (val: string) => void;
  onDayFilterChange: (val: string) => void;
  onPageChange?: (page: number) => void;
  onRowsPerPageChange?: (rowsPerPage: number) => void;
  onSortChange?: (field: VolunteerSortField) => void;
  onToggleCheckIn: (
    bookingId: string,
    nextCheckedIn: boolean,
    dayId?: string,
    quantities?: { adults?: number; children?: number; infants?: number },
  ) => void | Promise<boolean>;
  onToggleDistribute?: (
    bookingId: string,
    productId: string,
    deliveredQuantity: number,
  ) => void | Promise<boolean>;
  onMarkPaid?: (bookingId: string, paymentMethod: GatePaymentMode) => void | Promise<boolean>;
  onFind?: () => void;
  recentScans?: string[];
  onRecentScan?: (code: string) => void;
}

function formatShortDay(day: FestivalDay): string {
  const base = day.label.split(' - ')[0]?.split('(')[0]?.trim() || day.id;
  const parsed = new Date(`${day.date}T00:00:00`);
  const shortDate = Number.isNaN(parsed.getTime())
    ? day.date
    : parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${base} (${shortDate})`;
}

type DayQuantities = { adults: number; children: number; infants: number };

/** Booked headcount per category for one day (All-Days + that day's specific counts). */
function dayEntitlement(
  booking: BookingRecord,
  config: FestivalPricingConfig,
  dayId: string,
): DayQuantities {
  const count = (v: unknown): number => {
    const n = typeof v === 'number' ? Math.floor(v) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const sel = booking.selection;
  let adults = 0;
  let children = 0;
  let infants = 0;
  if (sel && config.allDaysEnabled !== false) {
    adults += count(sel.allDaysAdults);
    children += count(sel.allDaysChildren);
    infants += count(sel.allDaysInfants);
  }
  const daySel = sel ? mergeDaySelections(sel).get(dayId) : undefined;
  if (daySel) {
    adults += count(daySel.adults);
    children += count(daySel.children);
    infants += count(daySel.infants);
  }
  return { adults, children, infants };
}

/** Current checked-in counts for a day (legacy full-day check-ins read as entitlement). */
function currentDayQuantities(
  booking: BookingRecord,
  dayId: string,
  entitlement: DayQuantities,
): DayQuantities {
  const stored = booking.checkedInQuantities?.[dayId];
  if (stored) {
    return {
      adults: stored.adults ?? 0,
      children: stored.children ?? 0,
      infants: stored.infants ?? 0,
    };
  }
  if (booking.checkedInDays?.includes(dayId)) return { ...entitlement };
  return { adults: 0, children: 0, infants: 0 };
}

const LINE_ITEM_LABELS: Record<string, string> = {
  all_days_adult: 'All-Days (Adult)',
  all_days_child: 'All-Days (Child)',
  all_days_infant: 'All-Days (Under 5 Free)',
  family_pass: 'Family Pass',
  day_pass_adult: 'Day Pass (Adult)',
  day_pass_child: 'Day Pass (Child)',
  day_pass_infant: 'Day Entry (Under 5 Free)',
  product: 'Add-on',
};

/**
 * Organism rendering the volunteer door list, KPI cards, filters, and PBAC-gated check-in controls.
 */
export function VolunteerDoorBoard({
  bookings,
  totalCount,
  page = 0,
  rowsPerPage = 10,
  sortBy = 'createdAt',
  sortOrder = 'desc',
  config,
  events,
  search,
  statusFilter,
  checkedInFilter,
  dayFilter,
  onSearchChange,
  onStatusFilterChange,
  onCheckedInFilterChange,
  onDayFilterChange,
  onPageChange,
  onRowsPerPageChange,
  onSortChange,
  onToggleCheckIn,
  onToggleDistribute,
  onMarkPaid,
  onFind,
  recentScans,
  onRecentScan,
}: VolunteerDoorBoardProps) {
  const { user, can } = useAuth();
  const canCheckIn = can('bookings:checkin');
  const isAdmin = user?.role === 'ADMIN';
  const isRegularVolunteer = user?.role === 'VOLUNTEER';

  const [payTarget, setPayTarget] = useState<BookingRecord | null>(null);
  const [selectedPaymentMode, setSelectedPaymentMode] = useState<GatePaymentMode>('CASH');
  const [paying, setPaying] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [deliveryTarget, setDeliveryTarget] = useState<{
    booking: BookingRecord;
    product: EventProduct;
    orderedQty: number;
    currentDeliveredQty: number;
  } | null>(null);
  const [deliveryQty, setDeliveryQty] = useState(0);
  const [delivering, setDelivering] = useState(false);
  const [checkInTarget, setCheckInTarget] = useState<{
    booking: BookingRecord;
    day: FestivalDay;
    entitlement: DayQuantities;
  } | null>(null);
  const [checkInDraft, setCheckInDraft] = useState<DayQuantities>({
    adults: 0,
    children: 0,
    infants: 0,
  });
  const [savingCheckIn, setSavingCheckIn] = useState(false);
  const theme = useTheme();
  const isMobileLayout = useMediaQuery(theme.breakpoints.down('md'));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilterCount = [statusFilter, checkedInFilter, dayFilter].filter(
    (v) => v && v !== 'ALL',
  ).length;

  const handleConfirmDelivery = async () => {
    if (!deliveryTarget || !onToggleDistribute) return;
    const remaining = Math.max(0, deliveryTarget.orderedQty - deliveryTarget.currentDeliveredQty);
    if (remaining <= 0) {
      setDeliveryTarget(null);
      return;
    }
    const toDeliverNow = Math.max(1, Math.min(remaining, Math.floor(deliveryQty)));
    const nextTotalDelivered = deliveryTarget.currentDeliveredQty + toDeliverNow;
    setDelivering(true);
    try {
      const ok = await onToggleDistribute(
        deliveryTarget.booking.id,
        deliveryTarget.product.id,
        nextTotalDelivered,
      );
      //false = API rejected; keep the dialog open so nothing is handed out unrecorded.
      if (ok !== false) {
        setDeliveryTarget(null);
      }
    } finally {
      setDelivering(false);
    }
  };

  const handleConfirmCheckIn = async (quantities: DayQuantities) => {
    if (!checkInTarget || !onToggleCheckIn) return;
    setSavingCheckIn(true);
    try {
      const total = quantities.adults + quantities.children + quantities.infants;
      const ok = await onToggleCheckIn(
        checkInTarget.booking.id,
        total > 0,
        checkInTarget.day.id,
        quantities,
      );
      if (ok !== false) {
        setCheckInTarget(null);
      }
    } finally {
      setSavingCheckIn(false);
    }
  };

  const handleConfirmPay = async () => {
    if (!payTarget || !onMarkPaid) return;
    setPaying(true);
    try {
      const ok = await onMarkPaid(payTarget.id, selectedPaymentMode);
      if (ok !== false) {
        setPayTarget(null);
      }
    } finally {
      setPaying(false);
    }
  };

  const filterFields = !isRegularVolunteer ? (
    <>
                <Grid size={{ xs: 12, sm: 4, md: 2.3 }}>
                  <FormControl fullWidth size="small">
                    <InputLabel>Payment Status</InputLabel>
                    <Select
                      label="Payment Status"
                      value={statusFilter}
                      onChange={(e) => onStatusFilterChange(e.target.value)}
                    >
                      <MenuItem value="ALL">All</MenuItem>
                      <MenuItem value="PAID">Paid</MenuItem>
                      <MenuItem value="PENDING_COUNTER">Pay at Counter</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid size={{ xs: 12, sm: 4, md: 2.3 }}>
                  <FormControl fullWidth size="small">
                    <InputLabel>Check-In</InputLabel>
                    <Select
                      label="Check-In"
                      value={checkedInFilter}
                      onChange={(e) => onCheckedInFilterChange(e.target.value)}
                    >
                      <MenuItem value="ALL">All</MenuItem>
                      <MenuItem value="true">Checked In</MenuItem>
                      <MenuItem value="false">Not Checked In</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid size={{ xs: 12, sm: 4, md: 2.4 }}>
                  <FormControl fullWidth size="small">
                    <InputLabel>Festival Night</InputLabel>
                    <Select
                      label="Festival Night"
                      value={dayFilter}
                      onChange={(e) => onDayFilterChange(e.target.value)}
                    >
                      <MenuItem value="ALL">All</MenuItem>
                      {config.festivalDays.map((day) => (
                        <MenuItem key={day.id} value={day.id}>
                          {day.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Grid>
    </>
  ) : null;

  return (
    <Stack spacing={3} sx={{ width: '100%', minWidth: 0 }}>
      <Card
        sx={{
          position: 'sticky',
          top: { xs: 56, sm: 64 },
          zIndex: 3,
        }}
      >
        <CardContent sx={{ p: 2 }}>
          {isRegularVolunteer && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              Enter a confirmation code, name, email, or phone number below — or scan the guest&apos;s QR code — to find a booking for check-in.
            </Typography>
          )}
          <Grid container spacing={2} alignItems="center">
            <Grid size={{ xs: 12, md: isRegularVolunteer ? 12 : 5 }}>
              <Stack
                direction="row"
                spacing={1}
                component="form"
                onSubmit={(e: React.FormEvent) => {
                  e.preventDefault();
                  onFind?.();
                }}
              >
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Search by code, name, email, or phone..."
                  value={search}
                  onChange={(e) => onSearchChange(e.target.value)}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon />
                        </InputAdornment>
                      ),
                    },
                  }}
                />
                <Button
                  type="submit"
                  variant="contained"
                  size="small"
                  aria-label="Find"
                  sx={{
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    minWidth: { xs: 40, sm: 'auto' },
                    px: { xs: 1, sm: 2 },
                    gap: { xs: 0, sm: 0.75 },
                  }}
                >
                  <SearchIcon fontSize="small" />
                  <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                    Find
                  </Box>
                </Button>
                <Button
                  type="button"
                  variant="outlined"
                  size="small"
                  aria-label="Scan QR"
                  onClick={() => setScannerOpen(true)}
                  sx={{
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    minWidth: { xs: 40, sm: 'auto' },
                    px: { xs: 1, sm: 2 },
                    gap: { xs: 0, sm: 0.75 },
                  }}
                >
                  <QrCodeScannerIcon fontSize="small" />
                  <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                    Scan QR
                  </Box>
                </Button>
              </Stack>
              {recentScans && recentScans.length > 0 && (
                <Stack
                  direction="row"
                  spacing={0.75}
                  flexWrap="wrap"
                  useFlexGap
                  sx={{ mt: 1 }}
                >
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ alignSelf: 'center' }}
                  >
                    Recent:
                  </Typography>
                  {recentScans.map((code) => (
                    <Chip
                      key={code}
                      label={code}
                      size="small"
                      variant="outlined"
                      onClick={() => onRecentScan?.(code)}
                    />
                  ))}
                </Stack>
              )}
            </Grid>
            {!isRegularVolunteer &&
              (isMobileLayout ? (
                <Grid size={{ xs: 12 }}>
                  <Accordion
                    expanded={filtersOpen}
                    onChange={(_, expanded) => setFiltersOpen(expanded)}
                    elevation={0}
                    sx={{
                      border: '1px solid',
                      borderColor: 'divider',
                      borderRadius: 1,
                      '&:before': { display: 'none' },
                    }}
                  >
                    <AccordionSummary expandIcon={<ExpandMoreIcon />} aria-label="Door filters">
                      <Stack direction="row" alignItems="center" spacing={1}>
                        <FilterListIcon fontSize="small" color="action" />
                        <Typography variant="subtitle2" fontWeight={700}>
                          Filters
                        </Typography>
                        {activeFilterCount > 0 && (
                          <Chip
                            size="small"
                            color="primary"
                            label={`${activeFilterCount} active`}
                          />
                        )}
                      </Stack>
                    </AccordionSummary>
                    <AccordionDetails sx={{ p: 2, pt: 0 }}>
                      <Grid container spacing={2}>
                        {filterFields}
                      </Grid>
                    </AccordionDetails>
                  </Accordion>
                </Grid>
              ) : (
                filterFields
              ))}
          </Grid>
        </CardContent>
      </Card>

      {(!isRegularVolunteer || search.trim().length > 0) && (
        <Card sx={{ width: '100%' }}>
          {onSortChange && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: { xs: 'space-between', md: 'flex-end' },
                gap: 1,
                px: 2,
                py: 1.25,
                borderBottom: '1px solid',
                borderColor: 'divider',
              }}
            >
              <FormControl size="small" sx={{ flex: { xs: 1, md: '0 0 auto' }, minWidth: { md: 220 } }}>
                <InputLabel>Sort By</InputLabel>
                <Select
                  label="Sort By"
                  value={sortBy}
                  onChange={(e) => onSortChange(e.target.value as VolunteerSortField)}
                >
                  <MenuItem value="createdAt">Created Time</MenuItem>
                  <MenuItem value="confirmationCode">Confirmation Code</MenuItem>
                  <MenuItem value="payerName">Payer Name</MenuItem>
                  <MenuItem value="status">Payment Status</MenuItem>
                </Select>
              </FormControl>
              <Button
                size="small"
                variant="outlined"
                onClick={() => onSortChange(sortBy)}
                sx={{ whiteSpace: 'nowrap', flexShrink: 0 }}
              >
                {sortOrder === 'asc' ? 'Asc ↑' : 'Desc ↓'}
              </Button>
            </Box>
          )}
          <TableContainer sx={{ width: '100%', overflowX: { xs: 'visible', md: 'auto' } }}>
          <Table
            size="small"
            aria-label="Volunteer Door Check-In Table"
            sx={{
              display: { xs: 'block', md: 'table' },
              width: '100%',
              tableLayout: { md: 'fixed' },
              '& .MuiTableCell-root': { px: { md: 1.25 } },
            }}
          >
            <colgroup>
              <col style={{ width: '20%' }} />
              <col style={{ width: '20%' }} />
              <col style={{ width: '19%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '32%' }} />
            </colgroup>
            <TableHead sx={{ display: { xs: 'none', md: 'table-header-group' } }}>
              <TableRow
                sx={{
                  bgcolor: 'rgba(107, 29, 47, 0.06)',
                  '& th': { whiteSpace: 'nowrap' },
                }}
              >
                <TableCell sortDirection={sortBy === 'confirmationCode' ? sortOrder : false}>
                  {onSortChange ? (
                    <TableSortLabel
                      active={sortBy === 'confirmationCode'}
                      direction={sortBy === 'confirmationCode' ? sortOrder : 'asc'}
                      onClick={() => onSortChange('confirmationCode')}
                    >
                      Confirmation Code
                    </TableSortLabel>
                  ) : (
                    'Confirmation Code'
                  )}
                </TableCell>
                <TableCell sortDirection={sortBy === 'payerName' ? sortOrder : false}>
                  {onSortChange ? (
                    <TableSortLabel
                      active={sortBy === 'payerName'}
                      direction={sortBy === 'payerName' ? sortOrder : 'asc'}
                      onClick={() => onSortChange('payerName')}
                    >
                      Payer
                    </TableSortLabel>
                  ) : (
                    'Payer'
                  )}
                </TableCell>
                <TableCell>Passes &amp; Items</TableCell>
                <TableCell align="right">Total</TableCell>
                <TableCell align="right">Door Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody sx={{ display: { xs: 'block', md: 'table-row-group' } }}>
              {bookings.length === 0 ? (
                <TableRow sx={{ display: { xs: 'block', md: 'table-row' } }}>
                  <TableCell
                    colSpan={5}
                    align="center"
                    sx={{ display: { xs: 'block', md: 'table-cell' }, py: 4, borderBottom: { xs: 'none', md: undefined } }}
                  >
                    <Typography color="text.secondary">
                      No bookings match your filters.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                bookings.map((booking) => (
                  <TableRow
                    key={booking.id}
                    hover
                    sx={(theme) => ({
                      [theme.breakpoints.down('md')]: {
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 1.25,
                        p: 2,
                        borderBottom: '1px solid',
                        borderColor: 'divider',
                      },
                    })}
                  >
                    <TableCell
                      sx={(theme) => ({
                        whiteSpace: 'normal',
                        [theme.breakpoints.down('md')]: {
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          justifyContent: 'flex-start',
                          gap: 0.5,
                          p: 0,
                          borderBottom: 'none',
                        },
                      })}
                    >
                      <Typography
                        fontWeight={800}
                        color="primary.main"
                        sx={{ overflowWrap: 'anywhere', wordBreak: 'break-word', lineHeight: 1.35 }}
                      >
                        {booking.confirmationCode}
                      </Typography>
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1,
                          flexWrap: 'wrap',
                          mt: 0.5,
                        }}
                      >
                        <StatusChip status={booking.status} />
                        {isAdmin && booking.paymentMethod !== 'COUNTER_RESERVED' && (
                          <>
                            <Typography variant="caption" color="text.secondary">
                              Mode: {PAYMENT_MODE_LABELS[booking.paymentMethod] ?? booking.paymentMethod}
                            </Typography>
                            {booking.paymentMethod === 'CASH' &&
                              (booking.paidByFullName || booking.paidByUsername) && (
                                <Typography variant="caption" color="primary.dark">
                                  Collected by:{' '}
                                  {booking.paidByFullName ?? booking.paidByUsername}
                                  {booking.paidByFullName && booking.paidByUsername
                                    ? ` (@${booking.paidByUsername})`
                                    : ''}
                                </Typography>
                              )}
                          </>
                        )}
                      </Box>
                    </TableCell>
                    <TableCell
                      sx={(theme) => ({
                        minWidth: 240,
                        width: '45%',
                        [theme.breakpoints.down('md')]: {
                          display: 'block',
                          minWidth: 0,
                          width: '100%',
                          p: 0,
                          borderBottom: 'none',
                        },
                      })}
                    >
                      <Typography fontWeight={600}>{booking.payer.fullName}</Typography>
                      <Typography variant="caption" color="text.secondary" display="block">
                        {booking.payer.phone}
                      </Typography>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        display="block"
                        sx={{ wordBreak: 'break-word' }}
                      >
                        {booking.payer.email}
                      </Typography>
                      {booking.notes &&
                        booking.notes.trim().toLowerCase() !==
                          'paying cash at temple counter on arrival' && (
                          <Typography variant="caption" color="warning.dark" display="block">
                            Note: {booking.notes}
                          </Typography>
                        )}
                    </TableCell>
                    <TableCell
                      sx={(theme) => ({
                        whiteSpace: 'normal',
                        [theme.breakpoints.down('md')]: {
                          display: 'block',
                          whiteSpace: 'normal',
                          p: 0,
                          borderBottom: 'none',
                        },
                      })}
                    >
                      <Stack
                        direction={{ xs: 'row', md: 'column' }}
                        alignItems={{ xs: 'center', md: 'flex-start' }}
                        flexWrap="wrap"
                        gap={0.5}
                      >
                        {booking.pricing.lineItems.map((item, idx) => (
                          <Chip
                            key={`${item.key}-${idx}`}
                            size="small"
                            variant="outlined"
                            label={`${item.quantity}× ${item.productName ?? LINE_ITEM_LABELS[item.key] ?? item.key}${
                              item.dayLabel ? ` (${item.dayLabel.split(' - ')[0]})` : ''
                            }`}
                                                      sx={{
                              height: 'auto',
                              '& .MuiChip-label': {
                                whiteSpace: 'normal',
                                height: 'auto',
                                py: 0.25,
                                lineHeight: 1.3,
                              },
                            }}
                          />
                        ))}
                      </Stack>
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={(theme) => ({
                        whiteSpace: 'nowrap',
                        [theme.breakpoints.down('md')]: {
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          textAlign: 'left',
                          p: 0,
                          borderBottom: 'none',
                        },
                      })}
                    >
                      <PriceTag
                        amount={booking.pricing.totalAmount}
                        currency={booking.pricing.currency}
                      />
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: { xs: 'inline', md: 'none' } }}
                      >
                        Total
                      </Typography>
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={(theme) => ({
                        whiteSpace: 'nowrap',
                        minWidth: 310,
                        [theme.breakpoints.down('md')]: {
                          display: 'block',
                          textAlign: 'left',
                          minWidth: 0,
                          p: 0,
                          borderBottom: 'none',
                        },
                      })}
                    >
                      <Stack
                        spacing={1}
                        alignItems="stretch"
                        sx={{ width: { xs: '100%', md: 248 }, ml: { md: 'auto' } }}
                      >
                        {booking.status !== 'PAID' && (
                          <Button
                            size="small"
                            disabled={!canCheckIn}
                            variant="contained"
                            color="warning"
                            startIcon={<PaymentsIcon />}
                            onClick={() => {
                              setSelectedPaymentMode('CASH');
                              setPayTarget(booking);
                            }}
                            sx={{ width: '100%', whiteSpace: 'nowrap', minHeight: 44 }}
                          >
                            Pay
                          </Button>
                        )}
                        {(() => {
                          const bookingConfig =
                            (booking.eventId && events?.find((e) => e.id === booking.eventId)) ||
                            config;
                          const targetDay = getLatestOpenedDay(bookingConfig.festivalDays);
                          const shortDay = targetDay ? formatShortDay(targetDay) : '';
                          const hasAllDays =
                            (booking.selection.allDaysAdults ?? 0) +
                              (booking.selection.allDaysChildren ?? 0) +
                              (booking.selection.allDaysInfants ?? 0) >
                            0;
                          const hasTicketForTargetDay = Boolean(
                            targetDay &&
                              (hasAllDays ||
                                booking.selection.daySelections.some(
                                  (d) =>
                                    d.dayId === targetDay.id &&
                                    d.adults + d.children + d.infants > 0,
                                )),
                          );
                          const isCheckedInForTargetDay = Boolean(
                            targetDay &&
                              (booking.checkedInDays
                                ? booking.checkedInDays.includes(targetDay.id)
                                : booking.checkedIn),
                          );
                          const entitlement = targetDay
                            ? dayEntitlement(booking, bookingConfig, targetDay.id)
                            : { adults: 0, children: 0, infants: 0 };
                          const currentQty = targetDay
                            ? currentDayQuantities(booking, targetDay.id, entitlement)
                            : { adults: 0, children: 0, infants: 0 };
                          const totalCheckedIn =
                            currentQty.adults + currentQty.children + currentQty.infants;
                          const totalEntitled =
                            entitlement.adults + entitlement.children + entitlement.infants;
                          const canToggleCheckIn =
                            canCheckIn && booking.status === 'PAID' && hasTicketForTargetDay;

                          const eventProducts = getEventProducts(bookingConfig);
                          const orderedProducts = eventProducts
                            .map((prod) => ({
                              prod,
                              qty: getOrderedProductQuantity(booking.selection, prod.id),
                            }))
                            .filter((entry) => entry.qty > 0 && entry.prod.isOpenForDistribution);

                          return (
                            <>
                              <Button
                                size="small"
                                disabled={!canToggleCheckIn}
                                variant={totalCheckedIn > 0 ? 'outlined' : 'contained'}
                                color={totalCheckedIn > 0 ? 'success' : 'primary'}
                                startIcon={
                                  totalCheckedIn > 0 ? <CheckCircleIcon /> : <HowToRegIcon />
                                }
                                onClick={() => {
                                  if (!targetDay) return;
                                  setCheckInTarget({ booking, day: targetDay, entitlement });
                                  setCheckInDraft(currentQty);
                                }}
                                sx={{ width: '100%', whiteSpace: 'nowrap', minHeight: 44 }}
                              >
                                {!targetDay
                                  ? 'Check-in closed'
                                  : !hasTicketForTargetDay
                                    ? `No ticket (${shortDay})`
                                    : totalCheckedIn === 0
                                      ? `Check in for ${shortDay}`
                                      : totalCheckedIn < totalEntitled
                                        ? `${totalCheckedIn}/${totalEntitled} checked in · ${shortDay}`
                                        : `Checked In · ${shortDay}`}
                              </Button>

                                                            {orderedProducts.map(({ prod, qty }) => {
                                const deliveredQty =
                                  booking.deliveredProductQuantities?.[prod.id] ??
                                  (booking.distributedProductIds?.includes(prod.id) ? qty : 0);
                                const isFullyDelivered = deliveredQty >= qty;
                                const canDistribute = canCheckIn && booking.status === 'PAID';

                                if (isFullyDelivered) {
                                  return (
                                    <Button
                                      key={prod.id}
                                      size="small"
                                      variant="outlined"
                                      color="success"
                                      startIcon={<CheckCircleIcon />}
                                      tabIndex={-1}
                                      sx={{
                                        width: '100%',
                                        whiteSpace: 'nowrap',
                                        pointerEvents: 'none',
                                        minHeight: 44,
                                      }}
                                    >
                                      {prod.name} Delivered ({deliveredQty}/{qty})
                                    </Button>
                                  );
                                }

                                return (
                                  <Button
                                    key={prod.id}
                                    size="small"
                                    disabled={!canDistribute}
                                    variant="contained"
                                    color="secondary"
                                    startIcon={<Inventory2Icon />}
                                    onClick={() => {
                                      setDeliveryTarget({
                                        booking,
                                        product: prod,
                                        orderedQty: qty,
                                        currentDeliveredQty: deliveredQty,
                                      });
                                      setDeliveryQty(Math.max(1, qty - deliveredQty));
                                    }}
                                    sx={{ width: '100%', whiteSpace: 'nowrap', minHeight: 44 }}
                                  >
                                    {deliveredQty > 0
                                      ? `Deliver ${prod.name} (${deliveredQty}/${qty})`
                                      : `Deliver ${prod.name} (${qty}×)`}
                                  </Button>
                                );
                              })}
                            </>
                          );
                        })()}
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
          {onPageChange && (
            <TablePagination
              component="div"
              count={totalCount ?? bookings.length}
              page={page}
              onPageChange={(_, nextPage) => onPageChange(nextPage)}
              rowsPerPage={rowsPerPage}
              onRowsPerPageChange={(e) =>
                onRowsPerPageChange?.(parseInt(e.target.value, 10))
              }
              rowsPerPageOptions={[10, 25, 50]}
              sx={{
                borderTop: '1px solid',
                borderColor: 'divider',
                '& .MuiTablePagination-toolbar': {
                  flexWrap: 'wrap',
                  justifyContent: { xs: 'center', sm: 'flex-end' },
                },
              }}
            />
          )}
        </Card>
      )}

            {scannerOpen && (
        <Suspense fallback={null}>
          <QrScannerDialog
                  open={scannerOpen}
                  onClose={() => setScannerOpen(false)}
                  onScan={(code) => {
                    onSearchChange(code);
                    onRecentScan?.(code);
                    try {
                      navigator.vibrate?.(30);
                    } catch {
                      /* vibration unsupported */
                    }
                    setScannerOpen(false);
                  }}
                />
        </Suspense>
      )}

      <Dialog
        open={Boolean(payTarget)}
        onClose={() => {
          if (!paying) setPayTarget(null);
        }}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Collect Payment</DialogTitle>
        <DialogContent dividers>
          {payTarget && (
            <Stack spacing={2}>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1,
                }}
              >
                <Box>
                  <Typography variant="subtitle2" fontWeight={700}>
                    {payTarget.confirmationCode}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {payTarget.payer.fullName}
                  </Typography>
                </Box>
                <PriceTag
                  amount={payTarget.pricing.totalAmount}
                  currency={payTarget.pricing.currency}
                />
              </Box>

              <FormControl component="fieldset">
                <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                  Select Payment Mode
                </Typography>
                <RadioGroup
                  value={selectedPaymentMode}
                  onChange={(e) => setSelectedPaymentMode(e.target.value as GatePaymentMode)}
                >
                  <FormControlLabel
                    value="CASH"
                    control={<Radio />}
                    label={
                      <Box>
                        <Typography variant="body2" fontWeight={600}>
                          Cash
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Recorded under your account ({user?.fullName ?? user?.username ?? 'Staff'})
                        </Typography>
                      </Box>
                    }
                  />
                  <FormControlLabel
                    value="CARD_SIMULATED"
                    control={<Radio />}
                    label={
                      <Box>
                        <Typography variant="body2" fontWeight={600}>
                          Card (Simulated)
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Proceed with standard card payment
                        </Typography>
                      </Box>
                    }
                  />
                  <FormControlLabel
                    value="UPI_SIMULATED"
                    control={<Radio />}
                    label={
                      <Box>
                        <Typography variant="body2" fontWeight={600}>
                          UPI (Simulated)
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Proceed with standard UPI payment
                        </Typography>
                      </Box>
                    }
                  />
                </RadioGroup>
              </FormControl>

              {selectedPaymentMode !== 'CASH' && (
                <Alert severity="info">
                  Simulated checkout mode: proceeding will mark this booking paid using{' '}
                  {PAYMENT_MODE_LABELS[selectedPaymentMode]}.
                </Alert>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPayTarget(null)} disabled={paying}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color="primary"
            disabled={paying}
            onClick={() => void handleConfirmPay()}
          >
            {paying
              ? 'Processing...'
              : selectedPaymentMode === 'CASH'
                ? 'Confirm Cash Payment'
                : 'Proceed to Pay'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(checkInTarget)}
        onClose={() => {
          if (!savingCheckIn) setCheckInTarget(null);
        }}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>
          Check In — {checkInTarget ? formatShortDay(checkInTarget.day) : ''}
        </DialogTitle>
        <DialogContent dividers>
          {checkInTarget && (
            <Stack spacing={2}>
              <Box>
                <Typography variant="subtitle2" fontWeight={700}>
                  {checkInTarget.booking.confirmationCode} — {checkInTarget.booking.payer.fullName}
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block">
                  Booked for this night: {checkInTarget.entitlement.adults} adults,{' '}
                  {checkInTarget.entitlement.children} children,{' '}
                  {checkInTarget.entitlement.infants} infants (free). Counts are capped at
                  these totals.
                </Typography>
              </Box>
              {(
                [
                  ['adults', 'Adults'],
                  ['children', 'Children'],
                  ['infants', 'Under 5 (Free)'],
                ] as const
              ).map(([category, label]) => (
                <Box
                  key={category}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    p: 1.5,
                    borderRadius: 1,
                    border: '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Box>
                    <Typography variant="subtitle2" fontWeight={700}>
                      {label}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Checked in: {checkInDraft[category]} / {checkInTarget.entitlement[category]}
                    </Typography>
                  </Box>
                  <Stack direction="row" alignItems="center" spacing={1}>
                    <IconButton
                      size="small"
                      aria-label={`Decrease ${label}`}
                      disabled={savingCheckIn || checkInDraft[category] <= 0}
                      onClick={() =>
                        setCheckInDraft((d) => ({
                          ...d,
                          [category]: Math.max(0, d[category] - 1),
                        }))
                      }
                      sx={{ border: '1px solid', borderColor: 'divider', minWidth: 44, minHeight: 44 }}
                    >
                      <RemoveIcon fontSize="small" />
                    </IconButton>
                    <TextField
                      size="small"
                      value={String(checkInDraft[category])}
                      aria-label={`${label} count`}
                      disabled={savingCheckIn}
                      inputProps={{ inputMode: 'numeric' }}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/[^0-9]/g, '');
                        const n =
                          digits === ''
                            ? 0
                            : Math.min(
                                checkInTarget.entitlement[category],
                                Number.parseInt(digits, 10),
                              );
                        setCheckInDraft((d) => ({ ...d, [category]: n }));
                      }}
                      sx={{
                        width: 64,
                        '& .MuiInputBase-input': { textAlign: 'center', fontWeight: 700 },
                      }}
                    />
                    <IconButton
                      size="small"
                      aria-label={`Increase ${label}`}
                      disabled={
                        savingCheckIn ||
                        checkInDraft[category] >= checkInTarget.entitlement[category]
                      }
                      onClick={() =>
                        setCheckInDraft((d) => ({
                          ...d,
                          [category]: Math.min(
                            checkInTarget.entitlement[category],
                            d[category] + 1,
                          ),
                        }))
                      }
                      sx={{ border: '1px solid', borderColor: 'divider', minWidth: 44, minHeight: 44 }}
                    >
                      <AddIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                </Box>
              ))}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCheckInTarget(null)} disabled={savingCheckIn}>
            Cancel
          </Button>
          {checkInTarget &&
            currentDayQuantities(
              checkInTarget.booking,
              checkInTarget.day.id,
              checkInTarget.entitlement,
            ).adults +
              currentDayQuantities(
                checkInTarget.booking,
                checkInTarget.day.id,
                checkInTarget.entitlement,
              ).children +
              currentDayQuantities(
                checkInTarget.booking,
                checkInTarget.day.id,
                checkInTarget.entitlement,
              ).infants >
              0 && (
              <Button
                color="error"
                disabled={savingCheckIn}
                onClick={() => void handleConfirmCheckIn({ adults: 0, children: 0, infants: 0 })}
              >
                Undo all for this night
              </Button>
            )}
          <Button
            variant="contained"
            disabled={savingCheckIn}
            onClick={() => void handleConfirmCheckIn(checkInDraft)}
          >
            {savingCheckIn ? 'Saving…' : 'Save check-in'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(deliveryTarget)}
        onClose={() => {
          if (!delivering) setDeliveryTarget(null);
        }}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Product Delivery</DialogTitle>
        <DialogContent dividers>
          {deliveryTarget && (() => {
            const remainingQty = Math.max(
              0,
              deliveryTarget.orderedQty - deliveryTarget.currentDeliveredQty,
            );
            const safeQty = Math.max(1, Math.min(remainingQty, deliveryQty));

            return (
              <Stack spacing={2}>
                <Box>
                  <Typography variant="subtitle2" fontWeight={700}>
                    {deliveryTarget.booking.confirmationCode} — {deliveryTarget.booking.payer.fullName}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Product: <strong>{deliveryTarget.product.name}</strong>
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block">
                    Ordered: {deliveryTarget.orderedQty} • Already delivered:{' '}
                    {deliveryTarget.currentDeliveredQty} • Remaining: {remainingQty}
                  </Typography>
                </Box>

                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    p: 1.5,
                    borderRadius: 1,
                    border: '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Box>
                    <Typography variant="subtitle2" fontWeight={700}>
                      Deliver Now
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      New total: {deliveryTarget.currentDeliveredQty + safeQty} /{' '}
                      {deliveryTarget.orderedQty}
                    </Typography>
                  </Box>

                  <Stack direction="row" alignItems="center" spacing={1}>
                    <IconButton
                      size="small"
                      aria-label="Decrease delivery quantity"
                      disabled={safeQty <= 1 || delivering}
                      onClick={() => setDeliveryQty(Math.max(1, safeQty - 1))}
                      sx={{ border: '1px solid', borderColor: 'divider' }}
                    >
                      <RemoveIcon fontSize="small" />
                    </IconButton>
                    <Typography
                      variant="h6"
                      fontWeight={800}
                      sx={{ minWidth: 32, textAlign: 'center' }}
                    >
                      {safeQty}
                    </Typography>
                    <IconButton
                      size="small"
                      aria-label="Increase delivery quantity"
                      disabled={safeQty >= remainingQty || delivering}
                      onClick={() => setDeliveryQty(Math.min(remainingQty, safeQty + 1))}
                      sx={{ border: '1px solid', borderColor: 'divider' }}
                    >
                      <AddIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                </Box>
              </Stack>
            );
          })()}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeliveryTarget(null)} disabled={delivering}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color="primary"
            disabled={
              delivering ||
              !deliveryTarget ||
              deliveryTarget.orderedQty - deliveryTarget.currentDeliveredQty <= 0
            }
            onClick={() => void handleConfirmDelivery()}
          >
            {delivering ? 'Saving...' : 'Confirm Delivery'}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
