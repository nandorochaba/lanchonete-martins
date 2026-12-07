import { useCallback, useEffect, useState } from 'react';
import { sanitizeInfinitePayUrl } from '../../../../utils/urlSecurity';
import type {
  BillingOperationResult,
  CheckoutSessionResult,
  PaymentMethodSummary,
  SubscriptionInvoice,
  SubscriptionPaymentMethodType,
  SubscriptionRecord,
} from '../schemas/subscriptionSchema';
import { billingService } from '../services/billingService';

export interface UseBillingResult {
  invoices: SubscriptionInvoice[];
  paymentMethods: PaymentMethodSummary[];
  isLoading: boolean;
  isDemoData: boolean;
  error: string | null;
  actionFeedback: { type: 'success' | 'info' | 'error'; text: string } | null;
  clearFeedback: () => void;
  refreshBilling: () => Promise<void>;
  startCheckout: (invoiceId: string) => Promise<CheckoutSessionResult>;
  verifyInvoicePayment: (
    invoiceId: string,
    returnParams?: { transactionNsu?: string | null; slug?: string | null; receiptUrl?: string | null }
  ) => Promise<void>;
  updateMethod: (type: SubscriptionPaymentMethodType) => Promise<BillingOperationResult>;
  requestCancellation: (reason: string) => Promise<BillingOperationResult>;
}

export function useBilling(
  subscription: SubscriptionRecord | null,
  onSubscriptionRefresh?: () => Promise<boolean>
): UseBillingResult {
  const [invoices, setInvoices] = useState<SubscriptionInvoice[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isDemoData, setIsDemoData] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const refreshBilling = useCallback(async () => {
    if (!subscription) return;
    setIsLoading(true);
    setError(null);
    try {
      const [invRes, pmRes] = await Promise.all([
        billingService.getInvoices(subscription.id),
        billingService.getPaymentMethods(subscription.paymentMethod),
      ]);
      setInvoices(invRes.invoices);
      setPaymentMethods(pmRes.methods);
      setIsDemoData(invRes.isDemoData || pmRes.isDemoData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar as cobranças.');
    } finally {
      setIsLoading(false);
    }
  }, [subscription]);

  useEffect(() => {
    if (subscription) {
      void refreshBilling();
    }
  }, [subscription, refreshBilling]);

  const startCheckout = useCallback(async (invoiceId: string) => {
    setActionFeedback(null);
    const result = await billingService.createCheckout(invoiceId);
    const safeUrl = sanitizeInfinitePayUrl(result.checkoutUrl);
    if (result.ok && safeUrl) {
      // Redireciona na mesma aba exclusivamente para URL HTTPS oficial da InfinitePay
      window.location.assign(safeUrl);
    } else {
      setActionFeedback({
        type: result.pendingIntegration ? 'info' : 'error',
        text: result.ok
          ? 'Link de pagamento inválido retornado pelo servidor.'
          : result.message,
      });
    }
    return result;
  }, []);

  const verifyInvoicePayment = useCallback(
    async (
      invoiceId: string,
      returnParams?: { transactionNsu?: string | null; slug?: string | null; receiptUrl?: string | null }
    ) => {
      setActionFeedback(null);
      const statusRes = await billingService.getPaymentStatus(invoiceId, returnParams);
      if (statusRes.confirmedByBackend) {
        setActionFeedback({
          type: 'success',
          text: 'Pagamento aprovado! Atualizando os dados da sua assinatura...',
        });
        await Promise.all([refreshBilling(), onSubscriptionRefresh?.()]);
      } else {
        setActionFeedback({
          type: 'info',
          text: statusRes.message,
        });
      }
    },
    [refreshBilling, onSubscriptionRefresh]
  );

  const updateMethod = useCallback(
    async (type: SubscriptionPaymentMethodType) => {
      setActionFeedback(null);
      const result = await billingService.updatePaymentMethod(type);
      setActionFeedback({
        type: result.ok ? 'success' : result.pendingIntegration ? 'info' : 'error',
        text: result.message,
      });
      if (result.ok) {
        await Promise.all([refreshBilling(), onSubscriptionRefresh?.()]);
      }
      return result;
    },
    [refreshBilling, onSubscriptionRefresh]
  );

  const requestCancellation = useCallback(async (reason: string) => {
    setActionFeedback(null);
    const result = await billingService.cancelSubscription(reason);
    setActionFeedback({
      type: result.ok ? 'success' : result.pendingIntegration ? 'info' : 'error',
      text: result.message,
    });
    return result;
  }, []);

  return {
    invoices,
    paymentMethods,
    isLoading,
    isDemoData,
    error,
    actionFeedback,
    clearFeedback: () => setActionFeedback(null),
    refreshBilling,
    startCheckout,
    verifyInvoicePayment,
    updateMethod,
    requestCancellation,
  };
}
