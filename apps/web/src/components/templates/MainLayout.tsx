import { Box, Container, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navbar } from '../organisms/Navbar';

/**
 * Props for {@link MainLayout}.
 */
export interface MainLayoutProps {
  children: ReactNode;
}

/**
 * Template providing the persistent app shell: top navigation bar,
 * responsive page container, and subtle temple footer.
 */
export function MainLayout({ children }: MainLayoutProps) {
  const { t } = useTranslation();

  return (
    <Box
      sx={{
        width: '100%',
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
        overflowX: 'clip', // clip (unlike hidden) creates no scroll container, so sticky children work
      }}
    >
      <Box
        component="a"
        href="#main-content"
        sx={{
          position: 'absolute',
          width: '1px',
          height: '1px',
          overflow: 'hidden',
          clip: 'rect(0 0 0 0)',
          whiteSpace: 'nowrap',
          '&:focus': {
            width: 'auto',
            height: 'auto',
            overflow: 'visible',
            clip: 'auto',
            position: 'fixed',
            top: 8,
            left: 8,
            zIndex: 9999,
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            px: 2,
            py: 1,
            borderRadius: 1,
            fontWeight: 700,
            textDecoration: 'none',
          },
        }}
      >
        {t('app.skipToContent')}
      </Box>
      <Navbar />
      <Container
        maxWidth="lg"
        component="main"
        id="main-content"
        tabIndex={-1}
        sx={{
          width: '100%',
          flexGrow: 1,
          px: { xs: 1.5, sm: 3 },
          py: { xs: 1.25, sm: 4 },
          '&:focus': { outline: 'none' },
        }}
      >
        {children}
      </Container>
      <Box
        component="footer"
        sx={{
          py: 2.5,
          textAlign: 'center',
          borderTop: '1px solid',
          borderColor: 'divider',
          bgcolor: 'background.paper',
        }}
      >
        <Typography variant="caption" color="text.secondary">
          {t('app.footer')}
        </Typography>
      </Box>
    </Box>
  );
}
