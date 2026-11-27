import { AlertTriangle, CreditCard, Info, ShieldAlert } from 'lucide-react';
import type { DelinquencyEvaluation } from '../utils/billingUtils';

interface BillingAlertProps {
  evaluation: DelinquencyEvaluation;
  onManagePayment: () => void;
}

export function BillingAlert({ evaluation, onManagePayment }: BillingAlertProps) {
  if (!evaluation.alertMessage || !evaluation.alertSeverity) {
    return null;
  }

  const styles =
    evaluation.alertSeverity === 'danger'
      ? {
          wrap: 'border-[#EF4444]/45 bg-[#EF4444]/12 text-[#FECACA]',
          iconWrap: 'bg-[#EF4444]/20 text-[#EF4444]',
          btn: 'bg-[#EF4444] text-white hover:bg-[#DC2626]',
          Icon: ShieldAlert,
        }
      : evaluation.alertSeverity === 'warning'
        ? {
            wrap: 'border-[#FFC800]/45 bg-[#FFC800]/10 text-[#FDE68A]',
            iconWrap: 'bg-[#FFC800]/20 text-[#FFC800]',
            btn: 'bg-[#FFC800] text-[#080808] hover:bg-[#F4B900]',
            Icon: AlertTriangle,
          }
        : {
            wrap: 'border-[#3B82F6]/40 bg-[#3B82F6]/10 text-[#BFDBFE]',
            iconWrap: 'bg-[#3B82F6]/20 text-[#60A5FA]',
            btn: 'bg-[#3B82F6] text-white hover:bg-[#2563EB]',
            Icon: Info,
          };

  const { Icon } = styles;

  return (
    <div
      role="alert"
      className={`flex flex-col gap-3 rounded-2xl border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 ${styles.wrap}`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${styles.iconWrap}`}
        >
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          {evaluation.alertTitle && (
            <p className="text-sm font-bold text-white">{evaluation.alertTitle}</p>
          )}
          <p className="mt-0.5 text-xs leading-relaxed sm:text-[13px]">{evaluation.alertMessage}</p>
          {evaluation.isOverdue && !evaluation.isSuspended && (
            <p className="mt-1 text-[11px] font-semibold opacity-90">
              Atraso: {evaluation.daysOverdue}{' '}
              {evaluation.daysOverdue === 1 ? 'dia' : 'dias'} • Período de tolerância:{' '}
              {evaluation.graceDaysRemaining > 0
                ? `${evaluation.graceDaysRemaining} ${
                    evaluation.graceDaysRemaining === 1 ? 'dia restante' : 'dias restantes'
                  }`
                : 'último dia hoje'}
            </p>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={onManagePayment}
        className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition ${styles.btn}`}
      >
        <CreditCard className="h-4 w-4" />
        Regularizar Pagamento
      </button>
    </div>
  );
}
