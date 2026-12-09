import {
  Box,
  Button,
  Card,
  CardContent,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DownloadIcon from '@mui/icons-material/Download';
import PrintIcon from '@mui/icons-material/Print';
import AddCircleIcon from '@mui/icons-material/AddCircle';
import type { BookingRecord, FestivalPricingConfig } from '@garba/shared';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from 'react-i18next';
import { apiClient } from '../../services/api';
import { StatusChip } from '../atoms/StatusChip';
import { PriceBreakdownList } from '../molecules/PriceBreakdownList';

/**
 * Props for {@link ConfirmationReceipt}.
 */
export interface ConfirmationReceiptProps {
  booking: BookingRecord;
  config: FestivalPricingConfig;
  onBookAnother: () => void;
}

/**
 * Organism rendering the confirmed booking pass with confirmation code,
 * itemized breakdown, printable pass view, and stored receipt download.
 */
export function ConfirmationReceipt({
  booking,
  config,
  onBookAnother,
}: ConfirmationReceiptProps) {
  const { t } = useTranslation();

  return (
    <Card sx={{ maxWidth: 680, mx: 'auto', borderWidth: 2, borderColor: 'success.main' }}>
      <CardContent sx={{ p: { xs: 2.5, sm: 4 } }}>
        <Stack spacing={2.5} alignItems="center" textAlign="center">
          <CheckCircleIcon color="success" sx={{ fontSize: 56 }} />
          <Typography variant="h4">
            {booking.status === 'PENDING_COUNTER'
              ? t('confirmation.pendingTitle')
              : t('confirmation.title')}
          </Typography>

          <Box
            sx={{
              px: 4,
              py: 2,
              borderRadius: 1.5,
              bgcolor: 'rgba(184, 59, 29, 0.07)',
              border: '2px dashed',
              borderColor: 'primary.main',
            }}
          >
            <Typography variant="caption" color="text.secondary" display="block">
              {t('confirmation.codeLabel')}
            </Typography>
            <Typography variant="h3" color="primary.main" sx={{ letterSpacing: 2 }}>
              {booking.confirmationCode}
            </Typography>
          </Box>

          <Box
            sx={{
              p: 1.5,
              bgcolor: '#FFFFFF',
              borderRadius: 1.5,
              border: '1px solid',
              borderColor: 'divider',
              display: 'inline-flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 0.75,
            }}
          >
            <QRCodeSVG
              value={booking.confirmationCode}
              size={156}
              level="M"
              includeMargin={false}
            />
            <Typography variant="caption" color="text.secondary" fontWeight={600}>
              {t('confirmation.gateQrLabel')}
            </Typography>
          </Box>

          <StatusChip status={booking.status} checkedIn={booking.checkedIn} />

          <Typography variant="body2" color="text.secondary">
            {t('confirmation.showAtDoor')}
          </Typography>
        </Stack>

        <Divider sx={{ my: 3 }} />

        <Stack spacing={1} sx={{ mb: 3 }}>
          <Typography variant="subtitle2" color="text.secondary">
            {booking.payer.fullName} • {booking.payer.email} • {booking.payer.phone}
          </Typography>
          {booking.notes && (
            <Typography variant="body2" color="text.secondary">
              {t('confirmation.notesLabel')}: {booking.notes}
            </Typography>
          )}
        </Stack>

        <PriceBreakdownList pricing={booking.pricing} config={config} />

        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1.5}
          sx={{ mt: 4 }}
          justifyContent="center"
        >
          <Button
            variant="outlined"
            startIcon={<DownloadIcon />}
            component="a"
            href={apiClient.getReceiptUrl(booking.confirmationCode)}
            download={`${booking.confirmationCode}.json`}
          >
            {t('confirmation.downloadReceipt')}
          </Button>
          <Button variant="outlined" startIcon={<PrintIcon />} onClick={() => window.print()}>
            {t('confirmation.printPass')}
          </Button>
          <Button variant="contained" startIcon={<AddCircleIcon />} onClick={onBookAnother}>
            {t('confirmation.bookAnother')}
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}
