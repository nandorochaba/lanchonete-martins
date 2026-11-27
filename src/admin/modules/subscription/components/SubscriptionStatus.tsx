import {
  AlertTriangle,
  Ban,
  Clock,
  Crown,
  ShieldAlert,
} from 'lucide-react';
import type { SubscriptionStatusCode } from '../schemas/subscriptionSchema';
import { SUBSCRIPTION_STATUS_META } from '../utils/billingUtils';

interface SubscriptionStatusProps {
  status: SubscriptionStatusCode;
  size?: 'sm' | 'md';
}

const TONE_CLASSES: Record<
  'positive' | 'info' | 'warning' | 'danger' | 'neutral',
  string
> = {
  positive: 'bg-[#FFC800] text-[#080808] shadow-sm shadow-[#FFC800]/25',
  info: 'bg-[#3B82F6]/20 text-[#93C5FD] border border-[#3B82F6]/40',
  warning: 'bg-amber-500/20 text-[#FFC800] border border-[#FFC800]/45',
  danger: 'bg-[#EF4444]/20 text-[#FCA5A5] border border-[#EF4444]/45',
  neutral: 'bg-[#262626] text-[#CFCFCF] border border-[#3A3A3A]',
};

export function SubscriptionStatus({ status, size = 'md' }: SubscriptionStatusProps) {
  const meta = SUBSCRIPTION_STATUS_META[status];

  const Icon =
    status === 'active'
      ? Crown
      : status === 'awaiting_payment'
        ? Clock
        : status === 'payment_pending' || status === 'grace_period'
          ? AlertTriangle
          : status === 'canceled'
            ? Ban
            : ShieldAlert;

  return (
    <span
      role="status"
      aria-label={`Status da assinatura: ${meta.badgeLabel}`}
      className={`inline-flex items-center gap-1.5 rounded-full font-extrabold tracking-tight ${
        size === 'sm' ? 'px-2.5 py-0.5 text-[11px]' : 'px-3 py-1 text-xs'
      } ${TONE_CLASSES[meta.tone]}`}
    >
      <Icon className={size === 'sm' ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0'} />
      <span>{meta.badgeLabel}</span>
    </span>
  );
}
