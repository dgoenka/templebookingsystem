import { Box, Container } from '@mui/material';
import type { ReactNode } from 'react';
import { StaffNavbar } from '../organisms/StaffNavbar';

/**
 * Template providing the authenticated Staff Operations shell.
 */
export function StaffLayout({
  children,
  colorMode,
  onToggleColorMode,
}: {
  children: ReactNode;
  colorMode?: 'light' | 'dark';
  onToggleColorMode?: () => void;
}) {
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
        Skip to content
      </Box>
      <StaffNavbar colorMode={colorMode} onToggleColorMode={onToggleColorMode} />
      <Container
        maxWidth="lg"
        component="main"
        id="main-content"
        tabIndex={-1}
        sx={{
          width: '100%',
          flexGrow: 1,
          px: { xs: 1.5, sm: 3 },
          py: { xs: 2, sm: 4 },
          '&:focus': { outline: 'none' },
        }}
      >
        {children}
      </Container>
    </Box>
  );
}
