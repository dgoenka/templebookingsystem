import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  FormControl,
  Grid2 as Grid,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import PaymentsIcon from '@mui/icons-material/Payments';
import SearchIcon from '@mui/icons-material/Search';
import type {
  BookingRecord,
  FestivalDay,
  FestivalPricingConfig,
  VolunteerDashboardStats,
} from '@garba/shared';
import { useAuth } from '../../context/AuthContext';
import { PriceTag } from '../atoms/PriceTag';
import { StatusChip } from '../atoms/StatusChip';

export interface VolunteerDoorBoardProps {
  bookings: BookingRecord[];
  stats?: VolunteerDashboardStats | null;
  config: FestivalPricingConfig;
  search: string;
  statusFilter: string;
  checkedInFilter: string;
  dayFilter: string;
  onSearchChange: (val: string) => void;
  onStatusFilterChange: (val: string) => void;
  onCheckedInFilterChange: (val: string) => void;
  onDayFilterChange: (val: string) => void;
  onToggleCheckIn: (bookingId: string, nextCheckedIn: boolean, dayId?: string) => void;
  onMarkPaid?: (bookingId: string) => void;
}

function formatShortDay(day: FestivalDay): string {
  const base = day.label.split(' - ')[0]?.split('(')[0]?.trim() || day.id;
  const parsed = new Date(`${day.date}T00:00:00`);
  const shortDate = Number.isNaN(parsed.getTime())
    ? day.date
    : parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${base} (${shortDate})`;
}

const LINE_ITEM_LABELS: Record<string, string> = {
  all_days_adult: 'All-Days (Adult)',
  all_days_child: 'All-Days (Child)',
  all_days_infant: 'All-Days (Under 5 Free)',
  family_pass: 'Family Pass',
  day_pass_adult: 'Day Pass (Adult)',
  day_pass_child: 'Day Pass (Child)',
  day_pass_infant: 'Day Entry (Under 5 Free)',
  dandiya_sticks: 'Dandiya Pairs',
};

/**
 * Organism rendering the volunteer door list, KPI cards, filters, and PBAC-gated check-in controls.
 */
export function VolunteerDoorBoard({
  bookings,
  config,
  search,
  statusFilter,
  checkedInFilter,
  dayFilter,
  onSearchChange,
  onStatusFilterChange,
  onCheckedInFilterChange,
  onDayFilterChange,
  onToggleCheckIn,
  onMarkPaid,
}: VolunteerDoorBoardProps) {
  const { can } = useAuth();
  const canCheckIn = can('bookings:checkin');

  const todayLocal = new Date();
  const todayYmd = `${todayLocal.getFullYear()}-${String(todayLocal.getMonth() + 1).padStart(2, '0')}-${String(todayLocal.getDate()).padStart(2, '0')}`;
  const activeDays = config.festivalDays.filter((d) => d.isActive);
  const targetDay: FestivalDay | undefined =
    dayFilter !== 'ALL'
      ? config.festivalDays.find((d) => d.id === dayFilter)
      : activeDays.find((d) => d.date === todayYmd) ??
        activeDays.find((d) => d.date >= todayYmd) ??
        activeDays[0];
  const shortDay = targetDay ? formatShortDay(targetDay) : '';

  return (
    <Stack spacing={3} sx={{ width: '100%', minWidth: 0 }}>
      <Card>
        <CardContent sx={{ p: 2 }}>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 5 }}>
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
            </Grid>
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
          </Grid>
        </CardContent>
      </Card>

      <Card sx={{ width: '100%' }}>
        <TableContainer sx={{ width: '100%', overflowX: { xs: 'visible', md: 'auto' } }}>
          <Table
            size="small"
            aria-label="Volunteer Door Check-In Table"
            sx={{ display: { xs: 'block', md: 'table' }, width: '100%' }}
          >
            <TableHead sx={{ display: { xs: 'none', md: 'table-header-group' } }}>
              <TableRow sx={{ bgcolor: 'rgba(107, 29, 47, 0.06)' }}>
                <TableCell>Confirmation Code</TableCell>
                <TableCell>Payer</TableCell>
                <TableCell>Passes & Items</TableCell>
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
                        whiteSpace: 'nowrap',
                        [theme.breakpoints.down('md')]: {
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: 1,
                          p: 0,
                          borderBottom: 'none',
                        },
                      })}
                    >
                      <Typography fontWeight={800} color="primary.main">
                        {booking.confirmationCode}
                      </Typography>
                      <Box sx={{ mt: { xs: 0, md: 0.5 } }}>
                        <StatusChip status={booking.status} />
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
                        whiteSpace: 'nowrap',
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
                            label={`${item.quantity}× ${LINE_ITEM_LABELS[item.key] ?? item.key}${
                              item.dayLabel ? ` (${item.dayLabel.split(' - ')[0]})` : ''
                            }`}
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
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: { xs: 'inline', md: 'none' } }}
                      >
                        Total
                      </Typography>
                      <PriceTag
                        amount={booking.pricing.totalAmount}
                        currency={booking.pricing.currency}
                      />
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={(theme) => ({
                        whiteSpace: 'nowrap',
                        [theme.breakpoints.down('md')]: {
                          display: 'block',
                          textAlign: 'left',
                          p: 0,
                          borderBottom: 'none',
                        },
                      })}
                    >
                      <Stack spacing={1} alignItems={{ xs: 'stretch', md: 'flex-end' }}>
                        {booking.status !== 'PAID' && (
                          <Button
                            size="small"
                            disabled={!canCheckIn}
                            variant="contained"
                            color="warning"
                            startIcon={<PaymentsIcon />}
                            onClick={() => onMarkPaid?.(booking.id)}
                            sx={{ width: { xs: '100%', md: 'auto' }, whiteSpace: 'nowrap' }}
                          >
                            Paid
                          </Button>
                        )}
                        {(() => {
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
                          const canToggleCheckIn =
                            canCheckIn && booking.status === 'PAID' && hasTicketForTargetDay;

                          return (
                            <Button
                              size="small"
                              disabled={!canToggleCheckIn}
                              variant={isCheckedInForTargetDay ? 'outlined' : 'contained'}
                              color={isCheckedInForTargetDay ? 'success' : 'primary'}
                              startIcon={
                                isCheckedInForTargetDay ? <CheckCircleIcon /> : <HowToRegIcon />
                              }
                              onClick={() =>
                                onToggleCheckIn(
                                  booking.id,
                                  !isCheckedInForTargetDay,
                                  targetDay?.id,
                                )
                              }
                              sx={{ width: { xs: '100%', md: 'auto' }, whiteSpace: 'nowrap' }}
                            >
                              {!targetDay || !hasTicketForTargetDay
                                ? shortDay
                                  ? `No ticket (${shortDay})`
                                  : 'No ticket for day'
                                : isCheckedInForTargetDay
                                  ? `Checked In · ${shortDay} (Undo)`
                                  : `Check in for ${shortDay}`}
                            </Button>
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
      </Card>
    </Stack>
  );
}
