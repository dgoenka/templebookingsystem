import { createTheme } from '@mui/material/styles';

/**
 * Material UI theme for the Temple Staff Operations Portal (Volunteers & Admins).
 */
export const staffTheme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#6B1D2F', // Temple Maroon
      light: '#984658',
      dark: '#420B18',
      contrastText: '#FFFFFF',
    },
    secondary: {
      main: '#B83B1D',
      contrastText: '#FFFFFF',
    },
    success: {
      main: '#1B7A43',
    },
    background: {
      default: '#F7F5F4',
      paper: '#FFFFFF',
    },
  },
  typography: {
    fontFamily: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'].join(','),
    h4: { fontWeight: 800 },
    h5: { fontWeight: 700 },
    h6: { fontWeight: 700 },
    button: { fontWeight: 700, textTransform: 'none' },
  },
  shape: { borderRadius: 12 },
});
