import { Chip } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ScheduleIcon from '@mui/icons-material/Schedule';
import CancelIcon from '@mui/icons-material/Cancel';
import type { BookingStatus } from '@garba/shared';
import { useTranslation } from 'react-i18next';

/**
 * Props for {@link StatusChip}.
 */
export interface StatusChipProps {
  status: BookingStatus;
  checkedIn?: boolean;
}

/**
 * Atom rendering a high-contrast status badge for booking payment or check-in state.
 */
export function StatusChip({ status, checkedIn }: StatusChipProps) {
  const { t } = useTranslation();

  if (checkedIn) {
    return (
      <Chip
        size="small"
        color="success"
        icon={<CheckCircleIcon />}
        label={t('confirmation.checkedInBadge')}
      />
    );
  }

  if (status === 'PAID') {
    return (
      <Chip
        size="small"
        color="success"
        variant="outlined"
        icon={<CheckCircleIcon />}
        label={t('confirmation.statusPaid')}
      />
    );
  }

  if (status === 'PENDING_COUNTER') {
    return (
      <Chip
        size="small"
        color="warning"
        icon={<ScheduleIcon />}
        label={t('confirmation.statusPending')}
      />
    );
  }

  return <Chip size="small" color="error" icon={<CancelIcon />} label={status} />;
}
