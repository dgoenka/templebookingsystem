import { Box, CircularProgress, CssBaseline, ThemeProvider } from '@mui/material';
import { useCallback, useMemo, useState } from 'react';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PermissionGate } from './components/organisms/PermissionGate';
import { StaffLayout } from './components/templates/StaffLayout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoginPage } from './pages/LoginPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { createStaffTheme, type StaffColorMode } from './theme/staffTheme';

// Authenticated pages (incl. the large config form) load on demand instead
// of bloating the login screen's chunk.
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const VolunteerDoorPage = lazy(() =>
  import('./pages/VolunteerDoorPage').then((m) => ({ default: m.VolunteerDoorPage })),
);
const VolunteersPage = lazy(() =>
  import('./pages/VolunteersPage').then((m) => ({ default: m.VolunteersPage })),
);
const AdminConfigPage = lazy(() =>
  import('./pages/AdminConfigPage').then((m) => ({ default: m.AdminConfigPage })),
);
const AdminEventEditPage = lazy(() =>
  import('./pages/AdminEventEditPage').then((m) => ({ default: m.AdminEventEditPage })),
);
const AdminEventDistributionPage = lazy(() =>
  import('./pages/AdminEventDistributionPage').then((m) => ({
    default: m.AdminEventDistributionPage,
  })),
);

function RouteFallback() {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}>
      <CircularProgress />
    </Box>
  );
}

function StaffRouter({
  colorMode,
  onToggleColorMode,
}: {
  colorMode: StaffColorMode;
  onToggleColorMode: () => void;
}) {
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
    <StaffLayout colorMode={colorMode} onToggleColorMode={onToggleColorMode}>
      <ErrorBoundary>
        <Suspense fallback={<RouteFallback />}>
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
        </Suspense>
      </ErrorBoundary>
    </StaffLayout>
  );
}

/**
 * Root React application for the PBAC-gated Staff Operations Portal.
 */
export function App() {
  const [colorMode, setColorMode] = useState<StaffColorMode>(() => {
    try {
      return window.localStorage.getItem('garba_staff_color_mode') === 'dark'
        ? 'dark'
        : 'light';
    } catch {
      return 'light';
    }
  });
  const toggleColorMode = useCallback(() => {
    setColorMode((prev) => {
      const next: StaffColorMode = prev === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem('garba_staff_color_mode', next);
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);
  const theme = useMemo(() => createStaffTheme(colorMode), [colorMode]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AuthProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || undefined}>
          <StaffRouter colorMode={colorMode} onToggleColorMode={toggleColorMode} />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
