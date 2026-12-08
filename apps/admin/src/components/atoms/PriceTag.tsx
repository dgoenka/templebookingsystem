import { Typography, type TypographyProps } from '@mui/material';

export function formatCurrency(amount: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export interface PriceTagProps extends TypographyProps {
  amount: number;
  currency?: string;
}

/**
 * Atom rendering a consistently formatted monetary value.
 */
export function PriceTag({ amount, currency = 'USD', ...typographyProps }: PriceTagProps) {
  return (
    <Typography component="span" fontWeight={700} {...typographyProps}>
      {formatCurrency(amount, currency)}
    </Typography>
  );
}
