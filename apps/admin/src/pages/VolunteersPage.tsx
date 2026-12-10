import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  FormControl,
  Grid2 as Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import MailOutlineIcon from '@mui/icons-material/MailOutline';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import type { CreateStaffUserPayload, StaffRole, StaffUserProfile } from '@garba/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { staffApi } from '../services/staffApi';

const ROLE_LABELS: Record<StaffRole, { label: string; color: 'primary' | 'secondary' | 'default' }> = {
  ADMIN: { label: 'Admin', color: 'primary' },
  SENIOR_VOLUNTEER: { label: 'Senior Volunteer', color: 'secondary' },
  VOLUNTEER: { label: 'Volunteer', color: 'default' },
};

/**
 * Page for Admins and Senior Volunteers (`staff:manage`) to add or remove volunteers.
 */
export function VolunteersPage() {
  const { user: currentUser } = useAuth();
  const [staff, setStaff] = useState<StaffUserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<CreateStaffUserPayload['role']>('VOLUNTEER');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const fetchStaff = useCallback(async () => {
    try {
      setError(null);
      const list = await staffApi.listStaffUsers();
      setStaff(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load volunteers');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchStaff();
  }, [fetchStaff]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    setSuccess(null);
    if (!fullName.trim() || !email.trim()) {
      setError('Full name and email address are required.');
      submittingRef.current = false;
      return;
    }
    if (password && password.length < 12) {
      setError('Password must be at least 12 characters (or leave blank to send an invite).');
      submittingRef.current = false;
      return;
    }
    try {
      setSubmitting(true);
      const created = await staffApi.createStaffUser({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        password: password || undefined,
        role,
      });
      setSuccess(
        `Invited ${created.fullName} (${created.email}) as ${ROLE_LABELS[created.role].label}. An invite email has been sent.`,
      );
      setFullName('');
      setEmail('');
      setPassword('');
      setRole('VOLUNTEER');
      await fetchStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add volunteer');
    } finally {
      setSubmitting(false);
      submittingRef.current = false;
    }
  };

  const handleResendInvite = async (member: StaffUserProfile) => {
    setError(null);
    setSuccess(null);
    try {
      await staffApi.resendStaffInvite(member.id);
      setSuccess(`Invite re-sent to ${member.email || member.username}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to re-send invite');
    }
  };

  const handleRemove = async (member: StaffUserProfile) => {
    setError(null);
    setSuccess(null);
    try {
      await staffApi.removeStaffUser(member.id);
      setSuccess(`Removed ${member.fullName} (${member.email || member.username}).`);
      await fetchStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove volunteer');
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Stack spacing={3} sx={{ width: '100%' }}>
      <Box>
        <Typography variant="h4" component="h1">
          Volunteers & Team
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Add or remove Volunteers and Senior Volunteers for gate check-in.
        </Typography>
      </Box>

      {error && <Alert severity="error">{error}</Alert>}
      {success && <Alert severity="success">{success}</Alert>}

      <Card>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography variant="h6" fontWeight={700} gutterBottom>
            Add Volunteer
          </Typography>
          <Box component="form" onSubmit={handleAdd} noValidate>
            <Grid container spacing={2} alignItems="center">
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField
                  required
                  fullWidth
                  size="small"
                  label="Full Name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField
                  required
                  fullWidth
                  size="small"
                  type="email"
                  label="Email Address"
                  placeholder="volunteer@templeevents.local"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 2.5 }}>
                <TextField
                  fullWidth
                  size="small"
                  type="password"
                  label="Password (Optional)"
                  placeholder="Invite email sent"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 2.5 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>Level</InputLabel>
                  <Select
                    label="Level"
                    value={role}
                    onChange={(e) => setRole(e.target.value as CreateStaffUserPayload['role'])}
                  >
                    <MenuItem value="VOLUNTEER">Volunteer</MenuItem>
                    <MenuItem value="SENIOR_VOLUNTEER">Senior Volunteer</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, md: 1.5 }}>
                <Button
                  type="submit"
                  variant="contained"
                  fullWidth
                  disabled={submitting}
                  startIcon={<PersonAddIcon />}
                >
                  Add
                </Button>
              </Grid>
            </Grid>
          </Box>
        </CardContent>
      </Card>

      <Card>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography variant="h6" fontWeight={700} gutterBottom>
            Active Team ({staff.length})
          </Typography>
          <Stack spacing={1.5}>
            {staff.map((member) => {
              const roleMeta = ROLE_LABELS[member.role] ?? { label: member.role, color: 'default' as const };
              const canRemove =
                currentUser?.id !== member.id &&
                (member.role === 'VOLUNTEER' || currentUser?.role === 'ADMIN');

              return (
                <Card key={member.id} variant="outlined">
                  <CardContent
                    sx={{
                      p: 1.5,
                      '&:last-child': { pb: 1.5 },
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1.5,
                      flexWrap: 'wrap',
                    }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="subtitle1" fontWeight={700}>
                        {member.fullName}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {member.email || member.username}
                      </Typography>
                    </Box>

                    <Stack direction="row" spacing={1} alignItems="center">
                      <Chip size="small" color={roleMeta.color} label={roleMeta.label} />
                      <IconButton
                        size="small"
                        aria-label={`Resend invite to ${member.username}`}
                        onClick={() => handleResendInvite(member)}
                      >
                        <MailOutlineIcon fontSize="small" />
                      </IconButton>
                      {canRemove && (
                        <IconButton
                          size="small"
                          color="error"
                          aria-label={`Remove ${member.username}`}
                          onClick={() => handleRemove(member)}
                        >
                          <DeleteOutlineIcon fontSize="small" />
                        </IconButton>
                      )}
                    </Stack>
                  </CardContent>
                </Card>
              );
            })}
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
