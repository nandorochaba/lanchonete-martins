import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SubscriptionRecord } from '../schemas/subscriptionSchema';
import { DEFAULT_TENANT_ID, fetchSubscription } from '../services/subscriptionService';
import { evaluateDelinquency, type DelinquencyEvaluation } from '../utils/billingUtils';

export interface UseSubscriptionResult {
  subscription: SubscriptionRecord | null;
  delinquency: DelinquencyEvaluation | null;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  lastUpdatedAt: string | null;
  refresh: () => Promise<boolean>;
}

export function useSubscription(options?: {
  tenantId?: string;
  tenantName?: string;
}): UseSubscriptionResult {
  const tenantId = options?.tenantId ?? DEFAULT_TENANT_ID;
  const tenantName = options?.tenantName ?? 'Lanchonete Martins';

  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  const load = useCallback(
    async (isManualRefresh: boolean): Promise<boolean> => {
      if (isManualRefresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setError(null);

      try {
        const record = await fetchSubscription({ tenantId, tenantName });
        setSubscription(record);
        setLastUpdatedAt(new Date().toISOString());
        return true;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar as informações da sua assinatura.';
        // Preserva os dados anteriormente carregados em caso de erro
        setError(message);
        return false;
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [tenantId, tenantName]
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const delinquency = useMemo(
    () => (subscription ? evaluateDelinquency(subscription) : null),
    [subscription]
  );

  const refresh = useCallback(() => load(true), [load]);

  return {
    subscription,
    delinquency,
    isLoading,
    isRefreshing,
    error,
    lastUpdatedAt,
    refresh,
  };
}
