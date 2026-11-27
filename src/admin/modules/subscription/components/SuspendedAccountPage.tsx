import { CreditCard, MessageCircle, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { SubscriptionRecord } from '../schemas/subscriptionSchema';
import {
  buildSupportChannelUrl,
  formatCurrencyBR,
  formatDateBR,
  SUBSCRIPTION_STATUS_META,
} from '../utils/billingUtils';
import { SubscriptionStatus } from './SubscriptionStatus';

interface SuspendedAccountPageProps {
  subscription: SubscriptionRecord;
  daysOverdue: number;
  onManagePayment: () => void;
}

/**
 * Tela de regularização exibida após o término do período de tolerância (10 dias).
 * Preserva acesso a pagamento, faturas e suporte, sem excluir nenhum dado da lanchonete.
 */
export function SuspendedAccountPage({
  subscription,
  daysOverdue,
  onManagePayment,
}: SuspendedAccountPageProps) {
  const statusMeta = SUBSCRIPTION_STATUS_META.suspended;
  const supportHref = buildSupportChannelUrl(subscription.support, {
    tenantName: subscription.tenantName,
    planName: subscription.plan.name,
    statusLabel: statusMeta.shortLabel,
  });

  return (
    <section
      aria-label="Regularização de assinatura suspensa"
      className="mx-auto max-w-2xl rounded-3xl border border-[#EF4444]/40 bg-[#161616] p-6 shadow-2xl shadow-black/60 sm:p-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SubscriptionStatus status="suspended" />
        <span className="text-xs font-semibold text-[#FCA5A5]">
          {daysOverdue} {daysOverdue === 1 ? 'dia' : 'dias'} em atraso
        </span>
      </div>

      <div className="mt-5 flex items-start gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#EF4444]/15 text-[#EF4444]">
          <ShieldAlert className="h-6 w-6" />
        </span>
        <div>
          <h2 className="font-display text-xl font-extrabold text-white sm:text-2xl">
            Sua assinatura precisa ser regularizada
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#CFCFCF]">
            O período de tolerância de {subscription.gracePeriodDays} dias após o vencimento (
            <strong className="text-white">
              {formatDateBR(subscription.dueDate ?? subscription.nextBillingAt)}
            </strong>
            ) foi encerrado. O acesso aos módulos operacionais está temporariamente restrito até a
            confirmação do pagamento.
          </p>
        </div>
      </div>

      <div className="mt-6 rounded-2xl border border-[#262626] bg-[#111111] p-4 text-xs text-[#B5B5B5]">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#16C75B]" />
          <p className="leading-relaxed">
            <strong className="text-white">Seus dados estão 100% seguros:</strong> nenhum pedido,
            produto, foto ou configuração da <strong>{subscription.tenantName}</strong> foi apagado.
            Assim que o pagamento de{' '}
            <strong className="text-[#FFC800]">{formatCurrencyBR(subscription.plan.price)}</strong>{' '}
            for confirmado, a plataforma é reativada automaticamente.
          </p>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={onManagePayment}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[#FFC800] px-5 py-3 text-sm font-extrabold text-[#080808] transition hover:bg-[#F4B900]"
        >
          <CreditCard className="h-4 w-4" />
          Regularizar Pagamento e Ver Faturas
        </button>

        {supportHref && (
          <a
            href={supportHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-full border border-[#FFC800]/75 bg-[#1B1810]/70 px-5 py-3 text-sm font-bold text-[#FFC800] transition hover:bg-[#FFC800] hover:text-[#080808]"
          >
            <MessageCircle className="h-4 w-4" />
            Falar com o Suporte
          </a>
        )}
      </div>
    </section>
  );
}
