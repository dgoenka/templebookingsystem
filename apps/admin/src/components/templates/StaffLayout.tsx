import { Box, Container } from '@mui/material';
import type { ReactNode } from 'react';
import { StaffNavbar } from '../organisms/StaffNavbar';

/**
 * Template providing the authenticated Staff Operations shell.
 */
export function StaffLayout({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        width: '100%',
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
        overflowX: 'hidden',
      }}
    >
      <StaffNavbar />
      <Container
        maxWidth="lg"
        component="main"
        sx={{ width: '100%', flexGrow: 1, px: { xs: 1.5, sm: 3 }, py: { xs: 2, sm: 4 } }}
      >
        {children}
      </Container>
    </Box>
  );
}
