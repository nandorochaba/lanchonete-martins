import { assertEdgeFunctionUrl, resolveEdgeFunctionUrl } from '../../../../utils/supabaseUrls';
import { sanitizeInfinitePayUrl } from '../../../../utils/urlSecurity';
import { getSupabaseClient } from '../../../services/supabaseClient';
import type {
  BillingOperationResult,
  CheckoutSessionResult,
  PaymentMethodSummary,
  SubscriptionInvoice,
  SubscriptionPaymentMethodType,
  SubscriptionRecord,
} from '../schemas/subscriptionSchema';
import { fetchSubscription, SubscriptionServiceError } from './subscriptionService';

const BILLING_API_URL = resolveEdgeFunctionUrl(
  import.meta.env.VITE_BILLING_API_URL as string | undefined,
  'martins-billing'
);

async function authorizedBillingRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown } = {}
): Promise<{ status: number; data: T | null; error: string | null }> {
  const client = getSupabaseClient();
  const token = client ? (await client.auth.getSession()).data.session?.access_token : null;
  if (!token) {
    throw new SubscriptionServiceError('Sessão expirada. Faça login novamente.', 401);
  }

  const baseUrl = assertEdgeFunctionUrl(BILLING_API_URL, 'VITE_BILLING_API_URL');
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 14_000);
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    const parsed = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('martins:admin-unauthorized'));
      }
      return {
        status: res.status,
        data: null,
        error: typeof parsed.error === 'string' ? parsed.error : `Erro HTTP ${res.status}`,
      };
    }
    return { status: res.status, data: parsed as T, error: null };
  } catch (err) {
    if (err instanceof SubscriptionServiceError) throw err;
    throw new SubscriptionServiceError(
      'Falha de conexão com o serviço de cobrança. Tente novamente.',
      0
    );
  } finally {
    window.clearTimeout(timeout);
  }
}

/** Faturas isoladas apenas para visualização em modo desenvolvimento (nunca gravadas no banco) */
export function createIsolatedDevInvoices(subscriptionId: string): SubscriptionInvoice[] {
  const now = new Date();
  const currentDue = new Date(now.getFullYear(), now.getMonth(), Math.max(1, now.getDate() - 2));
  const nextDue = new Date(currentDue.getTime());
  nextDue.setMonth(nextDue.getMonth() + 1);

  return [
    {
      id: 'inv-dev-current',
      subscriptionId,
      referenceCode: `FAT-${currentDue.getFullYear()}${String(currentDue.getMonth() + 1).padStart(2, '0')}-01`,
      amount: 99.95,
      dueDate: currentDue.toISOString(),
      status: 'paid',
      paidAt: currentDue.toISOString(),
      paymentMethod: 'pix',
      gatewayReference: null,
      checkoutUrl: null,
      receiptUrl: null,
      createdAt: currentDue.toISOString(),
    },
    {
      id: 'inv-dev-next',
      subscriptionId,
      referenceCode: `FAT-${nextDue.getFullYear()}${String(nextDue.getMonth() + 1).padStart(2, '0')}-01`,
      amount: 99.95,
      dueDate: nextDue.toISOString(),
      status: 'pending',
      paidAt: null,
      paymentMethod: 'pix',
      gatewayReference: null,
      checkoutUrl: null,
      receiptUrl: null,
      createdAt: now.toISOString(),
    },
  ];
}

/**
 * Camada de cobrança independente de provedor de pagamento (Asaas, Mercado Pago, Stripe, etc.).
 * Toda credencial do gateway permanece exclusivamente no backend (Edge Functions).
 */
export const billingService = {
  async getSubscription(tenantId?: string, tenantName?: string): Promise<SubscriptionRecord> {
    return fetchSubscription({ tenantId, tenantName });
  },

  async getInvoices(subscriptionId: string): Promise<{
    invoices: SubscriptionInvoice[];
    isDemoData: boolean;
  }> {
    const res = await authorizedBillingRequest<{ invoices?: SubscriptionInvoice[] }>(
      '/subscription/invoices'
    );
    if (import.meta.env.DEV && (res.status === 404 || res.status === 501)) {
      return { invoices: createIsolatedDevInvoices(subscriptionId), isDemoData: true };
    }
    if (res.error) throw new SubscriptionServiceError(res.error, res.status);
    return { invoices: res.data?.invoices ?? [], isDemoData: false };
  },

  async getPaymentMethods(fallbackMethod: PaymentMethodSummary): Promise<{
    methods: PaymentMethodSummary[];
    isDemoData: boolean;
  }> {
    const res = await authorizedBillingRequest<{ methods?: PaymentMethodSummary[] }>(
      '/subscription/payment-methods'
    );
    if (import.meta.env.DEV && (res.status === 404 || res.status === 501)) {
      return { methods: [fallbackMethod], isDemoData: true };
    }
    if (res.error) throw new SubscriptionServiceError(res.error, res.status);
    return { methods: res.data?.methods ?? [fallbackMethod], isDemoData: false };
  },

  async createCheckout(invoiceId: string): Promise<CheckoutSessionResult> {
    const res = await authorizedBillingRequest<{
      checkoutUrl?: string;
      gatewayReference?: string;
      message?: string;
    }>('/subscription/checkout', {
      method: 'POST',
      body: { invoiceId },
    });

    if (res.status === 404 || res.status === 501) {
      return {
        ok: false,
        checkoutUrl: null,
        gatewayReference: null,
        pendingIntegration: true,
        message:
          'Gateway de pagamentos ainda não conectado no backend. Assim que configurado pela Sanyr Tecnologia, o link seguro de pagamento será gerado aqui.',
      };
    }

    const safeCheckoutUrl = sanitizeInfinitePayUrl(res.data?.checkoutUrl);
    if (res.error || !safeCheckoutUrl) {
      return {
        ok: false,
        checkoutUrl: null,
        gatewayReference: null,
        message: res.error || 'Não foi possível gerar o link seguro de pagamento no momento.',
      };
    }

    return {
      ok: true,
      checkoutUrl: safeCheckoutUrl,
      gatewayReference: res.data?.gatewayReference ?? null,
      message: res.data?.message || 'Link seguro de pagamento gerado.',
    };
  },

  async updatePaymentMethod(
    preferredMethod: SubscriptionPaymentMethodType
  ): Promise<BillingOperationResult> {
    const res = await authorizedBillingRequest<{ message?: string }>(
      '/subscription/payment-method',
      {
        method: 'PUT',
        body: { type: preferredMethod },
      }
    );
    if (res.status === 404 || res.status === 501) {
      return {
        ok: false,
        pendingIntegration: true,
        message:
          'A alteração online da forma de pagamento será liberada assim que o gateway recorrente for conectado ao backend.',
      };
    }
    if (res.error) return { ok: false, message: res.error };
    return { ok: true, message: res.data?.message || 'Forma de pagamento atualizada.' };
  },

  async getPaymentStatus(
    invoiceId: string,
    returnParams?: { transactionNsu?: string | null; slug?: string | null; receiptUrl?: string | null }
  ): Promise<{
    status: SubscriptionInvoice['status'] | 'unknown';
    confirmedByBackend: boolean;
    message: string;
  }> {
    const qs = new URLSearchParams();
    if (returnParams?.transactionNsu) qs.set('transaction_nsu', returnParams.transactionNsu);
    if (returnParams?.slug) qs.set('slug', returnParams.slug);
    if (returnParams?.receiptUrl) qs.set('receipt_url', returnParams.receiptUrl);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';

    const res = await authorizedBillingRequest<{
      status?: SubscriptionInvoice['status'];
      message?: string;
    }>(`/subscription/invoices/${encodeURIComponent(invoiceId)}/status${suffix}`);

    if (res.status === 404 || res.status === 501) {
      return {
        status: 'unknown',
        confirmedByBackend: false,
        message: 'Aguardando integração do webhook de confirmação do gateway.',
      };
    }
    if (res.error) {
      return { status: 'unknown', confirmedByBackend: false, message: res.error };
    }
    return {
      status: res.data?.status ?? 'pending',
      confirmedByBackend: res.data?.status === 'paid',
      message: res.data?.message || 'Status consultado diretamente no backend.',
    };
  },

  async cancelSubscription(reason: string): Promise<BillingOperationResult> {
    const res = await authorizedBillingRequest<{ message?: string }>('/subscription/cancel', {
      method: 'POST',
      body: { reason: reason.trim() },
    });
    if (res.status === 404 || res.status === 501) {
      return {
        ok: false,
        pendingIntegration: true,
        message:
          'Para cancelar ou alterar sua assinatura enquanto o portal automático não está ativo, entre em contato com o suporte da Sanyr Tecnologia.',
      };
    }
    if (res.error) return { ok: false, message: res.error };
    return { ok: true, message: res.data?.message || 'Solicitação de cancelamento registrada.' };
  },
};
