import { CssBaseline, ThemeProvider } from '@mui/material';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { MainLayout } from './components/templates/MainLayout';
import { BookingPage } from './pages/BookingPage';
import { HomePage } from './pages/HomePage';
import { festivalTheme } from './theme/festivalTheme';

/**
 * Root React application for the public Garba Festival Booking Portal.
 * Staff operations (Volunteer Door List & Organizer Config) live in the separate `@garba/admin` app.
 */
export function App() {
  return (
    <ThemeProvider theme={festivalTheme}>
      <CssBaseline />
      <BrowserRouter>
        <MainLayout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/book" element={<BookingPage />} />
            <Route path="/book/:slug" element={<BookingPage />} />
            <Route path="*" element={<HomePage />} />
          </Routes>
        </MainLayout>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
