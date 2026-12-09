import { Alert, Box, Divider, Stack, Typography } from '@mui/material';
import SavingsIcon from '@mui/icons-material/Savings';
import TipsAndUpdatesIcon from '@mui/icons-material/TipsAndUpdates';
import type { FestivalPricingConfig, PricingBreakdown } from '@garba/shared';
import { useTranslation } from 'react-i18next';
import { PriceTag, formatCurrency } from '../atoms/PriceTag';

/**
 * Props for {@link PriceBreakdownList}.
 */
export interface PriceBreakdownListProps {
  pricing: PricingBreakdown;
  config: FestivalPricingConfig;
}

/**
 * Molecule rendering an itemized booking breakdown, automatic Family Pass savings,
 * and an optional All-Days upgrade tip.
 */
export function PriceBreakdownList({ pricing, config }: PriceBreakdownListProps) {
  const { t } = useTranslation();

  if (pricing.lineItems.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
        {t('booking.emptySummary')}
      </Typography>
    );
  }

  return (
    <Stack spacing={1.5}>
      {pricing.familyPassesApplied > 0 && (
        <Alert severity="success" icon={<SavingsIcon fontSize="inherit" />} sx={{ py: 0.5 }}>
          {t('booking.familySavingsBanner', {
            count: pricing.familyPassesApplied,
            savings: formatCurrency(pricing.familyPassSavings, config.currency),
          })}
        </Alert>
      )}

      {pricing.suggestAllDaysUpgrade && (
        <Alert severity="info" icon={<TipsAndUpdatesIcon fontSize="inherit" />} sx={{ py: 0.5 }}>
          {t('booking.allDaysHintBanner')}
        </Alert>
      )}

      <Stack spacing={1}>
        {pricing.lineItems.map((item, idx) => {
          const label =
            item.productName ??
            t(`lineItems.${item.key}`, {
              minAge: config.childMinAge,
              adults: config.familyPassAdults,
              children: config.familyPassChildren,
            });
          return (
            <Box
              key={`${item.key}-${item.dayId ?? 'global'}-${idx}`}
              sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1 }}
            >
              <Box>
                <Typography variant="body2" fontWeight={600}>
                  {item.quantity} × {label}
                </Typography>
                {item.dayLabel && (
                  <Typography variant="caption" color="text.secondary" display="block">
                    {item.dayLabel}
                  </Typography>
                )}
              </Box>
              <PriceTag amount={item.subtotal} currency={pricing.currency} variant="body2" />
            </Box>
          );
        })}
      </Stack>

      <Divider />

      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Typography variant="subtitle1" fontWeight={800}>
          {t('booking.totalLabel')}
        </Typography>
        <PriceTag
          amount={pricing.totalAmount}
          currency={pricing.currency}
          variant="h5"
          color="primary.main"
        />
      </Box>
    </Stack>
  );
}
