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
import SearchIcon from '@mui/icons-material/Search';
import type {
  BookingRecord,
  FestivalPricingConfig,
  VolunteerDashboardStats,
} from '@garba/shared';
import { useTranslation } from 'react-i18next';
import { PriceTag, formatCurrency } from '../atoms/PriceTag';
import { StatusChip } from '../atoms/StatusChip';

/**
 * Props for {@link VolunteerDoorBoard}.
 */
export interface VolunteerDoorBoardProps {
  bookings: BookingRecord[];
  stats: VolunteerDashboardStats | null;
  config: FestivalPricingConfig;
  search: string;
  statusFilter: string;
  checkedInFilter: string;
  dayFilter: string;
  onSearchChange: (val: string) => void;
  onStatusFilterChange: (val: string) => void;
  onCheckedInFilterChange: (val: string) => void;
  onDayFilterChange: (val: string) => void;
  onToggleCheckIn: (bookingId: string, nextCheckedIn: boolean) => void;
}

/**
 * Organism providing the temple door volunteer dashboard: live attendance/revenue metrics,
 * multi-criteria search & filter bar, and one-click door check-in controls.
 */
export function VolunteerDoorBoard({
  bookings,
  stats,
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
}: VolunteerDoorBoardProps) {
  const { t } = useTranslation();

  return (
    <Stack spacing={3}>
      {/* Summary KPI Cards */}
      {stats && (
        <Grid container spacing={2}>
          {[
            { label: t('volunteer.statBookings'), value: String(stats.totalBookings) },
            { label: t('volunteer.statPaid'), value: String(stats.paidBookings) },
            { label: t('volunteer.statCheckedIn'), value: String(stats.checkedInBookings) },
            {
              label: t('volunteer.statRevenue'),
              value: formatCurrency(stats.totalRevenue, config.currency),
            },
            { label: t('volunteer.statDandiya'), value: String(stats.totalDandiyaPairs) },
          ].map((stat) => (
            <Grid key={stat.label} size={{ xs: 6, sm: 4, md: 2.4 }}>
              <Card>
                <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                  <Typography variant="caption" color="text.secondary">
                    {stat.label}
                  </Typography>
                  <Typography variant="h5" fontWeight={800} color="primary.main">
                    {stat.value}
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      {/* Search & Filters */}
      <Card>
        <CardContent sx={{ p: 2 }}>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 5 }}>
              <TextField
                fullWidth
                size="small"
                placeholder={t('volunteer.searchPlaceholder')}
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
                <InputLabel>{t('volunteer.filterStatus')}</InputLabel>
                <Select
                  label={t('volunteer.filterStatus')}
                  value={statusFilter}
                  onChange={(e) => onStatusFilterChange(e.target.value)}
                >
                  <MenuItem value="ALL">{t('volunteer.allOption')}</MenuItem>
                  <MenuItem value="PAID">{t('confirmation.statusPaid')}</MenuItem>
                  <MenuItem value="PENDING_COUNTER">{t('confirmation.statusPending')}</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, sm: 4, md: 2.3 }}>
              <FormControl fullWidth size="small">
                <InputLabel>{t('volunteer.filterCheckIn')}</InputLabel>
                <Select
                  label={t('volunteer.filterCheckIn')}
                  value={checkedInFilter}
                  onChange={(e) => onCheckedInFilterChange(e.target.value)}
                >
                  <MenuItem value="ALL">{t('volunteer.allOption')}</MenuItem>
                  <MenuItem value="true">{t('volunteer.checkedInOnly')}</MenuItem>
                  <MenuItem value="false">{t('volunteer.notCheckedInOnly')}</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, sm: 4, md: 2.4 }}>
              <FormControl fullWidth size="small">
                <InputLabel>{t('volunteer.filterDay')}</InputLabel>
                <Select
                  label={t('volunteer.filterDay')}
                  value={dayFilter}
                  onChange={(e) => onDayFilterChange(e.target.value)}
                >
                  <MenuItem value="ALL">{t('volunteer.allOption')}</MenuItem>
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

      {/* Bookings Table */}
      <Card>
        <TableContainer>
          <Table size="small" aria-label="Volunteer Door Check-In Table">
            <TableHead>
              <TableRow sx={{ bgcolor: 'rgba(184, 59, 29, 0.06)' }}>
                <TableCell>{t('confirmation.codeLabel')}</TableCell>
                <TableCell>{t('volunteer.payerColumn')}</TableCell>
                <TableCell>{t('volunteer.passesColumn')}</TableCell>
                <TableCell align="right">{t('volunteer.totalColumn')}</TableCell>
                <TableCell align="right">{t('volunteer.actionColumn')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {bookings.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                    <Typography color="text.secondary">{t('volunteer.noResults')}</Typography>
                  </TableCell>
                </TableRow>
              ) : (
                bookings.map((booking) => (
                  <TableRow key={booking.id} hover>
                    <TableCell>
                      <Typography fontWeight={800} color="primary.main">
                        {booking.confirmationCode}
                      </Typography>
                      <Box sx={{ mt: 0.5 }}>
                        <StatusChip status={booking.status} checkedIn={booking.checkedIn} />
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Typography fontWeight={600}>{booking.payer.fullName}</Typography>
                      <Typography variant="caption" color="text.secondary" display="block">
                        {booking.payer.phone} • {booking.payer.email}
                      </Typography>
                      {booking.notes && (
                        <Typography variant="caption" color="warning.dark" display="block">
                          Note: {booking.notes}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" flexWrap="wrap" gap={0.5}>
                        {booking.pricing.lineItems.map((item, idx) => (
                          <Chip
                            key={`${item.key}-${idx}`}
                            size="small"
                            variant="outlined"
                            label={`${item.quantity}× ${t(`lineItems.${item.key}`, {
                              minAge: config.childMinAge,
                              adults: config.familyPassAdults,
                              children: config.familyPassChildren,
                            })}${item.dayLabel ? ` (${item.dayLabel.split(' - ')[0]})` : ''}`}
                          />
                        ))}
                      </Stack>
                    </TableCell>
                    <TableCell align="right">
                      <PriceTag
                        amount={booking.pricing.totalAmount}
                        currency={booking.pricing.currency}
                      />
                    </TableCell>
                    <TableCell align="right">
                      <Button
                        size="small"
                        variant={booking.checkedIn ? 'outlined' : 'contained'}
                        color={booking.checkedIn ? 'success' : 'primary'}
                        startIcon={booking.checkedIn ? <CheckCircleIcon /> : <HowToRegIcon />}
                        onClick={() => onToggleCheckIn(booking.id, !booking.checkedIn)}
                      >
                        {booking.checkedIn
                          ? t('volunteer.undoCheckInBtn')
                          : t('volunteer.checkInBtn')}
                      </Button>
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
