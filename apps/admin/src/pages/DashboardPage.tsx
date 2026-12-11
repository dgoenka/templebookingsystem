import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  CircularProgress,
  Grid2 as Grid,
  LinearProgress,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import GroupIcon from '@mui/icons-material/Group';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import RefreshIcon from '@mui/icons-material/Refresh';
import TuneIcon from '@mui/icons-material/Tune';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';
import TrendingFlatIcon from '@mui/icons-material/TrendingFlat';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import type { DashboardOverview } from '@garba/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { formatCurrency } from '../components/atoms/PriceTag';
import { useAuth } from '../context/AuthContext';
import { staffApi } from '../services/staffApi';

/** Formats money, tolerating non-ISO bucket labels (legacy bookings). */
function formatMoney(amount: number, currency: string): string {
  return /^[A-Z]{3}$/.test(currency)
    ? formatCurrency(amount, currency)
    : `${amount.toLocaleString()} ${currency}`;
}

/** Small labeled metric block used inside event cards. */
function Metric({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary" display="block" noWrap>
        {label}
      </Typography>
      <Typography variant="h6" fontWeight={800} lineHeight={1.2} noWrap title={value}>
        {value}
      </Typography>
      {sub && (
        <Typography variant="caption" color="text.secondary" display="block" noWrap>
          {sub}
        </Typography>
      )}
    </Box>
  );
}

/**
 * Post-login homepage: multi-event operations overview.
 * Totals across all events come first, then a per-event breakdown
 * (bookings, revenue, check-in rate, estimated attendees, and
 * per-product ordered-vs-delivered quantities for every product
 * configured on each event), plus a 14-day booking trend.
 */
export function DashboardPage() {
  const { can } = useAuth();
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      setError(null);
      const data = await staffApi.getDashboardOverview();
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard stats');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  const totals = overview?.totals;
  const currencyEntries = totals ? Object.entries(totals.revenueByCurrency) : [];
  const dailyMax = Math.max(1, ...(overview?.dailyBookings.map((d) => d.count) ?? [1]));
  const bookingsDelta = (() => {
    const daily = overview?.dailyBookings ?? [];
    if (daily.length < 2) return null;
    const today = daily[daily.length - 1].count;
    const yesterday = daily[daily.length - 2].count;
    return today - yesterday;
  })();

  return (
    <Stack spacing={3} sx={{ width: '100%' }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
        <Box>
          <Typography variant="h4" component="h1">
            Operations Overview
          </Typography>
          <Typography variant="body1" color="text.secondary">
            Live booking, revenue, and gate check-in summary across all events
            {overview
              ? ` · updated ${new Date(overview.generatedAt).toLocaleTimeString()}`
              : ''}
          </Typography>
          {bookingsDelta !== null && (
            <Chip
              size="small"
              color={bookingsDelta > 0 ? 'success' : bookingsDelta < 0 ? 'warning' : 'default'}
              icon={
                bookingsDelta > 0 ? (
                  <TrendingUpIcon fontSize="small" />
                ) : bookingsDelta < 0 ? (
                  <TrendingDownIcon fontSize="small" />
                ) : (
                  <TrendingFlatIcon fontSize="small" />
                )
              }
              label={`${bookingsDelta > 0 ? '+' : ''}${bookingsDelta} bookings today vs yesterday`}
              sx={{ mt: 1 }}
            />
          )}
        </Box>
        <Button
          variant="outlined"
          size="small"
          startIcon={<RefreshIcon />}
          disabled={refreshing}
          onClick={() => void load(true)}
        >
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </Button>
      </Box>

      {error && <Alert severity="error">{error}</Alert>}

      {totals && (
        <Grid container spacing={2}>
          {[
            { label: 'Total Bookings', value: String(totals.totalBookings) },
            { label: 'Paid Bookings', value: String(totals.paidBookings) },
            { label: 'Pending at Counter', value: String(totals.pendingBookings) },
            {
              label: 'Checked In',
              value: String(totals.checkedInBookings),
              sub:
                totals.paidBookings > 0
                  ? `${Math.round((totals.checkedInBookings / totals.paidBookings) * 1000) / 10}% of paid`
                  : undefined,
            },
            { label: 'Est. Attendees', value: String(totals.totalAttendees) },
            { label: 'Products Ordered', value: String(totals.totalProductsOrdered) },
            { label: 'Pending Delivery', value: String(totals.totalProductsPending) },
          ].map((stat) => (
            <Grid key={stat.label} size={{ xs: 6, sm: 4, md: 3, lg: 12 / 7 }}>
              <Card sx={{ height: '100%' }}>
                <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                  <Typography variant="caption" color="text.secondary" display="block" noWrap>
                    {stat.label}
                  </Typography>
                  <Typography variant="h5" fontWeight={800} color="primary.main" noWrap>
                    {stat.value}
                  </Typography>
                  {stat.sub && (
                    <Typography variant="caption" color="text.secondary">
                      {stat.sub}
                    </Typography>
                  )}
                </CardContent>
              </Card>
            </Grid>
          ))}
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                <Typography variant="caption" color="text.secondary" display="block" noWrap>
                  Revenue Collected (by currency)
                </Typography>
                {currencyEntries.length === 0 ? (
                  <Typography variant="h6" fontWeight={800} color="primary.main">
                    —
                  </Typography>
                ) : (
                  <Stack spacing={0.25} sx={{ mt: 0.5 }}>
                    {currencyEntries.map(([currency, amount]) => (
                      <Typography key={currency} variant="h6" fontWeight={800} color="primary.main" noWrap>
                        {formatMoney(amount, currency)}
                      </Typography>
                    ))}
                  </Stack>
                )}
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}

      {overview && (
        <Card>
          <CardContent sx={{ p: 2.5 }}>
            <Typography variant="h6" fontWeight={700} gutterBottom>
              Bookings — last 14 days
            </Typography>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'flex-end',
                gap: 0.75,
                height: 120,
                pt: 1,
              }}
              role="img"
              aria-label="Daily booking counts for the last 14 days"
            >
              {overview.dailyBookings.map((day) => (
                <Box
                  key={day.date}
                  title={`${day.date}: ${day.count} booking(s)`}
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    height: `${Math.max(3, (day.count / dailyMax) * 100)}%`,
                    bgcolor: 'primary.main',
                    borderRadius: '4px 4px 0 0',
                    opacity: day.count === 0 ? 0.25 : 1,
                  }}
                />
              ))}
            </Box>
            <Box sx={{ display: 'flex', gap: 0.75, mt: 0.75 }}>
              {overview.dailyBookings.map((day) => (
                <Box key={day.date} sx={{ flex: 1, minWidth: 0, textAlign: 'center' }}>
                  <Typography variant="caption" color="text.secondary" noWrap>
                    {day.date.slice(5)}
                  </Typography>
                </Box>
              ))}
            </Box>
          </CardContent>
        </Card>
      )}

      {overview && (
        <Stack spacing={2}>
          <Typography variant="h5" fontWeight={700}>
            Events ({overview.events.length})
          </Typography>
          {overview.events.map((ev) => (
            <Card key={ev.eventId ?? 'legacy'}>
              <CardContent sx={{ p: 2.5 }}>
                <Stack spacing={2}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography variant="h6" fontWeight={800}>
                      {ev.festivalName}
                    </Typography>
                    <Chip
                      size="small"
                      color={ev.isPublished ? 'success' : 'default'}
                      label={ev.isPublished ? 'Published' : 'Draft'}
                    />
                    <Chip size="small" variant="outlined" label={ev.currency} />
                  </Stack>

                  <Grid container spacing={2}>
                    <Grid size={{ xs: 6, sm: 4, md: 2 }}>
                      <Metric label="Bookings" value={String(ev.totalBookings)} sub={`${ev.paidBookings} paid`} />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 4, md: 2 }}>
                      <Metric label="Revenue" value={formatMoney(ev.totalRevenue, ev.currency)} />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 4, md: 2 }}>
                      <Metric
                        label="Checked In"
                        value={`${ev.checkedInBookings}`}
                        sub={`${ev.checkInRate}% of paid`}
                      />
                      <LinearProgress
                        variant="determinate"
                        value={Math.min(100, Math.max(0, ev.checkInRate))}
                        aria-label={`Check-in rate ${ev.checkInRate}%`}
                        sx={{ mt: 1, height: 8, borderRadius: 4 }}
                      />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 4, md: 2 }}>
                      <Metric label="Est. Attendees" value={String(ev.totalAttendees)} />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 4, md: 2 }}>
                      <Metric label="All-Days Passes" value={String(ev.allDaysPasses)} />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 4, md: 2 }}>
                      <Metric label="Pending at Counter" value={String(ev.pendingBookings)} />
                    </Grid>
                  </Grid>

                  {ev.products.length > 0 ? (
                    <TableContainer>
                      <Table size="small">
                        <TableHead>
                          <TableRow>
                            <TableCell>Product</TableCell>
                            <TableCell align="right">Price</TableCell>
                            <TableCell align="right">Ordered</TableCell>
                            <TableCell align="right">Delivered</TableCell>
                            <TableCell align="right">Pending</TableCell>
                            <TableCell sx={{ width: 160 }}>Fulfilled</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {ev.products.map((p) => (
                            <TableRow key={p.productId}>
                              <TableCell>{p.name}</TableCell>
                              <TableCell align="right">{formatMoney(p.price, ev.currency)}</TableCell>
                              <TableCell align="right">{p.orderedQty}</TableCell>
                              <TableCell align="right">{p.deliveredQty}</TableCell>
                              <TableCell align="right">{p.pendingDeliveryQty}</TableCell>
                              <TableCell>
                                <LinearProgress
                                  variant="determinate"
                                  value={
                                    p.orderedQty > 0
                                      ? Math.min(100, (p.deliveredQty / p.orderedQty) * 100)
                                      : 0
                                  }
                                  sx={{ height: 8, borderRadius: 4 }}
                                />
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      No product sales yet for this event.
                    </Typography>
                  )}
                </Stack>
              </CardContent>
            </Card>
          ))}
        </Stack>
      )}

      <Grid container spacing={2}>
        {can('bookings:read') && (
          <Grid size={{ xs: 12, sm: 6 }}>
            <Card sx={{ height: '100%' }}>
              <CardActionArea component={RouterLink} to="/door-list" sx={{ height: '100%' }}>
                <CardContent sx={{ p: 2.5 }}>
                  <Stack direction="row" spacing={1.5} alignItems="center" mb={1}>
                    <HowToRegIcon color="primary" />
                    <Typography variant="h6" fontWeight={700}>
                      Gate Check-In & Distribution
                    </Typography>
                  </Stack>
                  <Typography variant="body2" color="text.secondary" mb={2}>
                    Search paid passes, verify guest details, and check attendees in at the gate.
                  </Typography>
                  <Button variant="contained" size="small">
                    Open Door List
                  </Button>
                </CardContent>
              </CardActionArea>
            </Card>
          </Grid>
        )}

        {can('staff:manage') && (
          <Grid size={{ xs: 12, sm: 6 }}>
            <Card sx={{ height: '100%' }}>
              <CardActionArea component={RouterLink} to="/volunteers" sx={{ height: '100%' }}>
                <CardContent sx={{ p: 2.5 }}>
                  <Stack direction="row" spacing={1.5} alignItems="center" mb={1}>
                    <GroupIcon color="primary" />
                    <Typography variant="h6" fontWeight={700}>
                      Volunteers & Team
                    </Typography>
                  </Stack>
                  <Typography variant="body2" color="text.secondary" mb={2}>
                    Add or remove Volunteers and Senior Volunteers for gate operations.
                  </Typography>
                  <Button variant="outlined" size="small">
                    Manage Volunteers
                  </Button>
                </CardContent>
              </CardActionArea>
            </Card>
          </Grid>
        )}

        {can('config:update') && (
          <Grid size={{ xs: 12, sm: 6 }}>
            <Card sx={{ height: '100%' }}>
              <CardActionArea component={RouterLink} to="/config" sx={{ height: '100%' }}>
                <CardContent sx={{ p: 2.5 }}>
                  <Stack direction="row" spacing={1.5} alignItems="center" mb={1}>
                    <TuneIcon color="primary" />
                    <Typography variant="h6" fontWeight={700}>
                      Organizer Config
                    </Typography>
                  </Stack>
                  <Typography variant="body2" color="text.secondary" mb={2}>
                    Manage festival nights, pass pricing, products/add-ons, and capacity settings for every event.
                  </Typography>
                  <Button variant="outlined" size="small">
                    Open Config
                  </Button>
                </CardContent>
              </CardActionArea>
            </Card>
          </Grid>
        )}
      </Grid>
    </Stack>
  );
}
