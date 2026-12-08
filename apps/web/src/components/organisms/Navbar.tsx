import { AppBar, Box, Container, Toolbar, Typography } from '@mui/material';
import CelebrationIcon from '@mui/icons-material/Celebration';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { LanguageSelector } from '../atoms/LanguageSelector';

/**
 * Organism rendering the public booking portal top navigation bar
 * with the integrated 8-language selector.
 */
export function Navbar() {
  const { t } = useTranslation();

  return (
    <AppBar
      position="sticky"
      elevation={2}
      sx={{
        width: '100%',
        background: 'linear-gradient(90deg, #6B1D2F 0%, #B83B1D 60%, #D98200 100%)',
      }}
    >
      <Container maxWidth="lg" sx={{ px: { xs: 1.5, sm: 3 } }}>
        <Toolbar
          disableGutters
          sx={{
            minHeight: { xs: 56, sm: 64 },
            gap: { xs: 1, sm: 2 },
            justifyContent: 'space-between',
          }}
        >
          <Box
            component={RouterLink}
            to="/"
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: { xs: 1, sm: 1.25 },
              textDecoration: 'none',
              color: 'inherit',
              flexGrow: 1,
              minWidth: 0,
            }}
          >
            <CelebrationIcon sx={{ fontSize: { xs: 24, sm: 30 }, color: '#FFD54F', flexShrink: 0 }} />
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="h6"
                lineHeight={1.15}
                noWrap
                sx={{ fontSize: { xs: '1rem', sm: '1.25rem' } }}
              >
                {t('app.title')}
              </Typography>
              <Typography
                variant="caption"
                sx={{ opacity: 0.85, display: { xs: 'none', sm: 'block' } }}
              >
                {t('app.subtitle')}
              </Typography>
            </Box>
          </Box>

          <Box sx={{ flexShrink: 0 }}>
            <LanguageSelector />
          </Box>
        </Toolbar>
      </Container>
    </AppBar>
  );
}
