import { Box, CircularProgress, CssBaseline, ThemeProvider } from '@mui/material';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MainLayout } from './components/templates/MainLayout';
import { HomePage } from './pages/HomePage';
import { festivalTheme } from './theme/festivalTheme';

// Booking wizard (incl. steppers + QR receipt) loads on demand, not on the
// homepage's critical path.
const BookingPage = lazy(() =>
  import('./pages/BookingPage').then((m) => ({ default: m.BookingPage })),
);

/**
 * Root React application for the public Garba Festival Booking Portal.
 * Staff operations (Volunteer Door List & Organizer Config) live in the separate `@garba/admin` app.
 */
export function App() {
  return (
    <ThemeProvider theme={festivalTheme}>
      <CssBaseline />
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || undefined}>
        <MainLayout>
          <ErrorBoundary>
            <Suspense
              fallback={
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
                  <CircularProgress />
                </Box>
              }
            >
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/book" element={<BookingPage />} />
                <Route path="/book/:slug" element={<BookingPage />} />
                <Route path="*" element={<HomePage />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </MainLayout>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
