import type { FestivalPricingConfig } from '@garba/shared';
import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../services/api';

/**
 * Custom hook fetching and caching the active configurable festival pricing and schedule.
 */
export function useFestivalConfig() {
  const [config, setConfig] = useState<FestivalPricingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await apiClient.getConfig();
      setConfig(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load festival configuration');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { config, setConfig, loading, error, reload };
}
