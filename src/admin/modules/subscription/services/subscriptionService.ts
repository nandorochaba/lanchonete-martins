import { assertEdgeFunctionUrl, resolveEdgeFunctionUrl } from '../../../../utils/supabaseUrls';
import { getSupabaseClient } from '../../../services/supabaseClient';
import {
  assertSubscriptionTenantOwnership,
  validateSubscriptionRecord,
  type SubscriptionRecord,
} from '../schemas/subscriptionSchema';

const BILLING_API_URL = resolveEdgeFunctionUrl(
  import.meta.env.VITE_BILLING_API_URL as string | undefined,
  'martins-billing'
);

export const DEFAULT_TENANT_ID = 'lanchonete-martins';

export class SubscriptionServiceError extends Error {
  readonly status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'SubscriptionServiceError';
    this.status = status;
  }
}

async function getAuthAccessToken(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

/**
 * Dados isolados de desenvolvimento exibidos enquanto a tabela de assinaturas
 * e o gateway recorrente da Sanyr Tecnologia não estiverem conectados no backend.
 * Nunca grava no banco nem simula confirmações reais de pagamento.
 */
export function createIsolatedDevSubscription(
  tenantName = 'Lanchonete Martins',
  tenantId = DEFAULT_TENANT_ID
): SubscriptionRecord {
  const now = new Date();
  const startedAt = new Date(now.getFullYear(), now.getMonth(), Math.max(1, now.getDate() - 2));
  const nextBilling = new Date(startedAt.getTime());
  nextBilling.setMonth(nextBilling.getMonth() + 1);

  return {
    id: 'sub-dev-preview',
    tenantId,
    tenantName,
    planId: 'plan-profissional-dev',
    plan: {
      id: 'plan-profissional-dev',
      slug: 'profissional',
      name: 'Plano Profissional',
      description:
        'Tudo o que você precisa para gerir sua lanchonete de forma completa e eficiente.',
      price: 99.95,
      billingCycle: 'monthly',
      features: [
        { key: 'all_modules', label: 'Acesso completo a todos os módulos', included: true },
        {
          key: 'advanced_reports',
          label: 'Relatórios avançados e exportação de dados',
          included: true,
        },
        { key: 'priority_support', label: 'Suporte prioritário', included: true },
        { key: 'continuous_updates', label: 'Atualizações contínuas', included: true },
        {
          key: 'whatsapp_ai',
          label: 'Integração completa com WhatsApp e IA',
          included: true,
        },
      ],
      limits: {
        storage_bytes: 1024 * 1024 * 1024, // 1 GB
        whatsapp_messages: 50_000,
      },
      isActive: true,
    },
    status: 'active',
    startedAt: startedAt.toISOString(),
    currentPeriodStart: startedAt.toISOString(),
    currentPeriodEnd: nextBilling.toISOString(),
    nextBillingAt: nextBilling.toISOString(),
    dueDate: nextBilling.toISOString(),
    gracePeriodDays: 10,
    canceledAt: null,
    suspendedAt: null,
    paymentMethod: {
      id: 'pm-dev-pix',
      type: 'pix',
      label: 'Pix',
      details: 'Cobrança recorrente via Pix (aguardando integração com gateway)',
      isDefault: true,
      canUpdateOnline: false,
    },
    billingPortalUrl: null,
    gatewayProvider: null,
    gatewayConnected: false,
    support: {
      providerName: 'Sanyr Tecnologia',
      whatsappPhone: null, // Configurável pelo backend; nunca inventar número fixo
      supportUrl: null,
      email: 'suporte@sanyr.com.br',
      serviceHours: 'Atendimento de segunda a domingo, das 08h às 23h',
    },
    notices: [
      {
        id: 'notice-renewal',
        tone: 'info',
        title: 'Renovação',
        description:
          'Seu plano é renovado automaticamente e você será notificado antes da renovação.',
      },
      {
        id: 'notice-change',
        tone: 'warning',
        title: 'Alteração do plano',
        description: 'Se precisar alterar seu plano, entre em contato com o suporte.',
      },
      {
        id: 'notice-security',
        tone: 'security',
        title: 'Segurança',
        description: 'Pagamentos realizados são processados com segurança pelo nosso sistema.',
      },
    ],
    updatedAt: now.toISOString(),
    isDemoData: true,
  };
}

/**
 * Busca a assinatura oficial via Edge Function autenticada (`GET /subscription`).
 * - Valida autenticação obrigatória (JWT).
 * - Valida pertencimento ao tenant (anti-cross-tenant).
 * - Se o endpoint de assinatura ainda não existir no backend (404), retorna o
 *   contrato isolado de desenvolvimento com `isDemoData: true` (sem gravar no banco).
 */
export async function fetchSubscription(options?: {
  tenantId?: string;
  tenantName?: string;
  signal?: AbortSignal;
}): Promise<SubscriptionRecord> {
  const expectedTenantId = options?.tenantId ?? DEFAULT_TENANT_ID;
  const token = await getAuthAccessToken();

  if (!token) {
    throw new SubscriptionServiceError(
      'Sessão não autenticada. Faça login novamente para consultar sua assinatura.',
      401
    );
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12_000);
  if (options?.signal) {
    options.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  try {
    const baseUrl = assertEdgeFunctionUrl(BILLING_API_URL, 'VITE_BILLING_API_URL');
    const res = await fetch(`${baseUrl}/subscription`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });

    if (res.status === 401) {
      window.dispatchEvent(new CustomEvent('martins:admin-unauthorized'));
      throw new SubscriptionServiceError('Sessão expirada. Faça login novamente.', 401);
    }
    if (res.status === 403) {
      throw new SubscriptionServiceError(
        'Você não tem permissão para acessar os dados desta assinatura.',
        403
      );
    }

    // Apenas em desenvolvimento local sem backend publicado usa estado isolado de dev
    if (import.meta.env.DEV && (res.status === 404 || res.status === 501)) {
      return createIsolatedDevSubscription(options?.tenantName, expectedTenantId);
    }

    if (!res.ok) {
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      throw new SubscriptionServiceError(
        payload.error || 'Não foi possível consultar as informações da assinatura.',
        res.status
      );
    }

    const body = (await res.json()) as { subscription?: SubscriptionRecord };
    const record = body.subscription;
    const validation = validateSubscriptionRecord(record);
    if (!validation.valid || !record) {
      throw new SubscriptionServiceError(
        `Resposta de assinatura inválida: ${validation.errors.join(' ')}`,
        502
      );
    }

    if (!assertSubscriptionTenantOwnership(record, expectedTenantId)) {
      throw new SubscriptionServiceError(
        'Acesso negado: esta assinatura não pertence ao estabelecimento autenticado.',
        403
      );
    }

    return { ...record, isDemoData: false };
  } catch (err) {
    if (err instanceof SubscriptionServiceError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new SubscriptionServiceError(
        'Tempo limite esgotado ao consultar sua assinatura. Tente novamente.',
        408
      );
    }
    throw new SubscriptionServiceError(
      'Erro de conexão ao consultar sua assinatura. Verifique sua internet e tente novamente.',
      0
    );
  } finally {
    window.clearTimeout(timeout);
  }
}
