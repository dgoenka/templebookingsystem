import { createTheme } from '@mui/material/styles';

/**
 * Custom Material UI theme inspired by Navratri Garba festivities:
 * warm saffron, marigold gold, and deep temple maroon on an ivory canvas,
 * engineered for WCAG AA+ contrast and mobile-first ergonomics.
 */
export const festivalTheme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#B83B1D', // Deep Vermilion / Kumkum
      light: '#E0603F',
      dark: '#7D200B',
      contrastText: '#FFFFFF',
    },
    secondary: {
      main: '#6B1D2F', // Temple Maroon
      light: '#984658',
      dark: '#420B18',
      contrastText: '#FFFFFF',
    },
    warning: {
      main: '#D98200', // Marigold Gold
      contrastText: '#1F1400',
    },
    success: {
      main: '#1B7A43',
      contrastText: '#FFFFFF',
    },
    background: {
      default: '#FFFBF5',
      paper: '#FFFFFF',
    },
    text: {
      primary: '#231815',
      secondary: '#5C4A44',
    },
  },
  typography: {
    fontFamily: [
      '"Plus Jakarta Sans"',
      '"Noto Sans Devanagari"',
      '"Noto Sans Gujarati"',
      '"Noto Sans Bengali"',
      '"Noto Sans Tamil"',
      '"Noto Sans Telugu"',
      '"Noto Sans Kannada"',
      '"Noto Sans Malayalam"',
      'system-ui',
      'sans-serif',
    ].join(','),
    h3: { fontWeight: 800, letterSpacing: '-0.02em' },
    h4: { fontWeight: 800, letterSpacing: '-0.015em' },
    h5: { fontWeight: 700 },
    h6: { fontWeight: 700 },
    button: { fontWeight: 700, textTransform: 'none' },
  },
  shape: {
    borderRadius: 14,
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 12,
          paddingTop: 10,
          paddingBottom: 10,
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 16,
          boxShadow: '0 6px 24px rgba(59, 25, 16, 0.06)',
          border: '1px solid rgba(184, 59, 29, 0.12)',
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 600,
        },
      },
    },
  },
});
