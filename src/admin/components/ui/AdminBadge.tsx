import { Banknote, Bot, Diamond, Globe, MessageCircle, Store, UserCheck, XCircle } from 'lucide-react';
import { ORDER_STATUS_SHORT_LABELS } from '../../services/adminApiContracts';
import type {
  ConversationStatus,
  OrderChannel,
  OrderPaymentMethod,
  OrderStatus,
} from '../../types';

const ORDER_STATUS_STYLES: Record<OrderStatus, string> = {
  pending_confirmation: 'bg-[#16C75B]/20 text-[#22E06B] border-[#16C75B]/40',
  confirmed: 'bg-[#3B82F6]/20 text-[#60A5FA] border-[#3B82F6]/40',
  preparing: 'bg-[#F59E0B]/20 text-[#FBBF24] border-[#F59E0B]/45',
  ready: 'bg-[#FFC800]/20 text-[#FFC800] border-[#FFC800]/45',
  out_for_delivery: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  delivered: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
  cancelled: 'bg-[#EF4444]/20 text-[#F87171] border-[#EF4444]/40',
};

export function OrderStatusBadge({
  status,
  compact = false,
}: {
  status: OrderStatus;
  compact?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full border font-semibold whitespace-nowrap ${
        compact ? 'px-2.5 py-0.5 text-[11px]' : 'px-3 py-1 text-xs'
      } ${ORDER_STATUS_STYLES[status]}`}
    >
      {ORDER_STATUS_SHORT_LABELS[status]}
    </span>
  );
}

export function PaymentMethodBadge({ method }: { method: OrderPaymentMethod | string }) {
  if (method === 'pix') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E5E5E5]">
        <Diamond className="h-3.5 w-3.5 fill-cyan-400 text-cyan-400" />
        Pix
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E5E5E5]">
      <Banknote className="h-3.5 w-3.5 text-[#16C75B]" />
      Dinheiro
    </span>
  );
}

export function ChannelBadge({ channel }: { channel: OrderChannel }) {
  if (channel === 'catalog') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-[#2C2C2C] bg-[#1C1C1C] px-2 py-0.5 text-[11px] font-medium text-[#D4D4D4]">
        <Globe className="h-3 w-3 text-[#FFC800]" />
        Catálogo
      </span>
    );
  }
  if (channel === 'whatsapp') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-[#16C75B]/30 bg-[#16C75B]/10 px-2 py-0.5 text-[11px] font-medium text-[#4ADE80]">
        <MessageCircle className="h-3 w-3" />
        WhatsApp
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-2 py-0.5 text-[11px] font-medium text-[#60A5FA]">
      <Store className="h-3 w-3" />
      Manual
    </span>
  );
}

export function ConversationStatusBadge({ status }: { status: ConversationStatus }) {
  if (status === 'bot_active') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#FFC800]/35 bg-[#FFC800]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#FFC800]">
        <Bot className="h-3 w-3" />
        Automático
      </span>
    );
  }
  if (status === 'human_active') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
        <UserCheck className="h-3 w-3" />
        Atendente
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#333] bg-[#222] px-2.5 py-0.5 text-[11px] font-semibold text-[#A5A5A5]">
      <XCircle className="h-3 w-3" />
      Encerrada
    </span>
  );
}
