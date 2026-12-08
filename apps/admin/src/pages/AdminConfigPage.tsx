import { Alert, Box, CircularProgress, Stack, Typography } from '@mui/material';
import type { FestivalPricingConfig } from '@garba/shared';
import { useEffect, useState } from 'react';
import { AdminConfigForm } from '../components/organisms/AdminConfigForm';
import { staffApi } from '../services/staffApi';

/**
 * Page allowing Admin users to configure prices, age thresholds, and festival nights.
 */
export function AdminConfigPage() {
  const [config, setConfig] = useState<FestivalPricingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    staffApi
      .getConfig()
      .then(setConfig)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load config'))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (updated: Partial<FestivalPricingConfig>) => {
    const saved = await staffApi.updateConfig(updated);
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
          Festival Configuration
        </Typography>
        <Typography variant="body1" color="text.secondary">
          All prices, age thresholds, and festival nights are configurable—never hardcoded.
        </Typography>
      </Box>
      <AdminConfigForm config={config} onSave={handleSave} />
    </Stack>
  );
}
