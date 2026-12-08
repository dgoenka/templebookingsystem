import { Alert, Box, CircularProgress, Stack, Typography } from '@mui/material';
import type { FestivalPricingConfig } from '@garba/shared';
import { useTranslation } from 'react-i18next';
import { AdminConfigForm } from '../components/organisms/AdminConfigForm';
import { useFestivalConfig } from '../hooks/useFestivalConfig';
import { apiClient } from '../services/api';

/**
 * Page allowing organizers to edit configurable prices, age thresholds, and festival nights.
 */
export function AdminConfigPage() {
  const { t } = useTranslation();
  const { config, setConfig, loading, error } = useFestivalConfig();

  const handleSave = async (updated: Partial<FestivalPricingConfig>) => {
    const saved = await apiClient.updateConfig(updated);
    setConfig(saved);
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (error || !config) {
    return <Alert severity="error">{error ?? 'Configuration unavailable'}</Alert>;
  }

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h4" component="h1">
          {t('admin.title')}
        </Typography>
        <Typography variant="body1" color="text.secondary">
          {t('admin.subtitle')}
        </Typography>
      </Box>
      <AdminConfigForm config={config} onSave={handleSave} />
    </Stack>
  );
}
