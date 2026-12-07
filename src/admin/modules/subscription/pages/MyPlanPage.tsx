import { AlertCircle, Crown, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  isValidUuid,
  sanitizeGatewayToken,
  sanitizeInfinitePayUrl,
} from '../../../../utils/urlSecurity';
import { useAdminStore } from '../../../contexts/AdminStoreContext';
import { BillingAlert } from '../components/BillingAlert';
import { ImportantInformationCard } from '../components/ImportantInformationCard';
import { PaymentManagementModal } from '../components/PaymentManagementModal';
import { PlanBenefitsCard } from '../components/PlanBenefitsCard';
import { PlanDetailsCard } from '../components/PlanDetailsCard';
import { PlanUsageCard } from '../components/PlanUsageCard';
import { SupportCard } from '../components/SupportCard';
import { SuspendedAccountPage } from '../components/SuspendedAccountPage';
import { useBilling } from '../hooks/useBilling';
import { usePlanUsage } from '../hooks/usePlanUsage';
import { useSubscription } from '../hooks/useSubscription';
import { DEFAULT_TENANT_ID } from '../services/subscriptionService';
import { SUBSCRIPTION_STATUS_META } from '../utils/billingUtils';

export function MyPlanPage() {
  const { storeSettings, conversations, products } = useAdminStore();
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);

  const tenantName = storeSettings.name || 'Lanchonete Martins';

  const {
    subscription,
    delinquency,
    isLoading,
    isRefreshing,
    error,
    refresh,
  } = useSubscription({
    tenantId: DEFAULT_TENANT_ID,
    tenantName,
  });

  // Aproveita dados reais já presentes no painel como dica de uso quando /subscription/usage ainda não foi publicado
  const liveWhatsappCount = useMemo(
    () => conversations.reduce((acc, c) => acc + c.messages.length, 0),
    [conversations]
  );
  const estimatedStorageBytes = useMemo(() => {
    const withImg = products.filter((p) => Boolean(p.imageUrl)).length;
    return withImg * 180 * 1024; // estimativa conservadora (~180 KB por imagem otimizada)
  }, [products]);

  const {
    metrics,
    isLoading: isLoadingUsage,
    refreshUsage,
  } = usePlanUsage({
    tenantId: DEFAULT_TENANT_ID,
    hints: {
      whatsappMessagesCount: liveWhatsappCount,
      estimatedStorageBytes,
      limits: subscription?.plan.limits,
    },
  });

  const billing = useBilling(subscription, refresh);
  const [searchParams, setSearchParams] = useSearchParams();
  const returnCheckedRef = useRef(false);

  // Ao retornar do checkout InfinitePay (?pagamento=retorno&fatura=...), valida parâmetros antes de consultar o servidor
  useEffect(() => {
    if (!subscription || returnCheckedRef.current) return;
    if (searchParams.get('pagamento') !== 'retorno') return;
    const faturaId = searchParams.get('fatura')?.trim() ?? '';
    if (!isValidUuid(faturaId)) {
      setSearchParams({}, { replace: true });
      return;
    }

    returnCheckedRef.current = true;
    const transactionNsu = sanitizeGatewayToken(searchParams.get('transaction_nsu'));
    const slug = sanitizeGatewayToken(searchParams.get('slug'));
    const receiptUrl = sanitizeInfinitePayUrl(searchParams.get('receipt_url'));

    setPaymentModalOpen(true);
    void billing.verifyInvoicePayment(faturaId, { transactionNsu, slug, receiptUrl });
    setSearchParams({}, { replace: true });
  }, [subscription, searchParams, setSearchParams, billing]);

  async function handleRefreshAll() {
    await Promise.all([refresh(), refreshUsage(), billing.refreshBilling()]);
  }

  const effectiveStatus = delinquency?.effectiveStatus ?? subscription?.status ?? 'active';
  const statusMeta = SUBSCRIPTION_STATUS_META[effectiveStatus];

  return (
    <div className="space-y-5">
      {/* 3.3 Cabeçalho horizontal do módulo Meu Plano */}
      <section
        aria-label="Cabeçalho Meu Plano"
        className="flex flex-col gap-4 rounded-2xl border border-[#262626] bg-[#161616] px-5 py-4 shadow-lg shadow-black/30 sm:flex-row sm:items-center sm:justify-between sm:px-6"
      >
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFC800]/12 text-[#FFC800]">
            <Crown className="h-7 w-7 fill-[#FFC800]/90 text-[#FFC800]" />
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
              Meu Plano
            </h1>
            <p className="mt-0.5 text-xs text-[#A5A5A5] sm:text-[13.5px]">
              Gerencie seu plano de assinatura e acompanhe o status da sua conta.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleRefreshAll()}
          disabled={isRefreshing || isLoading}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-[#323232] bg-[#1E1E1E] px-4 py-2.5 text-xs font-bold text-white transition hover:border-[#FFC800]/60 hover:text-[#FFC800] disabled:opacity-60 sm:text-[13px]"
        >
          <RefreshCw
            className={`h-4 w-4 ${isRefreshing || isLoading ? 'animate-spin text-[#FFC800]' : ''}`}
          />
          <span>{isRefreshing ? 'Atualizando...' : 'Atualizar Informações'}</span>
        </button>
      </section>

      {/* Erro de consulta preservando os dados já carregados */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EF4444]/40 bg-[#EF4444]/12 px-4 py-3 text-xs text-[#FECACA]"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#EF4444]" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/20 px-3 py-1 font-bold text-white hover:bg-[#EF4444]/35"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Carregamento inicial */}
      {isLoading && !subscription ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.22fr)]">
            <div className="skeleton-shimmer h-[300px] rounded-2xl" />
            <div className="skeleton-shimmer h-[300px] rounded-2xl" />
          </div>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            <div className="skeleton-shimmer h-[210px] rounded-2xl" />
            <div className="skeleton-shimmer h-[210px] rounded-2xl" />
            <div className="skeleton-shimmer h-[210px] rounded-2xl" />
          </div>
        </div>
      ) : subscription ? (
        <>
          {/* Faixa de aviso de cobrança / tolerância (1d, 5d, 9d, 10d ou próximo do vencimento) */}
          {delinquency && !delinquency.isSuspended && (
            <BillingAlert
              evaluation={delinquency}
              onManagePayment={() => setPaymentModalOpen(true)}
            />
          )}

          {/* Se a conta estiver suspensa (>10 dias), exibe tela de regularização mantendo faturas/suporte */}
          {delinquency?.isSuspended ? (
            <SuspendedAccountPage
              subscription={subscription}
              daysOverdue={delinquency.daysOverdue}
              onManagePayment={() => setPaymentModalOpen(true)}
            />
          ) : (
            <>
              {/* Linha Superior: Plano Contratado (esq) + Benefícios do seu plano (dir) */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.22fr)]">
                <PlanDetailsCard
                  subscription={subscription}
                  effectiveStatus={effectiveStatus}
                  onManagePayment={() => setPaymentModalOpen(true)}
                />
                <PlanBenefitsCard features={subscription.plan.features} />
              </div>

              {/* Linha Inferior: Uso do Plano + Suporte + Informações Importantes */}
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                <PlanUsageCard metrics={metrics} isLoading={isLoadingUsage} />
                <SupportCard
                  support={subscription.support}
                  tenantName={subscription.tenantName}
                  planName={subscription.plan.name}
                  statusLabel={statusMeta.shortLabel}
                />
                <ImportantInformationCard
                  notices={subscription.notices}
                  effectiveStatus={effectiveStatus}
                />
              </div>
            </>
          )}

          {/* Modal de gerenciamento de pagamento e histórico de faturas */}
          <PaymentManagementModal
            open={paymentModalOpen}
            onClose={() => setPaymentModalOpen(false)}
            subscription={subscription}
            billing={billing}
          />
        </>
      ) : null}
    </div>
  );
}
