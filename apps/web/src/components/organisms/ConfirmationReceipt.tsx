import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import AddCircleIcon from '@mui/icons-material/AddCircle';
import AppleIcon from '@mui/icons-material/Apple';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DownloadIcon from '@mui/icons-material/Download';
import PrintIcon from '@mui/icons-material/Print';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CheckIcon from '@mui/icons-material/Check';
import ShareIcon from '@mui/icons-material/Share';
import EventIcon from '@mui/icons-material/Event';
import { formatCurrency } from '../atoms/PriceTag';
import type { BookingRecord, FestivalPricingConfig } from '@garba/shared';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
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
  const [walletBusy, setWalletBusy] = useState<'apple' | 'google' | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(booking.confirmationCode);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = booking.confirmationCode;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const whatsAppUrl = `https://wa.me/?text=${encodeURIComponent(
    `${config.festivalName}: ${booking.confirmationCode} — ${formatCurrency(booking.pricing.totalAmount, booking.pricing.currency)}`,
  )}`;

  const handleAddToCalendar = () => {
    const days = config.festivalDays ?? [];
    const fmt = (iso: string) => iso.replace(/-/g, '');
    const nextDay = (iso: string) => {
      const d = new Date(`${iso}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1);
      return d.toISOString().slice(0, 10);
    };
    const makeEvent = (start: string, endExclusive: string, uid: string) =>
      [
        'BEGIN:VEVENT',
        `UID:${uid}@temple-events`,
        `DTSTART;VALUE=DATE:${fmt(start)}`,
        `DTEND;VALUE=DATE:${fmt(endExclusive)}`,
        `SUMMARY:${config.festivalName}`,
        `DESCRIPTION:${t('confirmation.showAtDoor')} ${booking.confirmationCode}`,
        'END:VEVENT',
      ].join('\r\n');
    const events: string[] = [];
    const sel = booking.selection;
    const hasAllDays =
      (sel.allDaysAdults ?? 0) + (sel.allDaysChildren ?? 0) + (sel.allDaysInfants ?? 0) > 0;
    if (hasAllDays && days.length > 0) {
      events.push(
        makeEvent(
          days[0].date,
          nextDay(days[days.length - 1].date),
          `${booking.confirmationCode}-alldays`,
        ),
      );
    }
    const byId = new Map(days.map((d) => [d.id, d.date]));
    for (const ds of sel.daySelections ?? []) {
      const date = byId.get(ds.dayId);
      if (date) {
        events.push(makeEvent(date, nextDay(date), `${booking.confirmationCode}-${ds.dayId}`));
      }
    }
    if (!events.length) return;
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Temple Events//Booking//EN',
      ...events,
      'END:VCALENDAR',
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${booking.confirmationCode}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAppleDevice =
    /iPad|iPhone|iPod/.test(userAgent) ||
    (typeof navigator !== 'undefined' &&
      navigator.platform === 'MacIntel' &&
      navigator.maxTouchPoints > 1);
  const isAndroidDevice = /Android/.test(userAgent);
  // Show the platform-native button; on desktop/other, show both.
  const showApple = isAppleDevice || !isAndroidDevice;
  const showGoogle = isAndroidDevice || !isAppleDevice;

  const handleAppleWallet = async () => {
    setWalletBusy('apple');
    setWalletError(null);
    try {
      const blob = await apiClient.downloadApplePass(booking.confirmationCode);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${booking.confirmationCode}.pkpass`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : 'Could not add to Apple Wallet.');
    } finally {
      setWalletBusy(null);
    }
  };

  const handleGoogleWallet = async () => {
    setWalletBusy('google');
    setWalletError(null);
    try {
      const { saveUrl } = await apiClient.getGoogleWalletSaveUrl(booking.confirmationCode);
      window.open(saveUrl, '_blank', 'noopener');
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : 'Could not add to Google Wallet.');
    } finally {
      setWalletBusy(null);
    }
  };

  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
    <Card sx={{ width: '100%', maxWidth: 680, mx: 'auto', borderWidth: 2, borderColor: 'success.main' }}>
      <CardContent sx={{ p: { xs: 2.5, sm: 4 } }}>
        <Stack spacing={{ xs: 2, sm: 2.5 }} alignItems="center" textAlign="center">
          <CheckCircleIcon color="success" sx={{ fontSize: { xs: 44, sm: 56 } }} />
          <Typography
            variant="h4"
            sx={{ fontSize: { xs: '1.35rem', sm: '2.125rem' }, lineHeight: 1.25 }}
          >
            {booking.status === 'PENDING_COUNTER'
              ? t('confirmation.pendingTitle')
              : t('confirmation.title')}
          </Typography>

          <Box
            sx={{
              px: { xs: 2, sm: 4 },
              py: { xs: 1.5, sm: 2 },
              borderRadius: 1.5,
              bgcolor: 'rgba(184, 59, 29, 0.07)',
              border: '2px dashed',
              borderColor: 'primary.main',
              maxWidth: '100%',
              boxSizing: 'border-box',
            }}
          >
            <Typography variant="caption" color="text.secondary" display="block">
              {t('confirmation.codeLabel')}
            </Typography>
            <Typography
              color="primary.main"
              sx={{
                fontSize: { xs: '1.15rem', sm: '1.75rem' },
                fontWeight: 800,
                letterSpacing: { xs: 0.5, sm: 2 },
                wordBreak: 'break-all',
                lineHeight: 1.3,
              }}
            >
              {booking.confirmationCode}
            </Typography>
            <Button
              size="small"
              variant="outlined"
              startIcon={copied ? <CheckIcon /> : <ContentCopyIcon />}
              onClick={handleCopyCode}
              aria-live="polite"
              sx={{ mt: 1 }}
            >
              {copied ? t('booking.copied') : t('booking.copyCode')}
            </Button>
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
              width: { xs: 132, sm: 156 },
              '& svg': { width: '100%', height: 'auto', display: 'block' },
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
          <Typography variant="caption" color="text.secondary">
            {t('booking.nonRefundable')}
          </Typography>
        </Stack>

        <Divider sx={{ my: 3 }} />

        <Stack spacing={0.5} sx={{ mb: 3 }} alignItems="center" textAlign="center">
          <Typography variant="subtitle1" fontWeight={700} sx={{ wordBreak: 'break-word' }}>
            {booking.payer.fullName}
          </Typography>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ wordBreak: 'break-all', lineHeight: 1.6 }}
          >
            {booking.payer.email}
            <Box component="span" sx={{ mx: 0.75 }}>
              •
            </Box>
            {booking.payer.phone}
          </Typography>
          {booking.notes && (
            <Typography variant="body2" color="text.secondary" sx={{ wordBreak: 'break-word' }}>
              {t('confirmation.notesLabel')}: {booking.notes}
            </Typography>
          )}
        </Stack>

        <PriceBreakdownList pricing={booking.pricing} config={config} />

        {walletError && (
          <Alert severity="error" sx={{ mt: 3 }}>
            {walletError}
          </Alert>
        )}

        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1.5}
          sx={{ mt: 4 }}
          justifyContent="center"
          flexWrap="wrap"
          useFlexGap
        >
          <Button
            variant="outlined"
            startIcon={<DownloadIcon />}
            component="a"
            href={apiClient.getReceiptUrl(booking.confirmationCode, 'pdf')}
            download={`${booking.confirmationCode}.pdf`}
            sx={{ width: { xs: '100%', sm: 'auto' } }}
          >
            {t('confirmation.downloadReceipt')}
          </Button>
          {showApple && (
            <Button
              variant="outlined"
              startIcon={<AppleIcon />}
              onClick={handleAppleWallet}
              disabled={walletBusy !== null}
              sx={{ width: { xs: '100%', sm: 'auto' } }}
            >
              {walletBusy === 'apple'
                ? t('confirmation.walletPreparing')
                : t('confirmation.addAppleWallet')}
            </Button>
          )}
          {showGoogle && (
            <Button
              variant="outlined"
              startIcon={<AccountBalanceWalletIcon />}
              onClick={handleGoogleWallet}
              disabled={walletBusy !== null}
              sx={{ width: { xs: '100%', sm: 'auto' } }}
            >
              {walletBusy === 'google'
                ? t('confirmation.walletPreparing')
                : t('confirmation.addGoogleWallet')}
            </Button>
          )}
          <Button
            variant="outlined"
            startIcon={<PrintIcon />}
            onClick={() => window.print()}
            sx={{ width: { xs: '100%', sm: 'auto' } }}
          >
            {t('confirmation.printPass')}
          </Button>
          <Button
            variant="outlined"
            startIcon={<ShareIcon />}
            component="a"
            href={whatsAppUrl}
            target="_blank"
            rel="noreferrer"
            sx={{ width: { xs: '100%', sm: 'auto' } }}
          >
            {t('booking.shareWhatsApp')}
          </Button>
          <Button
            variant="outlined"
            startIcon={<EventIcon />}
            onClick={handleAddToCalendar}
            sx={{ width: { xs: '100%', sm: 'auto' } }}
          >
            {t('booking.addToCalendar')}
          </Button>
          <Button
            variant="contained"
            startIcon={<AddCircleIcon />}
            onClick={onBookAnother}
            sx={{ width: { xs: '100%', sm: 'auto' } }}
          >
            {t('confirmation.bookAnother')}
          </Button>
        </Stack>
      </CardContent>
    </Card>
    </Box>
  );
}
