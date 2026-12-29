import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  Circle,
  Clock,
  Flame,
  Loader2,
  MapPin,
  MinusCircle,
  Package,
  Phone,
  RefreshCw,
  Truck,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { formatBRL } from '../../../utils/currency';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import {
  canTransitionOrderStatus,
  ORDER_STATUS_LABELS,
} from '../../services/adminApiContracts';
import type { AdminOrder, OrderCustomerNotification, OrderStatus, OrderStatusTransitionOptions } from '../../types';
import { formatDateTimeBR, formatPhoneBR, formatTimeBR } from '../../utils/datetime';
import { getOrderNotificationTimeline, getSkipReasonLabel } from '../../utils/orderNotifications';
import { ChannelBadge, OrderStatusBadge, PaymentMethodBadge } from '../../components/ui/AdminBadge';
import { AdminDrawer, ConfirmDialog } from '../../components/ui/AdminModal';

interface OrderDetailDrawerProps {
  order: AdminOrder | null;
  onClose: () => void;
  onFeedback?: (msg: string, isError?: boolean) => void;
}

export function OrderDetailDrawer({ order, onClose, onFeedback }: OrderDetailDrawerProps) {
  const { updateOrderStatus, resendOrderNotification } = useAdminStore();
  const { can } = useAdminAuth();
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [confirmResendNotif, setConfirmResendNotif] = useState<OrderCustomerNotification | null>(
    null
  );

  if (!order) return null;

  const canEdit = can('orders', 'edit');
  const notificationTimeline = getOrderNotificationTimeline(order);

  async function handleTransition(
    next: OrderStatus,
    note?: string,
    options?: OrderStatusTransitionOptions
  ) {
    if (!order || isUpdatingStatus) return;
    setIsUpdatingStatus(true);
    try {
      const res = await updateOrderStatus(order.id, next, note, options);
      onFeedback?.(res.message, !res.ok);
    } finally {
      setIsUpdatingStatus(false);
    }
  }

  async function handleManualResend(notif: OrderCustomerNotification) {
    if (!order || resendingId) return;
    setResendingId(notif.id);
    try {
      const res = await resendOrderNotification(order.id, notif.id);
      onFeedback?.(res.message, !res.ok);
    } finally {
      setResendingId(null);
      setConfirmResendNotif(null);
    }
  }

  const allActionButtons: Array<{
    status: OrderStatus;
    label: string;
    icon: typeof CheckCircle2;
    style: string;
    note?: string;
    options?: OrderStatusTransitionOptions;
  }> = [
    {
      status: 'confirmed',
      label: 'Confirmar Pedido',
      icon: CheckCircle2,
      style: 'bg-[#3B82F6] text-white hover:bg-blue-600',
    },
    {
      status: 'preparing',
      label: 'Iniciar Preparação',
      icon: Flame,
      style: 'bg-[#FFC800] text-[#080808] hover:bg-[#F4B900]',
    },
    {
      status: 'ready',
      label: order.deliveryType === 'delivery' ? 'Pronto • Saiu p/ Entrega' : 'Marcar Pronto (Retirada)',
      icon: order.deliveryType === 'delivery' ? Truck : Package,
      style: 'bg-[#16C75B] text-[#080808] hover:bg-emerald-400',
      note:
        order.deliveryType === 'delivery'
          ? 'Pedido pronto e liberado para entrega'
          : 'Pedido pronto para retirada no balcão',
      options: order.deliveryType === 'delivery' ? { autoDispatchDelivery: true } : undefined,
    },
    {
      status: 'out_for_delivery',
      label: 'Saiu para Entrega',
      icon: Truck,
      style: 'bg-sky-500 text-[#080808] hover:bg-sky-400',
    },
    {
      status: 'delivered',
      label: order.deliveryType === 'pickup' ? 'Confirmar Retirada' : 'Confirmar Entrega',
      icon: CheckCircle2,
      style: 'bg-violet-500 text-white hover:bg-violet-600',
    },
  ];
  const nextActionButtons = allActionButtons.filter((btn) =>
    canTransitionOrderStatus(order.status, btn.status, order.deliveryType)
  );

  const canCancel = canTransitionOrderStatus(order.status, 'cancelled', order.deliveryType);

  return (
    <>
      <AdminDrawer
        open={Boolean(order)}
        onClose={onClose}
        title={`Pedido #${order.orderNumber}`}
        subtitle={`Registrado em ${formatDateTimeBR(order.createdAt)}`}
        footer={
          canEdit ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {nextActionButtons.map((btn) => {
                  const Icon = btn.icon;
                  return (
                    <button
                      key={btn.status}
                      type="button"
                      disabled={isUpdatingStatus}
                      onClick={() => void handleTransition(btn.status, btn.note, btn.options)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition disabled:opacity-60 ${btn.style}`}
                    >
                      {isUpdatingStatus ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Icon className="h-4 w-4" />
                      )}
                      {btn.label}
                    </button>
                  );
                })}
              </div>
              {canCancel && (
                <button
                  type="button"
                  disabled={isUpdatingStatus}
                  onClick={() => {
                    setCancelReason('');
                    setCancelConfirmOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs font-semibold text-[#F87171] transition hover:bg-[#EF4444] hover:text-white disabled:opacity-60"
                >
                  <XCircle className="h-4 w-4" />
                  Cancelar
                </button>
              )}
            </div>
          ) : (
            <p className="text-xs text-[#8E8E8E]">Modo somente visualização para seu perfil.</p>
          )
        }
      >
        <div className="space-y-5">
          {/* Status, canal e pagamento */}
          <div className="flex flex-wrap items-center gap-2">
            <OrderStatusBadge status={order.status} />
            <ChannelBadge channel={order.channel} />
            <span className="rounded-full border border-[#2C2C2C] bg-[#1B1B1B] px-2.5 py-0.5 text-[11px] font-semibold text-[#D4D4D4]">
              {order.deliveryType === 'delivery' ? 'Delivery' : 'Retirada no Balcão'}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                order.paymentStatus === 'paid'
                  ? 'border-[#16C75B]/40 bg-[#16C75B]/15 text-[#22E06B]'
                  : order.paymentStatus === 'refunded'
                    ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#F87171]'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
              }`}
            >
              Pgto: {order.paymentStatus === 'paid' ? 'Pago' : order.paymentStatus === 'refunded' ? 'Estornado' : 'Pendente'}
            </span>
          </div>

          {/* Cliente e Endereço */}
          <div className="rounded-2xl border border-[#242424] bg-[#171717] p-4 space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E8E]">
              Cliente & Entrega
            </p>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-white">{order.customerName}</p>
              <span className="inline-flex items-center gap-1.5 text-xs text-[#D4D4D4]">
                <Phone className="h-3.5 w-3.5 text-[#FFC800]" />
                {formatPhoneBR(order.customerPhone)}
              </span>
            </div>

            {order.deliveryType === 'delivery' ? (
              <div className="flex items-start gap-2 rounded-xl border border-[#262626] bg-[#121212] p-3 text-xs text-[#D4D4D4]">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC800]" />
                <div>
                  <p className="font-semibold text-white">{order.deliveryAddress || 'Não informado'}</p>
                  <p className="mt-0.5 text-[#A5A5A5]">
                    {[order.addressComplement, order.neighborhood].filter(Boolean).join(' • ') ||
                      'Sem complemento'}
                  </p>
                  {order.referencePoint && (
                    <p className="mt-0.5 text-[#8E8E8E]">Ref.: {order.referencePoint}</p>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#A5A5A5]">Cliente retirará no balcão da lanchonete.</p>
            )}

            {order.customerNotes && (
              <div className="rounded-xl border border-[#FFC800]/25 bg-[#FFC800]/[0.07] px-3 py-2 text-xs text-[#FFE070]">
                <strong>Obs. do cliente:</strong> {order.customerNotes}
              </div>
            )}
          </div>

          {/* Itens */}
          <div className="rounded-2xl border border-[#242424] bg-[#171717] p-4">
            <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-[#8E8E8E]">
              Itens do Pedido ({order.items.reduce((acc, i) => acc + i.quantity, 0)})
            </p>
            <div className="divide-y divide-[#242424]">
              {order.items.map((item) => (
                <div key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2 text-sm">
                    <div>
                      <p className="font-semibold text-white">
                        <span className="text-[#FFC800]">{item.quantity}x</span> {item.productName}
                        {item.variantName ? ` (${item.variantName})` : ''}
                      </p>
                      {item.addons.length > 0 && (
                        <ul className="mt-1 space-y-0.5 pl-4 text-xs text-[#A5A5A5]">
                          {item.addons.map((ad) => (
                            <li key={ad.id}>
                              + {ad.quantity}x {ad.addonName} ({formatBRL(ad.totalPrice)})
                            </li>
                          ))}
                        </ul>
                      )}
                      {item.itemNotes && (
                        <p className="mt-1 text-xs text-amber-300">Obs.: {item.itemNotes}</p>
                      )}
                    </div>
                    <span className="shrink-0 font-bold tabular-nums text-white">
                      {formatBRL(item.lineTotal)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Resumo Financeiro */}
            <div className="mt-4 space-y-1.5 border-t border-[#262626] pt-3 text-xs">
              <div className="flex justify-between text-[#A5A5A5]">
                <span>Subtotal</span>
                <span className="tabular-nums text-white">{formatBRL(order.subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#A5A5A5]">
                <span>Taxa de entrega</span>
                <span className="tabular-nums text-white">
                  {order.deliveryFee > 0 ? formatBRL(order.deliveryFee) : 'Grátis'}
                </span>
              </div>
              {order.discount > 0 && (
                <div className="flex justify-between text-[#16C75B]">
                  <span>Descontos</span>
                  <span className="tabular-nums">- {formatBRL(order.discount)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[#262626] pt-2 text-sm font-extrabold">
                <span className="text-white">Total</span>
                <span className="tabular-nums text-[#FFC800]">{formatBRL(order.total)}</span>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[#A5A5A5]">Forma de pagamento</span>
                <div className="flex items-center gap-2">
                  <PaymentMethodBadge method={order.paymentMethod} />
                  {order.changeFor && (
                    <span className="text-[11px] text-[#A5A5A5]">
                      (Troco p/ {formatBRL(order.changeFor)})
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Notificações automáticas ao cliente (WhatsApp) */}
          <div className="rounded-2xl border border-[#242424] bg-[#171717] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#8E8E8E]">
                <Bell className="h-3.5 w-3.5 text-[#FFC800]" />
                Notificações ao cliente
              </p>
              <span className="text-[10px] text-[#7A7A7A]">WhatsApp automático</span>
            </div>

            <ul className="space-y-2">
              {notificationTimeline.map((step) => {
                const n = step.notification;
                const isSent = n?.status === 'sent';
                const isFailed = n?.status === 'failed';
                const isRetryPending =
                  (n?.status === 'pending' || n?.status === 'processing') &&
                  (n.attemptCount > 0 || Boolean(n.lastError));
                const isQueued =
                  (n?.status === 'pending' || n?.status === 'processing') && !isRetryPending;
                const isSkipped = n?.status === 'skipped';

                const canResend =
                  Boolean(n) &&
                  canEdit &&
                  order.status !== 'cancelled' &&
                  (isFailed || isSent || (isSkipped && n?.skipReason === 'expired_stale_notification'));

                return (
                  <li
                    key={step.eventType}
                    className="flex items-start justify-between gap-3 rounded-xl border border-[#232323] bg-[#121212] px-3 py-2.5 text-xs"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="mt-0.5 shrink-0">
                        {isSent && <Check className="h-4 w-4 text-[#22E06B]" />}
                        {(isFailed || isRetryPending) && (
                          <AlertTriangle className="h-4 w-4 text-amber-400" />
                        )}
                        {isQueued && <Clock className="h-4 w-4 text-[#FFC800]" />}
                        {isSkipped && <MinusCircle className="h-4 w-4 text-[#7A7A7A]" />}
                        {!n && <Circle className="h-3.5 w-3.5 text-[#4A4A4A]" />}
                      </span>

                      <div className="min-w-0">
                        <p className="font-semibold text-white">
                          {step.label}
                          <span className="font-normal text-[#A5A5A5]">
                            {' — '}
                            {isSent && n?.sentAt
                              ? `Enviado às ${formatTimeBR(n.sentAt)}`
                              : isFailed
                                ? 'Falha definitiva no envio'
                                : isRetryPending
                                  ? `Falha no envio — Nova tentativa pendente (${n?.attemptCount ?? 1}/${n?.maxAttempts ?? 5})`
                                  : isQueued
                                    ? 'Na fila de envio'
                                    : isSkipped
                                      ? getSkipReasonLabel(n?.skipReason)
                                      : 'Aguardando'}
                          </span>
                        </p>

                        {isSent && (n?.providerDeliveryStatus === 'delivered' || n?.providerDeliveryStatus === 'read') && (
                          <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-[#22E06B]">
                            <CheckCheck className="h-3 w-3" />
                            {n.providerDeliveryStatus === 'read'
                              ? 'Lida no WhatsApp'
                              : 'Entregue no WhatsApp'}
                            {n.resendCount > 0 ? ` • Reenviada ${n.resendCount}x` : ''}
                          </p>
                        )}

                        {(isFailed || isRetryPending) && n?.lastError && (
                          <p className="mt-0.5 truncate text-[10px] text-amber-300/90">
                            Motivo: {n.lastError}
                          </p>
                        )}
                      </div>
                    </div>

                    {canResend && n && (
                      <button
                        type="button"
                        disabled={resendingId === n.id}
                        onClick={() =>
                          isFailed ? void handleManualResend(n) : setConfirmResendNotif(n)
                        }
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#2E2E2E] bg-[#1A1A1A] px-2.5 py-1 text-[11px] font-semibold text-[#D4D4D4] transition hover:border-[#FFC800] hover:text-[#FFC800] disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${resendingId === n.id ? 'animate-spin' : ''}`}
                        />
                        {resendingId === n.id ? 'Enviando...' : 'Reenviar'}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Histórico de status (order_status_history) */}
          <div className="rounded-2xl border border-[#242424] bg-[#171717] p-4">
            <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-[#8E8E8E]">
              Histórico de Alterações
            </p>
            <ol className="space-y-3 border-l border-[#2D2D2D] pl-4">
              {order.history.map((entry) => (
                <li key={entry.id} className="relative text-xs">
                  <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-[#171717] bg-[#FFC800]" />
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white">
                      {ORDER_STATUS_LABELS[entry.newStatus]}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#8E8E8E]">
                      <Clock className="h-3 w-3" />
                      {formatDateTimeBR(entry.createdAt)}
                    </span>
                  </div>
                  {entry.note && <p className="mt-0.5 text-[#BDBDBD]">{entry.note}</p>}
                  <p className="mt-0.5 text-[10px] text-[#7A7A7A]">Por: {entry.changedBy}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </AdminDrawer>

      <ConfirmDialog
        open={cancelConfirmOpen}
        onClose={() => setCancelConfirmOpen(false)}
        onConfirm={() => {
          void handleTransition(
            'cancelled',
            cancelReason.trim() || 'Cancelado pelo operador no painel'
          );
        }}
        title={`Cancelar Pedido #${order.orderNumber}?`}
        description="Esta ação registra o cancelamento no histórico oficial do pedido e não contabiliza o pedido como venda concluída."
        confirmLabel="Confirmar Cancelamento"
        variant="danger"
      >
        <input
          type="text"
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
          placeholder="Motivo do cancelamento (opcional)"
          className="mt-2 w-full rounded-xl border border-[#2E2E2E] bg-[#0D0D0D] px-3 py-2 text-xs text-white placeholder-[#666] focus:border-[#EF4444] focus:outline-none"
        />
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(confirmResendNotif)}
        onClose={() => setConfirmResendNotif(null)}
        onConfirm={() => {
          if (confirmResendNotif) {
            void handleManualResend(confirmResendNotif);
          }
        }}
        title={`Reenviar notificação do Pedido #${order.orderNumber}?`}
        description="Esta mensagem já possui envio anterior registrado. Confirme apenas se for necessário reenviar manualmente ao WhatsApp do cliente — a ação será registrada na auditoria."
        confirmLabel="Confirmar Reenvio"
      />
    </>
  );
}
