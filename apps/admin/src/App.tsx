import { Box, CircularProgress, CssBaseline, ThemeProvider } from '@mui/material';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PermissionGate } from './components/organisms/PermissionGate';
import { StaffLayout } from './components/templates/StaffLayout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminConfigPage } from './pages/AdminConfigPage';
import { AdminEventDistributionPage } from './pages/AdminEventDistributionPage';
import { AdminEventEditPage } from './pages/AdminEventEditPage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { VolunteerDoorPage } from './pages/VolunteerDoorPage';
import { VolunteersPage } from './pages/VolunteersPage';
import { staffTheme } from './theme/staffTheme';

function StaffRouter() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }

  return (
    <StaffLayout>
      <Routes>
        <Route
          path="/"
          element={
            user.role === 'VOLUNTEER' ? (
              <Navigate to="/door-list" replace />
            ) : (
              <PermissionGate permission="bookings:read">
                <DashboardPage />
              </PermissionGate>
            )
          }
        />
        <Route
          path="/door-list"
          element={
            <PermissionGate permission="bookings:read">
              <VolunteerDoorPage />
            </PermissionGate>
          }
        />
        <Route
          path="/volunteers"
          element={
            <PermissionGate permission="staff:manage">
              <VolunteersPage />
            </PermissionGate>
          }
        />
        <Route
          path="/config"
          element={
            <PermissionGate permission="config:update">
              <AdminConfigPage />
            </PermissionGate>
          }
        />
        <Route
          path="/config/:id"
          element={
            <PermissionGate permission="config:update">
              <AdminEventEditPage />
            </PermissionGate>
          }
        />
        <Route
          path="/config/:id/distribution"
          element={
            <PermissionGate permission="config:update">
              <AdminEventDistributionPage />
            </PermissionGate>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </StaffLayout>
  );
}

/**
 * Root React application for the PBAC-gated Staff Operations Portal.
 */
export function App() {
  return (
    <ThemeProvider theme={staffTheme}>
      <CssBaseline />
      <AuthProvider>
        <BrowserRouter>
          <StaffRouter />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
