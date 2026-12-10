import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import jsQR from 'jsqr';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export interface QrScannerDialogProps {
  open: boolean;
  onClose: () => void;
  onScan: (code: string) => void;
}

/**
 * Dialog that opens the device camera and scans booking QR codes using jsQR.
 */
export function QrScannerDialog({ open, onClose, onScan }: QrScannerDialogProps) {
  const { t } = useTranslation();
  // Latest-callback refs: inline parent arrows / i18n identity changes must
  // not tear down and reacquire the camera while scanning.
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;
  const tRef = useRef(t);
  tRef.current = t;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    const stopStream = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        stream = null;
      }
    };

    const scanFrame = () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) {
        const width = video.videoWidth;
        const height = video.videoHeight;
        if (width > 0 && height > 0) {
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, width, height);
            const imageData = ctx.getImageData(0, 0, width, height);
            const decoded = jsQR(imageData.data, width, height, {
              inversionAttempts: 'dontInvert',
            });
            if (decoded?.data?.trim()) {
              stopStream();
              onScanRef.current(decoded.data.trim());
              return;
            }
          }
        }
      }
      rafId = requestAnimationFrame(scanFrame);
    };

    (async () => {
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(tRef.current('home.cameraUnavailable'));
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stopStream();
          return;
        }
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
          if (cancelled) {
            stopStream();
            return;
          }
          rafId = requestAnimationFrame(scanFrame);
        }
      } catch (err) {
        if (cancelled) return;
        setCameraError(err instanceof Error ? err.message : tRef.current('home.cameraDenied'));
      }
    })();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [open]);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <QrCodeScannerIcon color="primary" />
        {t('home.scanTitle')}
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={1.5}>
          {cameraError ? (
            <Alert severity="error">{cameraError}</Alert>
          ) : (
            <>
              <Typography variant="body2" color="text.secondary">
                {t('home.scanHint')}
              </Typography>
              <Box
                sx={{
                  position: 'relative',
                  width: '100%',
                  borderRadius: 1,
                  overflow: 'hidden',
                  bgcolor: '#000',
                  aspectRatio: '4 / 3',
                }}
              >
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </Box>
              <canvas ref={canvasRef} style={{ display: 'none' }} />
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('home.cancel')}</Button>
      </DialogActions>
    </Dialog>
  );
}
