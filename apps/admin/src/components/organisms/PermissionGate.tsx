import { Alert, AlertTitle, Button, Card, CardContent } from '@mui/material';
import LockIcon from '@mui/icons-material/Lock';
import type { Permission } from '@garba/shared';
import type { ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

/**
 * Props for {@link PermissionGate}.
 */
export interface PermissionGateProps {
  permission: Permission;
  children: ReactNode;
}

/**
 * Organism enforcing Permission-Based Access Control (PBAC) on protected routes/views.
 */
export function PermissionGate({ permission, children }: PermissionGateProps) {
  const { can, user } = useAuth();

  if (!can(permission)) {
    return (
      <Card sx={{ maxWidth: 560, mx: 'auto', mt: 4 }}>
        <CardContent sx={{ p: 3 }}>
          <Alert severity="error" icon={<LockIcon />}>
            <AlertTitle>Access Denied (403)</AlertTitle>
            Your account ({user?.username} — {user?.role}) does not have the{' '}
            <strong>{permission}</strong> permission required to access this page.
          </Alert>
          <Button component={RouterLink} to="/" variant="outlined" sx={{ mt: 2 }}>
            Return to Volunteer Door List
          </Button>
        </CardContent>
      </Card>
    );
  }

  return <>{children}</>;
}
