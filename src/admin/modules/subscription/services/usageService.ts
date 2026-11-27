import { assertEdgeFunctionUrl, resolveEdgeFunctionUrl } from '../../../../utils/supabaseUrls';
import { getSupabaseClient } from '../../../services/supabaseClient';
import type { UsageMetricItem } from '../schemas/subscriptionSchema';
import { DEFAULT_TENANT_ID, SubscriptionServiceError } from './subscriptionService';

const BILLING_API_URL = resolveEdgeFunctionUrl(
  import.meta.env.VITE_BILLING_API_URL as string | undefined,
  'martins-billing'
);

export interface LiveUsageFallbackHints {
  whatsappMessagesCount?: number;
  estimatedStorageBytes?: number;
  limits?: Record<string, number>;
}

/**
 * Monta métricas de uso respeitando os limites do plano.
 * Aproveita contadores reais já carregados no painel (mensagens WhatsApp) quando o
 * endpoint dedicado `/subscription/usage` ainda não está publicado no backend.
 */
export function buildFallbackUsageMetrics(
  hints: LiveUsageFallbackHints = {},
  tenantId = DEFAULT_TENANT_ID
): UsageMetricItem[] {
  const nowIso = new Date().toISOString();
  const storageLimit = hints.limits?.storage_bytes ?? 1024 * 1024 * 1024; // 1 GB
  const whatsappLimit = hints.limits?.whatsapp_messages ?? 50_000;

  return [
    {
      id: 'usage-storage',
      tenantId,
      resourceType: 'storage_bytes',
      label: 'Armazenamento',
      unit: 'bytes',
      currentUsage: Math.max(0, hints.estimatedStorageBytes ?? 0),
      usageLimit: storageLimit,
      measuredAt: nowIso,
      enforcesHardBlock: false,
    },
    {
      id: 'usage-whatsapp',
      tenantId,
      resourceType: 'whatsapp_messages',
      label: 'Mensagens WhatsApp',
      unit: 'count',
      currentUsage: Math.max(0, hints.whatsappMessagesCount ?? 0),
      usageLimit: whatsappLimit,
      measuredAt: nowIso,
      enforcesHardBlock: false,
    },
  ];
}

export async function fetchPlanUsage(options?: {
  tenantId?: string;
  hints?: LiveUsageFallbackHints;
}): Promise<{ metrics: UsageMetricItem[]; isEstimated: boolean }> {
  const client = getSupabaseClient();
  const token = client ? (await client.auth.getSession()).data.session?.access_token : null;
  if (!token) {
    throw new SubscriptionServiceError('Sessão expirada ao consultar o consumo do plano.', 401);
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10_000);

  try {
    const baseUrl = assertEdgeFunctionUrl(BILLING_API_URL, 'VITE_BILLING_API_URL');
    const res = await fetch(`${baseUrl}/subscription/usage`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });

    if (res.status === 404 || res.status === 501) {
      return {
        metrics: buildFallbackUsageMetrics(options?.hints, options?.tenantId),
        isEstimated: true,
      };
    }

    if (!res.ok) {
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      throw new SubscriptionServiceError(
        payload.error || 'Não foi possível consultar o consumo do plano.',
        res.status
      );
    }

    const body = (await res.json()) as { metrics?: UsageMetricItem[] };
    return {
      metrics: Array.isArray(body.metrics)
        ? body.metrics
        : buildFallbackUsageMetrics(options?.hints, options?.tenantId),
      isEstimated: false,
    };
  } catch (err) {
    if (err instanceof SubscriptionServiceError) throw err;
    throw new SubscriptionServiceError('Erro de conexão ao consultar o uso do plano.', 0);
  } finally {
    window.clearTimeout(timeout);
  }
}
