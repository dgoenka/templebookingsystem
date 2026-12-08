import { Box, IconButton, Typography } from '@mui/material';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import RemoveCircleOutlineIcon from '@mui/icons-material/RemoveCircleOutline';

/**
 * Props for {@link QuantityStepper}.
 */
export interface QuantityStepperProps {
  /** Primary label (e.g., "Adults (12+ yrs)"). */
  label: string;
  /** Secondary helper text (e.g., "$15 / person / night"). */
  caption: string;
  /** Current quantity (>= 0). */
  value: number;
  /** Callback when quantity changes. */
  onChange: (nextValue: number) => void;
  /** Maximum allowed quantity (defaults to 99). */
  max?: number;
}

/**
 * Molecule providing an accessible increment/decrement counter row.
 */
export function QuantityStepper({
  label,
  caption,
  value,
  onChange,
  max = 99,
}: QuantityStepperProps) {
  const decrement = () => onChange(Math.max(0, value - 1));
  const increment = () => onChange(Math.min(max, value + 1));

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        py: 1.25,
        px: 1.5,
        borderRadius: 2,
        bgcolor: value > 0 ? 'rgba(184, 59, 29, 0.05)' : 'transparent',
        border: '1px solid',
        borderColor: value > 0 ? 'primary.light' : 'divider',
        transition: 'background-color 0.15s ease, border-color 0.15s ease',
      }}
    >
      <Box sx={{ pr: 2 }}>
        <Typography variant="body1" fontWeight={600}>
          {label}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {caption}
        </Typography>
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <IconButton
          color="primary"
          size="small"
          onClick={decrement}
          disabled={value <= 0}
          aria-label={`Decrease ${label}`}
        >
          <RemoveCircleOutlineIcon />
        </IconButton>
        <Typography
          variant="body1"
          fontWeight={700}
          sx={{ minWidth: 28, textAlign: 'center' }}
          aria-live="polite"
        >
          {value}
        </Typography>
        <IconButton
          color="primary"
          size="small"
          onClick={increment}
          disabled={value >= max}
          aria-label={`Increase ${label}`}
        >
          <AddCircleOutlineIcon />
        </IconButton>
      </Box>
    </Box>
  );
}
