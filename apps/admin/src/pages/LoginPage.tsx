import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { staffApi } from '../services/staffApi';

/**
 * Login page gating the Staff Operations Portal (Volunteers & Admins).
 */
export function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSubmitting, setForgotSubmitting] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      setSubmitting(true);
      await login(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);
    if (!forgotEmail.trim()) {
      setForgotError('Please enter your email address.');
      return;
    }
    try {
      setForgotSubmitting(true);
      const res = await staffApi.forgotPassword(forgotEmail.trim());
      setForgotSuccess(res.message);
    } catch (err) {
      setForgotError(err instanceof Error ? err.message : 'Failed to send recovery email');
    } finally {
      setForgotSubmitting(false);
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
              <LockOutlinedIcon color="primary" sx={{ fontSize: 44 }} />
              <Typography variant="h5" sx={{ mt: 1 }}>
                Temple Staff Portal
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Sign in with your Volunteer or Admin email
              </Typography>
            </Box>

            {error && <Alert severity="error">{error}</Alert>}

            <TextField
              required
              fullWidth
              type="email"
              name="email"
              label="Email Address"
              autoComplete="username"
              placeholder="admin@templeevents.local"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <TextField
              required
              fullWidth
              type="password"
              name="password"
              label="Password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            <Button type="submit" variant="contained" size="large" disabled={submitting}>
              {submitting ? 'Signing In...' : 'Sign In'}
            </Button>

            <Box sx={{ textAlign: 'center' }}>
              <Button
                type="button"
                size="small"
                color="primary"
                onClick={() => {
                  setForgotEmail(email);
                  setForgotError(null);
                  setForgotSuccess(null);
                  setForgotOpen(true);
                }}
              >
                Forgot password?
              </Button>
            </Box>
          </Stack>
        </CardContent>
      </Card>

      <Dialog
        open={forgotOpen}
        onClose={() => {
          if (!forgotSubmitting) setForgotOpen(false);
        }}
        maxWidth="xs"
        fullWidth
      >
        <Box component="form" onSubmit={handleForgotSubmit}>
          <DialogTitle>Account Recovery</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              <Typography variant="body2" color="text.secondary">
                Enter your staff email address and we will send you a password recovery link.
              </Typography>
              {forgotError && <Alert severity="error">{forgotError}</Alert>}
              {forgotSuccess && <Alert severity="success">{forgotSuccess}</Alert>}
              <TextField
                required
                fullWidth
                size="small"
                type="email"
                name="email"
                label="Email Address"
                autoComplete="email"
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setForgotOpen(false)} disabled={forgotSubmitting}>
              Close
            </Button>
            <Button type="submit" variant="contained" disabled={forgotSubmitting}>
              {forgotSubmitting ? 'Sending...' : 'Send Recovery Email'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
}
