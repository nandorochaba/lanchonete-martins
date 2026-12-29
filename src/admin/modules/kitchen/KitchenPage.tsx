import {
  AlertTriangle,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  Loader2,
  Maximize2,
  Minimize2,
  PackageCheck,
  Store,
  Truck,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AdminEmptyState, AdminIntegrationBanner } from '../../components/ui/AdminEmptyState';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import type { AdminOrder, OrderStatus } from '../../types';
import { formatElapsedTimer, formatTimeBR, getElapsedMinutes } from '../../utils/datetime';

const LATE_THRESHOLD_MINUTES = 20;

interface KitchenColumnConfig {
  id: string;
  title: string;
  accent: string;
  statuses: OrderStatus[];
  nextStatus?: OrderStatus;
  actionLabel?: string;
}

const COLUMNS: KitchenColumnConfig[] = [
  {
    id: 'waiting',
    title: 'Aguardando',
    accent: 'border-[#3B82F6]/40 text-[#60A5FA]',
    statuses: ['pending_confirmation', 'confirmed'],
    nextStatus: 'preparing',
    actionLabel: 'Iniciar Preparo',
  },
  {
    id: 'preparing',
    title: 'Em Preparação',
    accent: 'border-[#FFC800]/50 text-[#FFC800]',
    statuses: ['preparing'],
    nextStatus: 'ready',
    actionLabel: 'Marcar Pronto',
  },
  {
    id: 'ready',
    title: 'Prontos',
    accent: 'border-[#16C75B]/45 text-[#22E06B]',
    statuses: ['ready'],
    nextStatus: 'delivered',
    actionLabel: 'Finalizar Pedido',
  },
  {
    id: 'finished',
    title: 'Finalizados',
    accent: 'border-violet-500/40 text-violet-300',
    statuses: ['out_for_delivery', 'delivered'],
  },
];

export function KitchenPage() {
  const { mode, setMode, isLiveAuthenticated, orders, updateOrderStatus, showFloatingToast } =
    useAdminStore();
  const { can } = useAdminAuth();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [busyOrderIds, setBusyOrderIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }

  async function handleKitchenAction(order: AdminOrder, col: KitchenColumnConfig) {
    if (!col.nextStatus || busyOrderIds[order.id]) return;

    setBusyOrderIds((prev) => ({ ...prev, [order.id]: true }));
    try {
      // Correção Problema 2: clique único atômico para pending_confirmation -> confirmed -> preparing
      if (order.status === 'pending_confirmation' && col.nextStatus === 'preparing') {
        const res = await updateOrderStatus(
          order.id,
          'preparing',
          'Preparo iniciado pela cozinha',
          { autoConfirm: true }
        );
        showFloatingToast(res.message, !res.ok, { durationMs: 3500 });
        return;
      }

      // Regra Cenário A (Delivery): "Marcar Pronto" libera automaticamente para entrega (ready -> out_for_delivery)
      // e dispara uma única notificação "Seu pedido saiu para entrega!" sem exigir segundo clique.
      if (col.id === 'preparing' && order.deliveryType === 'delivery') {
        const res = await updateOrderStatus(
          order.id,
          'out_for_delivery',
          'Pedido pronto na cozinha e liberado para entrega',
          { autoDispatchDelivery: true }
        );
        showFloatingToast(res.message, !res.ok, { durationMs: 3500 });
        return;
      }

      // Regra Cenário B (Retirada): mantém status ready e avisa o cliente para retirar no balcão
      if (col.id === 'preparing' && order.deliveryType === 'pickup') {
        const res = await updateOrderStatus(
          order.id,
          'ready',
          'Pedido pronto para retirada no balcão'
        );
        showFloatingToast(res.message, !res.ok, { durationMs: 3500 });
        return;
      }

      const targetStatus: OrderStatus =
        col.id === 'ready' && order.deliveryType === 'delivery'
          ? 'out_for_delivery'
          : col.nextStatus;

      const note =
        targetStatus === 'delivered'
          ? order.deliveryType === 'pickup'
            ? 'Retirada confirmada no balcão'
            : 'Entrega confirmada ao cliente'
          : 'Atualizado pelo painel da cozinha';

      const res = await updateOrderStatus(order.id, targetStatus, note);
      showFloatingToast(res.message, !res.ok, { durationMs: 3500 });
    } finally {
      setBusyOrderIds((prev) => {
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
    }
  }

  async function handleConfirmDelivery(order: AdminOrder) {
    if (order.status !== 'out_for_delivery' || busyOrderIds[order.id]) return;
    setBusyOrderIds((prev) => ({ ...prev, [order.id]: true }));
    try {
      const res = await updateOrderStatus(
        order.id,
        'delivered',
        'Entrega efetivamente concluída ao cliente'
      );
      showFloatingToast(res.message, !res.ok, { durationMs: 3500 });
    } finally {
      setBusyOrderIds((prev) => {
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
    }
  }

  const activeKitchenOrders = useMemo(
    () => orders.filter((o) => o.status !== 'cancelled'),
    [orders]
  );

  const lateCount = useMemo(
    () =>
      activeKitchenOrders.filter(
        (o) =>
          ['confirmed', 'preparing'].includes(o.status) &&
          getElapsedMinutes(o.createdAt, nowMs) >= LATE_THRESHOLD_MINUTES
      ).length,
    [activeKitchenOrders, nowMs]
  );

  return (
    <div className="space-y-4">
      {mode === 'live' && !isLiveAuthenticated && (
        <AdminIntegrationBanner
          isDemo={false}
          title="Entre na sua conta para acompanhar os pedidos na cozinha"
          description="Os novos pedidos aparecem aqui automaticamente assim que confirmados, prontos para o preparo."
          onSwitchDemo={() => setMode('demo')}
        />
      )}

      {/* Barra superior da cozinha */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#262626] bg-[#161616] px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFC800] text-[#080808]">
            <ChefHat className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-extrabold text-white sm:text-lg">
              Painel da Cozinha
            </h2>
            <p className="text-xs text-[#A5A5A5]">
              Ideal para tablet ou tela na cozinha • Aviso de atraso após {LATE_THRESHOLD_MINUTES}{' '}
              min
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {lateCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#EF4444]/50 bg-[#EF4444]/15 px-3 py-2 text-xs font-bold text-[#F87171]">
              <AlertTriangle className="h-4 w-4" />
              {lateCount} {lateCount === 1 ? 'pedido atrasado' : 'pedidos atrasados'}
            </span>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-2 rounded-xl border border-[#2E2E2E] bg-[#1E1E1E] px-3.5 py-2 text-xs font-bold text-white transition hover:border-[#FFC800] hover:text-[#FFC800]"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-4 w-4" />
                Sair Tela Cheia
              </>
            ) : (
              <>
                <Maximize2 className="h-4 w-4" />
                Modo Tela Cheia
              </>
            )}
          </button>
        </div>
      </div>

      {/* 4 Colunas KDS */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const twelveHoursMs = 12 * 60 * 60 * 1000;
          const colOrders = activeKitchenOrders
            .filter((o) => {
              if (!col.statuses.includes(o.status)) return false;
              if (col.id === 'finished') {
                return nowMs - new Date(o.createdAt).getTime() <= twelveHoursMs;
              }
              return true;
            })
            .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

          return (
            <div
              key={col.id}
              className="flex flex-col rounded-2xl border border-[#242424] bg-[#121212]"
            >
              <div
                className={`flex items-center justify-between border-b border-[#222222] px-4 py-3 ${col.accent}`}
              >
                <h3 className="font-display text-sm font-extrabold uppercase tracking-wide">
                  {col.title}
                </h3>
                <span className="rounded-full bg-[#1E1E1E] px-2.5 py-0.5 text-xs font-extrabold text-white">
                  {colOrders.length}
                </span>
              </div>

              <div className="flex-1 space-y-3 p-3">
                {colOrders.length === 0 ? (
                  <AdminEmptyState
                    title="Fila vazia"
                    description={`Nenhum pedido em "${col.title}".`}
                  />
                ) : (
                  colOrders.map((order) => {
                    const elapsedMin = getElapsedMinutes(order.createdAt, nowMs);
                    const isLate =
                      ['confirmed', 'preparing'].includes(order.status) &&
                      elapsedMin >= LATE_THRESHOLD_MINUTES;

                    return (
                      <article
                        key={order.id}
                        className={`rounded-2xl border p-4 transition ${
                          isLate
                            ? 'border-[#EF4444] bg-[#1E1212] shadow-lg shadow-[#EF4444]/10'
                            : 'border-[#2A2A2A] bg-[#181818]'
                        }`}
                      >
                        {/* Topo do ticket */}
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-display text-xl font-black text-white">
                                #{order.orderNumber}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                                  order.deliveryType === 'delivery'
                                    ? 'bg-[#FFC800]/15 text-[#FFC800]'
                                    : 'bg-sky-500/15 text-sky-300'
                                }`}
                              >
                                {order.deliveryType === 'delivery' ? (
                                  <>
                                    <Truck className="h-3 w-3" /> Delivery
                                  </>
                                ) : (
                                  <>
                                    <Store className="h-3 w-3" /> Retirada
                                  </>
                                )}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs font-medium text-[#A5A5A5]">
                              {order.customerName} • Entrada {formatTimeBR(order.createdAt)}
                            </p>
                          </div>

                          <div
                            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-extrabold tabular-nums ${
                              isLate
                                ? 'bg-[#EF4444] text-white'
                                : col.id === 'finished'
                                  ? 'border border-violet-500/30 bg-violet-500/10 text-violet-300'
                                  : 'border border-[#2E2E2E] bg-[#111111] text-[#FFC800]'
                            }`}
                          >
                            <Clock className="h-3.5 w-3.5" />
                            {col.id === 'finished'
                              ? formatTimeBR(order.updatedAt)
                              : formatElapsedTimer(order.createdAt, nowMs)}
                          </div>
                        </div>

                        {isLate && (
                          <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#F87171]">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Atenção: pedido acima de {LATE_THRESHOLD_MINUTES} min!
                          </p>
                        )}

                        {/* Itens grandes e legíveis */}
                        <ul className="mt-3 space-y-2 border-t border-[#262626] pt-3">
                          {order.items.map((item) => (
                            <li key={item.id} className="text-sm">
                              <p className="font-bold text-white">
                                <span className="mr-1.5 inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-[#FFC800] px-1 text-xs font-black text-[#080808]">
                                  {item.quantity}x
                                </span>
                                {item.productName}
                                {item.variantName ? ` (${item.variantName})` : ''}
                              </p>
                              {item.addons.length > 0 && (
                                <p className="mt-0.5 pl-8 text-xs text-[#CFCFCF]">
                                  + {item.addons.map((a) => `${a.quantity}x ${a.addonName}`).join(', ')}
                                </p>
                              )}
                              {item.itemNotes && (
                                <p className="mt-1 rounded-lg bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300">
                                  Obs.: {item.itemNotes}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>

                        {order.customerNotes && (
                          <div className="mt-3 rounded-xl border border-[#FFC800]/30 bg-[#FFC800]/10 px-3 py-2 text-xs font-semibold text-[#FFE070]">
                            OBS GERAL: {order.customerNotes}
                          </div>
                        )}

                        {/* Distinção clara na coluna Finalizados entre Em Entrega vs Entregue */}
                        {col.id === 'finished' && (
                          <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#262626] pt-2.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                order.status === 'out_for_delivery'
                                  ? 'border border-sky-500/40 bg-sky-500/15 text-sky-300'
                                  : 'border border-[#16C75B]/40 bg-[#16C75B]/15 text-[#22E06B]'
                              }`}
                            >
                              {order.status === 'out_for_delivery' ? (
                                <>
                                  <Truck className="h-3 w-3" /> Em Entrega (aguardando confirmação)
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="h-3 w-3" />{' '}
                                  {order.deliveryType === 'pickup' ? 'Retirado' : 'Entregue'}
                                </>
                              )}
                            </span>
                          </div>
                        )}

                        {col.id === 'finished' &&
                          order.status === 'out_for_delivery' &&
                          can('orders', 'edit') && (
                            <button
                              type="button"
                              disabled={Boolean(busyOrderIds[order.id])}
                              onClick={() => void handleConfirmDelivery(order)}
                              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-500 py-2.5 text-xs font-extrabold text-white transition hover:bg-violet-600 active:scale-[0.98] disabled:opacity-60"
                            >
                              {busyOrderIds[order.id] ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <CheckCircle2 className="h-4 w-4" />
                              )}
                              {busyOrderIds[order.id]
                                ? 'Confirmando...'
                                : 'Confirmar Entrega Concluída'}
                            </button>
                          )}

                        {/* Botão grande tátil */}
                        {col.actionLabel && can('kitchen', 'edit') && (
                          <div className="mt-4 space-y-1.5">
                            <button
                              type="button"
                              disabled={Boolean(busyOrderIds[order.id])}
                              onClick={() => void handleKitchenAction(order, col)}
                              className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-extrabold transition active:scale-[0.98] disabled:opacity-60 ${
                                col.id === 'waiting'
                                  ? 'bg-[#FFC800] text-[#080808] hover:bg-[#F4B900]'
                                  : col.id === 'preparing'
                                    ? 'bg-[#16C75B] text-[#052911] hover:bg-emerald-400'
                                    : 'bg-violet-500 text-white hover:bg-violet-600'
                              }`}
                            >
                              {busyOrderIds[order.id] ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <>
                                  {col.id === 'waiting' && <Flame className="h-4 w-4" />}
                                  {col.id === 'preparing' &&
                                    (order.deliveryType === 'delivery' ? (
                                      <Truck className="h-4 w-4" />
                                    ) : (
                                      <PackageCheck className="h-4 w-4" />
                                    ))}
                                  {col.id === 'ready' && <CheckCircle2 className="h-4 w-4" />}
                                </>
                              )}
                              {busyOrderIds[order.id]
                                ? 'Salvando...'
                                : col.id === 'preparing'
                                  ? order.deliveryType === 'delivery'
                                    ? 'Pronto • Saiu p/ Entrega'
                                    : 'Marcar Pronto (Retirada)'
                                  : col.id === 'ready'
                                    ? order.deliveryType === 'delivery'
                                      ? 'Liberar p/ Entrega'
                                      : 'Confirmar Retirada'
                                    : col.actionLabel}
                            </button>
                            {col.id === 'preparing' && (
                              <p className="text-center text-[10px] text-[#8E8E8E]">
                                {order.deliveryType === 'delivery'
                                  ? 'Libera ao entregador e avisa o cliente no WhatsApp'
                                  : 'Avisa o cliente que já pode retirar no balcão'}
                              </p>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
