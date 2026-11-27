import { Calendar, CreditCard, RefreshCw } from 'lucide-react';
import type {
  SubscriptionRecord,
  SubscriptionStatusCode,
} from '../schemas/subscriptionSchema';
import { formatDateBR, splitPlanDisplayName } from '../utils/billingUtils';
import { SubscriptionStatus } from './SubscriptionStatus';

interface PlanDetailsCardProps {
  subscription: SubscriptionRecord;
  effectiveStatus: SubscriptionStatusCode;
  onManagePayment: () => void;
}

/** Ícone oficial em formato losango do Pix */
function PixDiamondIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12 2.2 15.8 6c.4.4.4 1 0 1.4l-2.3 2.3a2.1 2.1 0 0 1-3 0L8.2 7.4a1 1 0 0 1 0-1.4L12 2.2Z"
        fill="#32BCAD"
      />
      <path
        d="M12 21.8 8.2 18a1 1 0 0 1 0-1.4l2.3-2.3a2.1 2.1 0 0 1 3 0l2.3 2.3a1 1 0 0 1 0 1.4L12 21.8Z"
        fill="#32BCAD"
      />
      <path
        d="M2.2 12 6 8.2a1 1 0 0 1 1.4 0l2.3 2.3a2.1 2.1 0 0 1 0 3L7.4 15.8a1 1 0 0 1-1.4 0L2.2 12Z"
        fill="#32BCAD"
      />
      <path
        d="M21.8 12 18 15.8a1 1 0 0 1-1.4 0l-2.3-2.3a2.1 2.1 0 0 1 0-3l2.3-2.3a1 1 0 0 1 1.4 0L21.8 12Z"
        fill="#32BCAD"
      />
    </svg>
  );
}

/** Coroa dourada 3D fiel à referência visual */
function GoldenCrownEmblem() {
  return (
    <div className="relative flex h-[72px] w-[82px] shrink-0 items-center justify-center sm:h-[78px] sm:w-[90px]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-1 rounded-full bg-[#FFC800]/20 blur-xl"
      />
      <svg
        viewBox="0 0 96 76"
        fill="none"
        aria-hidden="true"
        className="relative h-full w-full drop-shadow-[0_6px_14px_rgba(255,200,0,0.3)]"
      >
        <defs>
          <linearGradient id="martinsCrownGold" x1="12" y1="8" x2="84" y2="68" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF3B0" />
            <stop offset="35%" stopColor="#FFC800" />
            <stop offset="72%" stopColor="#E5A200" />
            <stop offset="100%" stopColor="#9A6600" />
          </linearGradient>
          <linearGradient id="martinsCrownRim" x1="16" y1="54" x2="80" y2="68" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFE57F" />
            <stop offset="50%" stopColor="#F4B900" />
            <stop offset="100%" stopColor="#8F5D00" />
          </linearGradient>
        </defs>
        {/* Corpo da coroa */}
        <path
          d="M14 54L8 22L28 36L48 12L68 36L88 22L82 54H14Z"
          fill="url(#martinsCrownGold)"
          stroke="#FFE680"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Brilho interno */}
        <path
          d="M20 50L15 28L30 39L48 19L66 39L81 28L76 50H20Z"
          fill="#FFF4C2"
          fillOpacity="0.18"
        />
        {/* Base curva */}
        <rect
          x="14"
          y="54"
          width="68"
          height="11"
          rx="5.5"
          fill="url(#martinsCrownRim)"
          stroke="#FFE680"
          strokeWidth="1.2"
        />
        {/* Esferas nas pontas */}
        <circle cx="8" cy="20" r="4" fill="#FFE57F" />
        <circle cx="48" cy="10" r="5" fill="#FFF3B0" />
        <circle cx="88" cy="20" r="4" fill="#FFE57F" />
        {/* Detalhes de joias na faixa */}
        <circle cx="30" cy="59.5" r="2.2" fill="#FFF7CC" />
        <circle cx="48" cy="59.5" r="2.8" fill="#FFFFFF" />
        <circle cx="66" cy="59.5" r="2.2" fill="#FFF7CC" />
      </svg>
    </div>
  );
}

export function PlanDetailsCard({
  subscription,
  effectiveStatus,
  onManagePayment,
}: PlanDetailsCardProps) {
  const { prefix, highlight } = splitPlanDisplayName(subscription.plan.name);

  return (
    <section
      aria-label="Detalhes do plano contratado"
      className="flex flex-col justify-between rounded-2xl border border-[#262626] bg-[#161616] p-5 shadow-lg shadow-black/30 sm:p-6"
    >
      <div>
        {/* Badge de status no topo esquerdo */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SubscriptionStatus status={effectiveStatus} />
          {subscription.plan.price > 0 && (
            <span className="text-xs font-semibold text-[#A5A5A5]">
              {new Intl.NumberFormat('pt-BR', {
                style: 'currency',
                currency: 'BRL',
              }).format(subscription.plan.price)}
              /{subscription.plan.billingCycle === 'annual'
                ? 'ano'
                : subscription.plan.billingCycle === 'semiannual'
                  ? 'semestre'
                  : 'mês'}
            </span>
          )}
        </div>

        {/* Coroa dourada + Nome e descrição do plano */}
        <div className="mt-4 flex items-center gap-4 sm:gap-5">
          <GoldenCrownEmblem />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-[26px]">
              {prefix ? (
                <>
                  {prefix} <span className="text-[#FFC800]">{highlight}</span>
                </>
              ) : (
                <span className="text-[#FFC800]">{highlight}</span>
              )}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#B5B5B5] sm:text-[13.5px]">
              {subscription.plan.description}
            </p>
          </div>
        </div>

        {/* 3 linhas de informações da assinatura */}
        <dl className="mt-6 space-y-3.5 border-t border-[#222222] pt-5 text-sm">
          <div className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-2.5 text-[#CCCCCC]">
              <Calendar className="h-4 w-4 shrink-0 text-[#FFC800]" />
              <span>Assinatura ativa desde:</span>
            </dt>
            <dd className="font-bold tabular-nums text-white">
              {formatDateBR(subscription.startedAt)}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-2.5 text-[#CCCCCC]">
              <RefreshCw className="h-4 w-4 shrink-0 text-[#FFC800]" />
              <span>Renovação automática:</span>
            </dt>
            <dd className="font-bold tabular-nums text-white">
              {subscription.nextBillingAt ? formatDateBR(subscription.nextBillingAt) : 'Não agendada'}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-2.5 text-[#CCCCCC]">
              <CreditCard className="h-4 w-4 shrink-0 text-[#FFC800]" />
              <span>Forma de pagamento:</span>
            </dt>
            <dd className="inline-flex items-center gap-1.5 font-bold text-white">
              <span>{subscription.paymentMethod.label}</span>
              {subscription.paymentMethod.type === 'pix' && <PixDiamondIcon className="h-4 w-4" />}
            </dd>
          </div>
        </dl>
      </div>

      {/* Botão pill Gerenciar Pagamento */}
      <button
        type="button"
        onClick={onManagePayment}
        className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-full border border-[#FFC800]/80 bg-[#1B1810]/70 px-5 py-3 text-sm font-extrabold text-[#FFC800] shadow-inner shadow-[#FFC800]/5 transition-all duration-200 hover:bg-[#FFC800] hover:text-[#080808] active:scale-[0.99]"
      >
        <CreditCard className="h-4 w-4" />
        <span>Gerenciar Pagamento</span>
      </button>
    </section>
  );
}
