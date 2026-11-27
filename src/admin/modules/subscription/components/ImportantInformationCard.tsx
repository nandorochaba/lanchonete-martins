import { Check, FileText, Info, ShieldCheck } from 'lucide-react';
import type {
  ImportantNoticeItem,
  SubscriptionStatusCode,
} from '../schemas/subscriptionSchema';

interface ImportantInformationCardProps {
  notices: ImportantNoticeItem[];
  effectiveStatus: SubscriptionStatusCode;
}

export function ImportantInformationCard({
  notices,
  effectiveStatus,
}: ImportantInformationCardProps) {
  // Adapta o primeiro aviso caso a assinatura não esteja em renovação normal
  const contextualNotices = notices.map((notice, idx) => {
    if (idx === 0 && (effectiveStatus === 'grace_period' || effectiveStatus === 'payment_pending')) {
      return {
        ...notice,
        description:
          'Sua assinatura possui pagamento pendente. Regularize dentro do período de tolerância de 10 dias para evitar interrupções.',
      };
    }
    if (idx === 0 && effectiveStatus === 'suspended') {
      return {
        ...notice,
        description:
          'Sua conta está suspensa por inadimplência, mas todos os seus dados estão preservados. Regularize o pagamento para reativar.',
      };
    }
    return notice;
  });

  return (
    <section
      aria-label="Informações importantes da assinatura"
      className="flex flex-col justify-between rounded-2xl border border-[#262626] bg-[#161616] p-5 shadow-lg shadow-black/30"
    >
      <div>
        <div className="flex items-center gap-2">
          <FileText className="h-5 w-5 shrink-0 text-[#FFC800]" />
          <h3 className="font-display text-base font-extrabold text-white">
            Informações Importantes
          </h3>
        </div>

        <ul className="mt-4 space-y-3.5">
          {contextualNotices.map((item) => {
            const badge =
              item.tone === 'info'
                ? {
                    cls: 'bg-[#3B82F6] text-white',
                    Icon: Info,
                  }
                : item.tone === 'warning'
                  ? {
                      cls: 'bg-[#FFC800] text-[#080808]',
                      Icon: ShieldCheck,
                    }
                  : {
                      cls: 'bg-[#16C75B] text-[#080808]',
                      Icon: Check,
                    };

            const { Icon } = badge;

            return (
              <li key={item.id} className="flex items-start gap-3">
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${badge.cls}`}
                >
                  <Icon className="h-3.5 w-3.5 stroke-[2.75]" />
                </span>
                <p className="text-xs leading-relaxed text-[#CFCFCF] sm:text-[13px]">
                  {item.description}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
