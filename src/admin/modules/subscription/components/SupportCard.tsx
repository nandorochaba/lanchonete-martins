import { Clock, Headphones, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import type { SupportChannelConfig } from '../schemas/subscriptionSchema';
import { buildSupportChannelUrl } from '../utils/billingUtils';

interface SupportCardProps {
  support: SupportChannelConfig;
  tenantName: string;
  planName: string;
  statusLabel: string;
}

export function SupportCard({
  support,
  tenantName,
  planName,
  statusLabel,
}: SupportCardProps) {
  const [feedback, setFeedback] = useState<string | null>(null);
  const supportHref = buildSupportChannelUrl(support, {
    tenantName,
    planName,
    statusLabel,
  });

  function handleSupportClick() {
    if (supportHref) {
      setFeedback(null);
      window.open(supportHref, '_blank', 'noopener,noreferrer');
      return;
    }
    setFeedback(
      `Canal oficial de WhatsApp da ${support.providerName} ainda não configurado no backend.`
    );
  }

  return (
    <section
      aria-label="Suporte da assinatura"
      className="flex flex-col justify-between rounded-2xl border border-[#262626] bg-[#161616] p-5 shadow-lg shadow-black/30"
    >
      <div>
        <div className="flex items-center gap-2">
          <Headphones className="h-5 w-5 shrink-0 text-[#FFC800]" />
          <h3 className="font-display text-base font-extrabold text-white">Suporte</h3>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-[#B5B5B5] sm:text-[13px]">
          Precisa de ajuda? Nossa equipe está pronta para te atender.
        </p>

        <button
          type="button"
          onClick={handleSupportClick}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-full border border-[#FFC800]/80 bg-[#1B1810]/70 px-4 py-2.5 text-sm font-extrabold text-[#FFC800] transition-all duration-200 hover:bg-[#FFC800] hover:text-[#080808] active:scale-[0.99]"
        >
          <MessageCircle className="h-4 w-4" />
          <span>Falar com o Suporte</span>
        </button>

        {feedback && (
          <p className="mt-2.5 rounded-xl border border-[#303030] bg-[#1E1E1E] px-3 py-2 text-[11px] text-[#CFCFCF]">
            {feedback}
          </p>
        )}
      </div>

      <div className="mt-5 flex items-center gap-2.5 border-t border-[#222222] pt-4 text-xs text-[#A5A5A5]">
        <Clock className="h-4 w-4 shrink-0 text-[#B5B5B5]" />
        <span>{support.serviceHours}</span>
      </div>
    </section>
  );
}
