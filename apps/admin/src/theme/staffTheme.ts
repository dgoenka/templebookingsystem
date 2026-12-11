import { createTheme } from '@mui/material/styles';

export type StaffColorMode = 'light' | 'dark';

/**
 * Material UI theme for the Temple Staff Operations Portal.
 * Dark mode exists for night-time gate use (less glare outdoors);
 * every dark palette pairing below was contrast-checked at WCAG AA.
 */
export function createStaffTheme(mode: StaffColorMode) {
  const dark = mode === 'dark';
  return createTheme({
    palette: {
      mode,
      primary: dark
        ? {
            main: '#E598A8',
            light: '#EDB7C3',
            dark: '#C97A8F',
            contrastText: '#33121E',
          }
        : {
            main: '#6B1D2F', // Temple Maroon
            light: '#984658',
            dark: '#420B18',
            contrastText: '#FFFFFF',
          },
      secondary: dark
        ? {
            main: '#F07850',
            light: '#F69A7C',
            dark: '#D95D33',
            contrastText: '#331206',
          }
        : {
            main: '#B83B1D',
            contrastText: '#FFFFFF',
          },
      success: dark
        ? { main: '#4CC38A', contrastText: '#06231A' }
        : { main: '#1B7A43' },
      warning: dark
        ? { main: '#E8A33D', contrastText: '#2A1A00' }
        : {
            // AA-safe marigold (staff names/content may render Indic text).
            main: '#9E6200',
            contrastText: '#FFFFFF',
          },
      background: dark
        ? { default: '#1C1316', paper: '#2B1E23' }
        : {
            default: '#F7F5F4',
            paper: '#FFFFFF',
          },
      ...(dark
        ? {
            text: {
              primary: '#F5E9E4',
              secondary: '#CBB3AA',
            },
          }
        : {}),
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
      h4: { fontWeight: 800 },
      h5: { fontWeight: 700 },
      h6: { fontWeight: 700 },
      button: { fontWeight: 700, textTransform: 'none' },
    },
    shape: { borderRadius: 6 },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          '@media (prefers-reduced-motion: reduce)': {
            '*, *::before, *::after': {
              animationDuration: '0.01ms !important',
              animationIterationCount: '1 !important',
              transitionDuration: '0.01ms !important',
              scrollBehavior: 'auto !important',
            },
          },
        },
      },
    },
  });
}

/** Default (light) theme singleton for backwards-compatible imports. */
export const staffTheme = createStaffTheme('light');
