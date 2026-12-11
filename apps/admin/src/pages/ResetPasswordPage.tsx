import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import LockResetIcon from '@mui/icons-material/LockReset';
import { useRef, useState } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { staffApi } from '../services/staffApi';

/**
 * Page for activating an invited staff account or completing a forgot-password reset.
 */
export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const isInvite = searchParams.get('invite') === '1';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    if (!token) {
      setError('Missing reset token. Please use the link from your email.');
      submittingRef.current = false;
      return;
    }
    if (newPassword.length < 12) {
      setError('Password must be at least 12 characters.');
      submittingRef.current = false;
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      submittingRef.current = false;
      return;
    }

    try {
      setSubmitting(true);
      const res = await staffApi.resetPassword(token, newPassword);
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update password');
    } finally {
      setSubmitting(false);
      submittingRef.current = false;
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: 'background.default',
        p: 2,
      }}
    >
      <Card sx={{ maxWidth: 420, width: '100%' }}>
        <CardContent sx={{ p: 4 }}>
          <Stack spacing={2.5} component="form" onSubmit={handleSubmit}>
            <Box sx={{ textAlign: 'center' }}>
              <LockResetIcon color="primary" sx={{ fontSize: 44 }} />
              <Typography variant="h5" sx={{ mt: 1 }}>
                {isInvite ? 'Activate Your Account' : 'Reset Password'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {isInvite
                  ? 'Set a password for your Temple Staff Portal account'
                  : 'Choose a new password for your staff account'}
              </Typography>
            </Box>

            {error && <Alert severity="error">{error}</Alert>}
            {success ? (
              <>
                <Alert severity="success">{success}</Alert>
                <Button component={RouterLink} to="/" variant="contained" size="large">
                  Go to Sign In
                </Button>
              </>
            ) : (
              <>
                <TextField
                  required
                  fullWidth
                  type="password"
                  name="newPassword"
                  label="New Password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <TextField
                  required
                  fullWidth
                  type="password"
                  name="confirmPassword"
                  label="Confirm Password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
                <Button type="submit" variant="contained" size="large" disabled={submitting}>
                  {submitting ? 'Saving...' : 'Save Password'}
                </Button>
                <Button component={RouterLink} to="/" size="small" color="inherit">
                  Back to Sign In
                </Button>
              </>
            )}
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
