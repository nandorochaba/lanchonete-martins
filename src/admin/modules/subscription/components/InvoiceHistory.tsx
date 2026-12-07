import { CheckCircle2, ExternalLink, FileText, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { sanitizeInfinitePayUrl } from '../../../../utils/urlSecurity';
import type { SubscriptionInvoice } from '../schemas/subscriptionSchema';
import {
  formatCurrencyBR,
  formatDateBR,
  INVOICE_STATUS_META,
} from '../utils/billingUtils';

interface InvoiceHistoryProps {
  invoices: SubscriptionInvoice[];
  isLoading?: boolean;
  onPayInvoice: (invoiceId: string) => Promise<unknown>;
  onVerifyPayment: (invoiceId: string) => Promise<void>;
}

const BADGE_CLASSES: Record<'positive' | 'warning' | 'danger' | 'info' | 'neutral', string> = {
  positive: 'bg-[#16C75B]/15 text-[#16C75B] border border-[#16C75B]/35',
  warning: 'bg-[#FFC800]/15 text-[#FFC800] border border-[#FFC800]/35',
  danger: 'bg-[#EF4444]/15 text-[#FCA5A5] border border-[#EF4444]/35',
  info: 'bg-[#3B82F6]/15 text-[#93C5FD] border border-[#3B82F6]/35',
  neutral: 'bg-[#262626] text-[#B5B5B5] border border-[#383838]',
};

export function InvoiceHistory({
  invoices,
  isLoading = false,
  onPayInvoice,
  onVerifyPayment,
}: InvoiceHistoryProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (isLoading && invoices.length === 0) {
    return (
      <div className="space-y-2.5">
        <div className="skeleton-shimmer h-14 rounded-xl" />
        <div className="skeleton-shimmer h-14 rounded-xl" />
      </div>
    );
  }

  if (invoices.length === 0) {
    return (
      <div className="rounded-2xl border border-[#262626] bg-[#141414] p-6 text-center text-xs text-[#8E8E8E]">
        Nenhuma cobrança ou fatura registrada até o momento.
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {invoices.map((inv) => {
        const meta = INVOICE_STATUS_META[inv.status];
        const canPay = inv.status === 'pending' || inv.status === 'overdue' || inv.status === 'failed';
        const isBusy = busyId === inv.id;

        return (
          <div
            key={inv.id}
            className="flex flex-col gap-3 rounded-2xl border border-[#262626] bg-[#141414] p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#202020] text-[#FFC800]">
                {inv.status === 'paid' ? (
                  <CheckCircle2 className="h-4 w-4 text-[#16C75B]" />
                ) : (
                  <FileText className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-white">{inv.referenceCode}</span>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${BADGE_CLASSES[meta.tone]}`}
                  >
                    {meta.label}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#A5A5A5]">
                  Vencimento: <strong className="text-[#E5E5E5]">{formatDateBR(inv.dueDate)}</strong>
                  {inv.paidAt && (
                    <>
                      {' '}
                      • Pago em <strong className="text-[#16C75B]">{formatDateBR(inv.paidAt)}</strong>
                    </>
                  )}
                </p>
                {inv.failureReason && (
                  <p className="mt-1 text-[11px] text-[#FCA5A5]">Motivo: {inv.failureReason}</p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
              <span className="text-sm font-extrabold tabular-nums text-white">
                {formatCurrencyBR(inv.amount)}
              </span>

              {(() => {
                const safeReceipt = sanitizeInfinitePayUrl(inv.receiptUrl);
                if (!safeReceipt) return null;
                return (
                  <a
                    href={safeReceipt}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#303030] bg-[#1C1C1C] px-3 py-1.5 text-xs font-semibold text-[#D4D4D4] transition hover:border-[#FFC800]/50 hover:text-white"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Comprovante
                  </a>
                );
              })()}

              {canPay && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      setBusyId(inv.id);
                      try {
                        await onPayInvoice(inv.id);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-3.5 py-1.5 text-xs font-extrabold text-[#080808] transition hover:bg-[#F4B900] disabled:opacity-60"
                  >
                    {isBusy ? 'Gerando...' : 'Pagar Fatura'}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      setBusyId(inv.id);
                      try {
                        await onVerifyPayment(inv.id);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    title="Consultar status oficial no servidor"
                    className="inline-flex items-center gap-1 rounded-xl border border-[#303030] bg-[#1C1C1C] px-2.5 py-1.5 text-xs font-semibold text-[#D4D4D4] transition hover:border-[#FFC800]/50 hover:text-white disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                    Verificar
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
