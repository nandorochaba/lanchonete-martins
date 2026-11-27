import { useCallback, useEffect, useState } from 'react';
import type { UsageMetricItem } from '../schemas/subscriptionSchema';
import { DEFAULT_TENANT_ID } from '../services/subscriptionService';
import { fetchPlanUsage, type LiveUsageFallbackHints } from '../services/usageService';

export interface UsePlanUsageResult {
  metrics: UsageMetricItem[];
  isLoading: boolean;
  isEstimated: boolean;
  error: string | null;
  refreshUsage: () => Promise<void>;
}

export function usePlanUsage(options?: {
  tenantId?: string;
  hints?: LiveUsageFallbackHints;
}): UsePlanUsageResult {
  const tenantId = options?.tenantId ?? DEFAULT_TENANT_ID;
  const whatsappCount = options?.hints?.whatsappMessagesCount;
  const storageBytes = options?.hints?.estimatedStorageBytes;
  const storageLimit = options?.hints?.limits?.storage_bytes;
  const whatsappLimit = options?.hints?.limits?.whatsapp_messages;

  const [metrics, setMetrics] = useState<UsageMetricItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isEstimated, setIsEstimated] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshUsage = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const limits: Record<string, number> = {};
      if (storageLimit) limits.storage_bytes = storageLimit;
      if (whatsappLimit) limits.whatsapp_messages = whatsappLimit;

      const res = await fetchPlanUsage({
        tenantId,
        hints: {
          whatsappMessagesCount: whatsappCount,
          estimatedStorageBytes: storageBytes,
          limits,
        },
      });
      setMetrics(res.metrics);
      setIsEstimated(res.isEstimated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao consultar consumo do plano.');
    } finally {
      setIsLoading(false);
    }
  }, [tenantId, whatsappCount, storageBytes, storageLimit, whatsappLimit]);

  useEffect(() => {
    void refreshUsage();
  }, [refreshUsage]);

  return {
    metrics,
    isLoading,
    isEstimated,
    error,
    refreshUsage,
  };
}
