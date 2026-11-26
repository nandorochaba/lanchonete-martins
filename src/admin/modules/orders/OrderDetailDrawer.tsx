import {
  CheckCircle2,
  Clock,
  Flame,
  MapPin,
  Package,
  Phone,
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
import type { AdminOrder, OrderStatus } from '../../types';
import { formatDateTimeBR, formatPhoneBR } from '../../utils/datetime';
import { ChannelBadge, OrderStatusBadge, PaymentMethodBadge } from '../../components/ui/AdminBadge';
import { AdminDrawer, ConfirmDialog } from '../../components/ui/AdminModal';

interface OrderDetailDrawerProps {
  order: AdminOrder | null;
  onClose: () => void;
  onFeedback?: (msg: string, isError?: boolean) => void;
}

export function OrderDetailDrawer({ order, onClose, onFeedback }: OrderDetailDrawerProps) {
  const { updateOrderStatus } = useAdminStore();
  const { can } = useAdminAuth();
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  if (!order) return null;

  const canEdit = can('orders', 'edit');

  function handleTransition(next: OrderStatus, note?: string) {
    if (!order) return;
    const res = updateOrderStatus(order.id, next, note);
    onFeedback?.(res.message, !res.ok);
  }

  const allActionButtons: Array<{
    status: OrderStatus;
    label: string;
    icon: typeof CheckCircle2;
    style: string;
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
      label: 'Marcar como Pronto',
      icon: Package,
      style: 'bg-[#16C75B] text-[#080808] hover:bg-emerald-400',
    },
    {
      status: 'out_for_delivery',
      label: 'Saiu para Entrega',
      icon: Truck,
      style: 'bg-sky-500 text-[#080808] hover:bg-sky-400',
    },
    {
      status: 'delivered',
      label: order.deliveryType === 'pickup' ? 'Marcar Retirado' : 'Marcar Entregue',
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
                      onClick={() => handleTransition(btn.status)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${btn.style}`}
                    >
                      <Icon className="h-4 w-4" />
                      {btn.label}
                    </button>
                  );
                })}
              </div>
              {canCancel && (
                <button
                  type="button"
                  onClick={() => {
                    setCancelReason('');
                    setCancelConfirmOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs font-semibold text-[#F87171] transition hover:bg-[#EF4444] hover:text-white"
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
        onConfirm={() =>
          handleTransition('cancelled', cancelReason.trim() || 'Cancelado pelo operador no painel')
        }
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
    </>
  );
}
