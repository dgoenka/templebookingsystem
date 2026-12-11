import { Typography, type TypographyProps } from '@mui/material';
import i18n from '../../i18n';

/**
 * Props for {@link PriceTag}.
 */
export interface PriceTagProps extends TypographyProps {
  /** Monetary amount in the configured currency. */
  amount: number;
  /** ISO 4217 currency code (e.g., "USD"). */
  currency?: string;
}

/**
 * Formats a numeric price cleanly using `Intl.NumberFormat`.
 */
export function formatCurrency(
  amount: number,
  currency = 'USD',
  locale: string = i18n.language,
): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

/**
 * Atom displaying a consistently formatted monetary value.
 */
export function PriceTag({ amount, currency = 'USD', ...typographyProps }: PriceTagProps) {
  return (
    <Typography component="span" fontWeight={700} {...typographyProps}>
      {formatCurrency(amount, currency)}
    </Typography>
  );
}
