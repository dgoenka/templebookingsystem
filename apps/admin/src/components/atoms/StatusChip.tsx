import { Chip } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ScheduleIcon from '@mui/icons-material/Schedule';
import CancelIcon from '@mui/icons-material/Cancel';
import type { BookingStatus } from '@garba/shared';

export interface StatusChipProps {
  status: BookingStatus;
  checkedIn?: boolean;
}

/**
 * Atom rendering a high-contrast status badge for booking payment or check-in state.
 */
export function StatusChip({ status, checkedIn }: StatusChipProps) {
  if (checkedIn) {
    return <Chip size="small" color="success" icon={<CheckCircleIcon />} label="Checked In" />;
  }
  if (status === 'PAID') {
    return (
      <Chip size="small" color="success" variant="outlined" icon={<CheckCircleIcon />} label="PAID" />
    );
  }
  if (status === 'PENDING_COUNTER') {
    return <Chip size="small" color="warning" icon={<ScheduleIcon />} label="PAY AT COUNTER" />;
  }
  return <Chip size="small" color="error" icon={<CancelIcon />} label={status} />;
}
