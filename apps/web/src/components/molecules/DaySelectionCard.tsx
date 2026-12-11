import { Box, Card, CardContent, Chip, Collapse, Stack, Typography } from '@mui/material';
import EventAvailableIcon from '@mui/icons-material/EventAvailable';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import FamilyRestroomIcon from '@mui/icons-material/FamilyRestroom';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DayAttendeeSelection, FestivalDay, FestivalPricingConfig } from '@garba/shared';
import { formatCurrency } from '../atoms/PriceTag';
import { QuantityStepper } from './QuantityStepper';

/**
 * Props for {@link DaySelectionCard}.
 */
export interface DaySelectionCardProps {
  day: FestivalDay;
  selection: DayAttendeeSelection;
  config: FestivalPricingConfig;
  onChange: (next: DayAttendeeSelection) => void;
}

/**
 * Molecule representing a single festival night card with expandable attendee counters
 * and a live indicator when a Family Pass is automatically triggered for that night.
 */
/**
 * Formats a `YYYY-MM-DD` festival date for display, e.g. "Wed, Oct 15".
 * Parsed as a local calendar date so the weekday never shifts by timezone.
 */
export function formatFestivalDate(date: string, locale: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return date;
  const parsed = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}

export function DaySelectionCard({ day, selection, config, onChange }: DaySelectionCardProps) {
  const { t, i18n } = useTranslation();
  const totalGuests = selection.adults + selection.children + selection.infants;
  const [expanded, setExpanded] = useState(totalGuests > 0);

  const dayAdultPrice = day.adultPrice ?? config.dayPassAdultPrice;
  const dayChildPrice = day.childPrice ?? config.dayPassChildPrice;
  const dayFamilyPassPrice = day.familyPassPrice ?? config.familyPassPrice;
  const regularBundleCost =
    config.familyPassAdults * dayAdultPrice + config.familyPassChildren * dayChildPrice;
  const familyBundles =
    config.familyPassAdults > 0 &&
    config.familyPassChildren > 0 &&
    dayFamilyPassPrice < regularBundleCost
      ? Math.min(
          Math.floor(selection.adults / config.familyPassAdults),
          Math.floor(selection.children / config.familyPassChildren),
        )
      : 0;

  return (
    <Card
      variant="outlined"
      sx={{
        borderColor: totalGuests > 0 ? 'primary.main' : 'divider',
        bgcolor: totalGuests > 0 ? 'rgba(184, 59, 29, 0.02)' : 'background.paper',
      }}
    >
      <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
        <Box
          role="button"
          tabIndex={0}
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setExpanded((prev) => !prev);
            }
          }}
          sx={{
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            alignItems: { xs: 'stretch', sm: 'flex-start' },
            justifyContent: 'space-between',
            cursor: 'pointer',
            gap: 1,
            flexWrap: 'wrap',
            borderRadius: 1,
            '&:focus-visible': {
              outline: '2px solid',
              outlineColor: 'primary.main',
              outlineOffset: 2,
            },
          }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 1.5,
              minWidth: 0,
              order: { sm: 1 },
              flex: { xs: '1 1 auto', sm: '1 1 200px' },
            }}
          >
            <EventAvailableIcon color={totalGuests > 0 ? 'primary' : 'action'} sx={{ flexShrink: 0 }} />
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 0.25,
                minWidth: 0,
              }}
            >
              <Typography variant="subtitle1" fontWeight={700} lineHeight={1.3}>
                {day.label}
              </Typography>
              <Typography variant="body2" color="text.secondary" lineHeight={1.3}>
                {formatFestivalDate(day.date, i18n.language)}
              </Typography>
            </Box>
          </Box>

          <Box
            sx={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 1,
              justifyContent: { xs: 'flex-start', sm: 'flex-end' },
              flexWrap: 'nowrap',
              order: { xs: 2, sm: 2 },
              width: { xs: '100%', sm: 'auto' },
            }}
          >
            {/* Chips wrap among themselves; the expand icon stays pinned to
                the first line's right edge (alignSelf flex-start), never
                dragged down when chips wrap to a second line. */}
            <Box
              sx={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 1,
                flexWrap: 'wrap',
                flex: '1 1 auto',
                minWidth: 0,
              }}
            >
            {day.isOpenForCheckIn && day.isActive ? (
              <Chip
                size="small"
                color="success"
                variant="outlined"
                label={t('booking.gateOpen')}
              />
            ) : null}
            {familyBundles > 0 && (
              <Chip
                size="small"
                color="success"
                icon={<FamilyRestroomIcon />}
                label={`${familyBundles}x Family`}
              />
            )}
            {totalGuests > 0 && (
              <Chip
                size="small"
                color="primary"
                label={t('booking.selectedCount', { count: totalGuests })}
              />
            )}
            </Box>
            {expanded ? (
              <ExpandLessIcon sx={{ ml: 'auto', mt: -1, alignSelf: 'flex-start', flexShrink: 0 }} />
            ) : (
              <ExpandMoreIcon sx={{ ml: 'auto', mt: -1, alignSelf: 'flex-start', flexShrink: 0 }} />
            )}
          </Box>
        </Box>

        <Collapse in={expanded}>
          <Stack spacing={1.25} sx={{ mt: 2 }}>
            <QuantityStepper
              label={t('booking.adultLabel', { minAge: config.adultMinAge })}
              caption={t('booking.perPersonDay', {
                price: formatCurrency(dayAdultPrice, config.currency),
              })}
              value={selection.adults}
              onChange={(adults) => onChange({ ...selection, adults })}
            />
            <QuantityStepper
              label={t('booking.childLabel', {
                minAge: config.childMinAge,
                maxAge: config.adultMinAge - 1,
              })}
              caption={t('booking.perPersonDay', {
                price: formatCurrency(dayChildPrice, config.currency),
              })}
              value={selection.children}
              onChange={(children) => onChange({ ...selection, children })}
            />
            <QuantityStepper
              label={t('booking.infantLabel', { minAge: config.childMinAge })}
              caption={t('booking.freeLabel')}
              value={selection.infants}
              onChange={(infants) => onChange({ ...selection, infants })}
            />
          </Stack>
        </Collapse>
      </CardContent>
    </Card>
  );
}
