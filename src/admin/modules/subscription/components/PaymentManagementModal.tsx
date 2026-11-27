import { CreditCard, ExternalLink, Info, RefreshCw, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { AdminModal } from '../../../components/ui/AdminModal';
import type { UseBillingResult } from '../hooks/useBilling';
import type {
  SubscriptionPaymentMethodType,
  SubscriptionRecord,
} from '../schemas/subscriptionSchema';
import { InvoiceHistory } from './InvoiceHistory';

interface PaymentManagementModalProps {
  open: boolean;
  onClose: () => void;
  subscription: SubscriptionRecord;
  billing: UseBillingResult;
}

export function PaymentManagementModal({
  open,
  onClose,
  subscription,
  billing,
}: PaymentManagementModalProps) {
  const [updatingMethod, setUpdatingMethod] = useState(false);

  async function handleSelectMethod(type: SubscriptionPaymentMethodType) {
    setUpdatingMethod(true);
    try {
      await billing.updateMethod(type);
    } finally {
      setUpdatingMethod(false);
    }
  }

  return (
    <AdminModal
      open={open}
      onClose={() => {
        billing.clearFeedback();
        onClose();
      }}
      title="Gerenciar Pagamento"
      subtitle={`Assinatura ${subscription.plan.name} — ${subscription.tenantName}`}
      size="lg"
    >
      <div className="space-y-6">
        {/* Aviso transparente quando o gateway ainda está pendente de conexão */}
        {(!subscription.gatewayConnected || billing.isDemoData) && (
          <div className="flex items-start gap-3 rounded-2xl border border-[#3B82F6]/35 bg-[#3B82F6]/10 px-4 py-3 text-xs text-[#BFDBFE]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#60A5FA]" />
            <div>
              <p className="font-bold text-white">Integração de gateway preparada</p>
              <p className="mt-0.5 leading-relaxed">
                A estrutura de cobranças recorrentes, faturas e webhooks está pronta. Assim que a{' '}
                <strong>{subscription.support.providerName}</strong> conectar o gateway de pagamento
                no backend, os links seguros de Pix e cartão serão exibidos automaticamente aqui.
              </p>
            </div>
          </div>
        )}

        {/* Feedback de ações */}
        {billing.actionFeedback && (
          <div
            role="status"
            className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
              billing.actionFeedback.type === 'success'
                ? 'border-[#16C75B]/40 bg-[#16C75B]/15 text-[#BBF7D0]'
                : billing.actionFeedback.type === 'error'
                  ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#FECACA]'
                  : 'border-[#FFC800]/35 bg-[#FFC800]/10 text-[#FDE68A]'
            }`}
          >
            {billing.actionFeedback.text}
          </div>
        )}

        {/* Portal oficial do gateway (quando fornecido pelo backend) */}
        {subscription.billingPortalUrl && /^https?:\/\//i.test(subscription.billingPortalUrl) && (
          <div className="flex flex-col gap-3 rounded-2xl border border-[#FFC800]/35 bg-[#1B1810]/70 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-bold text-white">Portal Seguro de Pagamentos</p>
              <p className="mt-0.5 text-xs text-[#B5B5B5]">
                Gerencie cartão, Pix recorrente e recibos diretamente no portal oficial.
              </p>
            </div>
            <a
              href={subscription.billingPortalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#FFC800] px-4 py-2 text-xs font-extrabold text-[#080808] transition hover:bg-[#F4B900]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Abrir Portal Seguro
            </a>
          </div>
        )}

        {/* Forma de pagamento cadastrada */}
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#A5A5A5]">
            Forma de Pagamento Atual
          </h4>
          <div className="mt-2.5 space-y-2">
            {billing.paymentMethods.map((pm) => (
              <div
                key={pm.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#262626] bg-[#141414] px-4 py-3.5"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFC800]/12 text-[#FFC800]">
                    <CreditCard className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-white">{pm.label}</p>
                    {pm.details && <p className="text-xs text-[#A5A5A5]">{pm.details}</p>}
                  </div>
                </div>
                {pm.isDefault && (
                  <span className="rounded-full bg-[#16C75B]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#16C75B]">
                    Principal
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={updatingMethod}
              onClick={() => void handleSelectMethod('pix')}
              className="rounded-xl border border-[#303030] bg-[#1C1C1C] px-3.5 py-2 text-xs font-semibold text-[#E5E5E5] transition hover:border-[#FFC800]/50 hover:text-[#FFC800] disabled:opacity-50"
            >
              Usar Pix Recorrente
            </button>
            <button
              type="button"
              disabled={updatingMethod}
              onClick={() => void handleSelectMethod('credit_card')}
              className="rounded-xl border border-[#303030] bg-[#1C1C1C] px-3.5 py-2 text-xs font-semibold text-[#E5E5E5] transition hover:border-[#FFC800]/50 hover:text-[#FFC800] disabled:opacity-50"
            >
              Alterar para Cartão de Crédito
            </button>
          </div>
        </div>

        {/* Histórico de cobranças e faturas */}
        <div>
          <div className="mb-2.5 flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#A5A5A5]">
              Cobranças e Faturas
            </h4>
            <button
              type="button"
              onClick={() => void billing.refreshBilling()}
              disabled={billing.isLoading}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FFC800] hover:underline disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${billing.isLoading ? 'animate-spin' : ''}`} />
              Atualizar lista
            </button>
          </div>

          {billing.error ? (
            <div className="rounded-2xl border border-[#EF4444]/35 bg-[#EF4444]/10 px-4 py-3 text-xs text-[#FECACA]">
              {billing.error}
            </div>
          ) : (
            <InvoiceHistory
              invoices={billing.invoices}
              isLoading={billing.isLoading}
              onPayInvoice={billing.startCheckout}
              onVerifyPayment={billing.verifyInvoicePayment}
            />
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-[#222222] pt-3 text-[11px] text-[#8E8E8E]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#16C75B]" />
          <span>
            A confirmação de pagamento é validada exclusivamente via evento seguro do servidor
            (webhook), garantindo proteção contra fraudes e duplicidades.
          </span>
        </div>
      </div>
    </AdminModal>
  );
}
