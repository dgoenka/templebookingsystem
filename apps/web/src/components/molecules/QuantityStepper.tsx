import { useState } from 'react';
import { Box, IconButton, TextField, Typography } from '@mui/material';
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

  // Direct numeric entry for group bookings: while focused, draft text is
  // shown verbatim (digits only); blur/Enter commits the clamped value.
  const [draft, setDraft] = useState<string | null>(null);
  const handleDraftChange = (raw: string) => {
    const digits = raw.replace(/[^0-9]/g, '');
    if (digits === '') {
      setDraft('');
      return;
    }
    const next = Math.min(max, Math.max(0, Number.parseInt(digits, 10)));
    onChange(next);
    setDraft(String(next));
  };
  const commitDraft = () => {
    if (draft === '') onChange(0);
    setDraft(null);
  };

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        py: 1.25,
        px: 1.5,
        borderRadius: 1,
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
          onClick={decrement}
          disabled={value <= 0}
          aria-label={`Decrease ${label}`}
          sx={{ minWidth: 44, minHeight: 44 }}
        >
          <RemoveCircleOutlineIcon />
        </IconButton>
        <TextField
          size="small"
          value={draft ?? String(value)}
          onChange={(e) => handleDraftChange(e.target.value)}
          onFocus={() => setDraft(String(value))}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          inputProps={{
            inputMode: 'numeric',
            pattern: '[0-9]*',
            'aria-label': label,
            autoComplete: 'off',
          }}
          sx={{
            width: 64,
            '& .MuiInputBase-input': {
              textAlign: 'center',
              fontWeight: 700,
              py: 1.25,
            },
          }}
        />
        <IconButton
          color="primary"
          onClick={increment}
          disabled={value >= max}
          aria-label={`Increase ${label}`}
          sx={{ minWidth: 44, minHeight: 44 }}
        >
          <AddCircleOutlineIcon />
        </IconButton>
      </Box>
    </Box>
  );
}
