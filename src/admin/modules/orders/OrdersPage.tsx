import {
  BellRing,
  Eye,
  Filter,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { formatBRL, roundMoney } from '../../../utils/currency';
import {
  ChannelBadge,
  OrderStatusBadge,
  PaymentMethodBadge,
} from '../../components/ui/AdminBadge';
import {
  AdminEmptyState,
  AdminIntegrationBanner,
} from '../../components/ui/AdminEmptyState';
import { AdminModal } from '../../components/ui/AdminModal';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import { ORDER_STATUS_LABELS } from '../../services/adminApiContracts';
import type {
  AdminOrder,
  ManualOrderDraft,
  OrderChannel,
  OrderPaymentMethod,
  OrderStatus,
} from '../../types';
import { formatDateTimeBR, formatTimeBR } from '../../utils/datetime';
import { OrderDetailDrawer } from './OrderDetailDrawer';

const ALL_STATUSES: Array<{ value: OrderStatus | 'all'; label: string }> = [
  { value: 'all', label: 'Todos' },
  { value: 'pending_confirmation', label: 'Pendentes' },
  { value: 'confirmed', label: 'Confirmados' },
  { value: 'preparing', label: 'Em Preparação' },
  { value: 'ready', label: 'Prontos' },
  { value: 'out_for_delivery', label: 'Em Entrega' },
  { value: 'delivered', label: 'Concluídos' },
  { value: 'cancelled', label: 'Cancelados' },
];

const EMPTY_DRAFT: ManualOrderDraft = {
  customerName: '',
  customerPhone: '',
  deliveryType: 'delivery',
  deliveryAddress: '',
  addressComplement: '',
  neighborhood: '',
  referencePoint: '',
  paymentMethod: 'pix',
  changeFor: '',
  customerNotes: '',
  items: [],
};

export function OrdersPage() {
  const {
    mode,
    setMode,
    isLiveAuthenticated,
    orders,
    products,
    storeSettings,
    soundAlertsEnabled,
    setSoundAlertsEnabled,
    createManualOrder,
    simulateIncomingOrder,
  } = useAdminStore();
  const { can } = useAdminAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'all'>('all');
  const [paymentFilter, setPaymentFilter] = useState<OrderPaymentMethod | 'all'>('all');
  const [channelFilter, setChannelFilter] = useState<OrderChannel | 'all'>('all');
  const [periodFilter, setPeriodFilter] = useState<'today' | '7d' | '30d' | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  // Modal de Novo Pedido Manual
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [draft, setDraft] = useState<ManualOrderDraft>(EMPTY_DRAFT);
  const [pickProductId, setPickProductId] = useState('');
  const [pickQty, setPickQty] = useState(1);

  useEffect(() => {
    if (searchParams.get('novo') === '1') {
      setNewOrderOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const showFeedback = (text: string, isError = false) => {
    setFeedback({ text, isError });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();

    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (paymentFilter !== 'all' && o.paymentMethod !== paymentFilter) return false;
      if (channelFilter !== 'all' && o.channel !== channelFilter) return false;

      if (periodFilter !== 'all') {
        const ageDays = (now - new Date(o.createdAt).getTime()) / 86_400_000;
        if (periodFilter === 'today' && ageDays > 1) return false;
        if (periodFilter === '7d' && ageDays > 7) return false;
        if (periodFilter === '30d' && ageDays > 30) return false;
      }

      if (q) {
        const codeMatch = `#${o.orderNumber}`.includes(q) || String(o.orderNumber).includes(q);
        const custMatch =
          o.customerName.toLowerCase().includes(q) || o.customerPhone.includes(q.replace(/\D/g, ''));
        if (!codeMatch && !custMatch) return false;
      }

      return true;
    });
  }, [orders, statusFilter, paymentFilter, channelFilter, periodFilter, searchQuery]);

  const selectedOrder: AdminOrder | null = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId]
  );

  const availableProducts = useMemo(
    () => products.filter((p) => p.isAvailable && p.isActive),
    [products]
  );

  function addItemToDraft() {
    const prod = availableProducts.find((p) => p.id === pickProductId);
    if (!prod) return;
    const defaultVariant = prod.variants.find((v) => v.isAvailable);
    const unitPrice = defaultVariant ? defaultVariant.price : Number(prod.basePrice ?? 0);

    setDraft((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          productId: prod.id,
          variantId: defaultVariant?.id ?? null,
          productName: prod.name,
          variantName: defaultVariant?.name ?? null,
          quantity: Math.max(1, pickQty),
          unitPrice,
          notes: '',
        },
      ],
    }));
    setPickQty(1);
  }

  const draftSubtotal = roundMoney(
    draft.items.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0)
  );
  const draftFee = draft.deliveryType === 'delivery' ? storeSettings.deliveryFee : 0;
  const draftTotal = roundMoney(draftSubtotal + draftFee);

  function handleCreateOrder() {
    const res = createManualOrder(draft);
    showFeedback(res.message, !res.ok);
    if (res.ok) {
      setDraft(EMPTY_DRAFT);
      setNewOrderOpen(false);
    }
  }

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          role="status"
          className={`animate-slide-up rounded-2xl border px-4 py-3 text-xs font-semibold ${
            feedback.isError
              ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-red-200'
              : 'border-[#16C75B]/40 bg-[#16C75B]/15 text-emerald-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {mode === 'live' && !isLiveAuthenticated && (
        <AdminIntegrationBanner
          isDemo={false}
          title="Entre na sua conta para acompanhar os pedidos"
          description="Faça login com seu e-mail e senha da lanchonete para receber, confirmar e atualizar pedidos em tempo real."
          onSwitchDemo={() => setMode('demo')}
        />
      )}

      {/* Cabeçalho e ações */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-white">Gestão de Pedidos</h2>
          <p className="text-xs text-[#9C9C9C]">
            {filteredOrders.length} {filteredOrders.length === 1 ? 'pedido encontrado' : 'pedidos encontrados'} •
            Pedidos do cardápio online, WhatsApp e balcão em um só lugar
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundAlertsEnabled(!soundAlertsEnabled)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#2A2A2A] bg-[#161616] px-3 py-2 text-xs font-semibold text-[#D4D4D4] transition hover:border-[#FFC800]/50 hover:text-white"
          >
            {soundAlertsEnabled ? (
              <Volume2 className="h-4 w-4 text-[#FFC800]" />
            ) : (
              <VolumeX className="h-4 w-4 text-[#7A7A7A]" />
            )}
            Som {soundAlertsEnabled ? 'Ativo' : 'Mudo'}
          </button>

          {mode === 'demo' && (
            <button
              type="button"
              onClick={() => {
                simulateIncomingOrder();
                showFeedback('Novo pedido simulado recebido com alerta sonoro e notificação!');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#FFC800]/40 bg-[#FFC800]/10 px-3 py-2 text-xs font-bold text-[#FFC800] transition hover:bg-[#FFC800]/20"
            >
              <BellRing className="h-4 w-4" />
              Simular Novo Pedido
            </button>
          )}

          {can('orders', 'create') && (
            <button
              type="button"
              onClick={() => setNewOrderOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-4 py-2 text-xs font-extrabold text-[#080808] transition hover:bg-[#F4B900]"
            >
              <Plus className="h-4 w-4" />
              Novo Pedido Manual
            </button>
          )}
        </div>
      </div>

      {/* Pílulas de Status */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {ALL_STATUSES.map((st) => {
          const count =
            st.value === 'all'
              ? orders.length
              : orders.filter((o) => o.status === st.value).length;
          const active = statusFilter === st.value;
          return (
            <button
              key={st.value}
              type="button"
              onClick={() => setStatusFilter(st.value)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? 'border-[#FFC800] bg-[#FFC800] font-bold text-[#080808]'
                  : 'border-[#262626] bg-[#161616] text-[#BDBDBD] hover:border-[#3A3A3A] hover:text-white'
              }`}
            >
              <span>{st.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                  active ? 'bg-[#080808] text-[#FFC800]' : 'bg-[#242424] text-[#A5A5A5]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Barra de Busca e Filtros */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#242424] bg-[#161616] p-3.5 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A7A7A]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por #pedido, cliente ou telefone..."
            className="w-full rounded-xl border border-[#2B2B2B] bg-[#0F0F0F] py-2 pl-9 pr-3 text-xs text-white placeholder-[#666] focus:border-[#FFC800] focus:outline-none"
          />
        </div>

        <select
          aria-label="Filtrar por período"
          value={periodFilter}
          onChange={(e) => setPeriodFilter(e.target.value as typeof periodFilter)}
          className="rounded-xl border border-[#2B2B2B] bg-[#0F0F0F] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
        >
          <option value="all">Período: Todos</option>
          <option value="today">Hoje (24h)</option>
          <option value="7d">Últimos 7 dias</option>
          <option value="30d">Últimos 30 dias</option>
        </select>

        <select
          aria-label="Filtrar por pagamento"
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value as typeof paymentFilter)}
          className="rounded-xl border border-[#2B2B2B] bg-[#0F0F0F] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
        >
          <option value="all">Pagamento: Todos</option>
          <option value="pix">Pix</option>
          <option value="cash">Dinheiro</option>
        </select>

        <select
          aria-label="Filtrar por canal"
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value as typeof channelFilter)}
          className="rounded-xl border border-[#2B2B2B] bg-[#0F0F0F] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
        >
          <option value="all">Canal: Todos</option>
          <option value="catalog">Catálogo Online</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="manual">Pedido Manual</option>
        </select>
      </div>

      {/* Lista / Tabela de Pedidos */}
      {filteredOrders.length === 0 ? (
        <AdminEmptyState
          title="Nenhum pedido corresponde aos filtros"
          description="Ajuste os filtros aplicados ou aguarde novos pedidos chegarem pelo catálogo online ou WhatsApp."
          icon={<Filter className="h-6 w-6" />}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#262626] bg-[#161616]">
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#242424] bg-[#121212] text-[11px] font-semibold text-[#8E8E8E]">
                  <th className="px-4 py-3">#Pedido</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Canal</th>
                  <th className="px-4 py-3">Itens</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Pagamento</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Horário</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#202020]">
                {filteredOrders.map((order) => (
                  <tr
                    key={order.id}
                    onClick={() => setSelectedOrderId(order.id)}
                    className={`cursor-pointer transition hover:bg-[#1E1E1E] ${
                      order.status === 'pending_confirmation' ? 'bg-[#FFC800]/[0.03]' : ''
                    }`}
                  >
                    <td className="px-4 py-3 font-extrabold tabular-nums text-white">
                      #{order.orderNumber}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-white">{order.customerName}</p>
                      <p className="text-[11px] text-[#8E8E8E]">
                        {order.deliveryType === 'delivery'
                          ? order.neighborhood || 'Delivery'
                          : 'Retirada no balcão'}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <ChannelBadge channel={order.channel} />
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-3 text-[#CFCFCF]">
                      {order.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}
                    </td>
                    <td className="px-4 py-3 font-bold tabular-nums text-[#FFC800]">
                      {formatBRL(order.total)}
                    </td>
                    <td className="px-4 py-3">
                      <PaymentMethodBadge method={order.paymentMethod} />
                    </td>
                    <td className="px-4 py-3">
                      <OrderStatusBadge status={order.status} compact />
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#A5A5A5]">
                      {formatDateTimeBR(order.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedOrderId(order.id);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#2F2F2F] bg-[#1E1E1E] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:border-[#FFC800] hover:text-[#FFC800]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Detalhes
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="divide-y divide-[#222222] md:hidden">
            {filteredOrders.map((order) => (
              <button
                key={order.id}
                type="button"
                onClick={() => setSelectedOrderId(order.id)}
                className="flex w-full flex-col gap-2 p-4 text-left transition hover:bg-[#1D1D1D]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-extrabold text-white">
                    #{order.orderNumber} • {order.customerName}
                  </span>
                  <OrderStatusBadge status={order.status} compact />
                </div>
                <p className="truncate text-xs text-[#A5A5A5]">
                  {order.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}
                </p>
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <ChannelBadge channel={order.channel} />
                    <PaymentMethodBadge method={order.paymentMethod} />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#FFC800]">{formatBRL(order.total)}</span>
                    <span className="text-[#8E8E8E]">{formatTimeBR(order.createdAt)}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Drawer de Detalhes */}
      <OrderDetailDrawer
        order={selectedOrder}
        onClose={() => setSelectedOrderId(null)}
        onFeedback={showFeedback}
      />

      {/* Modal de Novo Pedido Manual */}
      <AdminModal
        open={newOrderOpen}
        onClose={() => setNewOrderOpen(false)}
        title="Registrar Pedido Manual"
        subtitle="Calculado automaticamente com os preços atuais do seu cardápio."
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setNewOrderOpen(false)}
              className="rounded-xl border border-[#2E2E2E] bg-[#1A1A1A] px-4 py-2 text-xs font-semibold text-[#D4D4D4] hover:text-white"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleCreateOrder}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-5 py-2 text-xs font-extrabold text-[#080808] hover:bg-[#F4B900]"
            >
              <ShoppingCart className="h-4 w-4" />
              Salvar Pedido ({formatBRL(draftTotal)})
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                Nome do cliente *
              </label>
              <input
                type="text"
                value={draft.customerName}
                onChange={(e) => setDraft({ ...draft, customerName: e.target.value })}
                placeholder="Ex: João Silva"
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                WhatsApp / Telefone *
              </label>
              <input
                type="text"
                value={draft.customerPhone}
                onChange={(e) => setDraft({ ...draft, customerPhone: e.target.value })}
                placeholder="(34) 99999-9999"
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Modalidade</label>
              <select
                value={draft.deliveryType}
                onChange={(e) =>
                  setDraft({ ...draft, deliveryType: e.target.value as 'delivery' | 'pickup' })
                }
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
              >
                <option value="delivery">Delivery ({formatBRL(storeSettings.deliveryFee)})</option>
                <option value="pickup">Retirada no Balcão (Grátis)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Pagamento</label>
              <select
                value={draft.paymentMethod}
                onChange={(e) =>
                  setDraft({ ...draft, paymentMethod: e.target.value as OrderPaymentMethod })
                }
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
              >
                <option value="pix">Pix</option>
                <option value="cash">Dinheiro</option>
              </select>
            </div>
            {draft.paymentMethod === 'cash' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                  Troco para (R$)
                </label>
                <input
                  type="text"
                  value={draft.changeFor}
                  onChange={(e) => setDraft({ ...draft, changeFor: e.target.value })}
                  placeholder="Ex: 50,00"
                  className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
                />
              </div>
            )}
          </div>

          {draft.deliveryType === 'delivery' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                  Endereço *
                </label>
                <input
                  type="text"
                  value={draft.deliveryAddress}
                  onChange={(e) => setDraft({ ...draft, deliveryAddress: e.target.value })}
                  placeholder="Rua e número"
                  className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Bairro</label>
                <input
                  type="text"
                  value={draft.neighborhood}
                  onChange={(e) => setDraft({ ...draft, neighborhood: e.target.value })}
                  placeholder="Centro"
                  className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Adicionar itens */}
          <div className="rounded-xl border border-[#262626] bg-[#101010] p-3.5 space-y-3">
            <p className="text-xs font-bold text-white">Adicionar itens do cardápio</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={pickProductId}
                onChange={(e) => setPickProductId(e.target.value)}
                className="flex-1 rounded-xl border border-[#2B2B2B] bg-[#161616] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
              >
                <option value="">Selecione um produto disponível...</option>
                {availableProducts.map((p) => {
                  const price =
                    p.variants.length > 0
                      ? Math.min(...p.variants.map((v) => v.price))
                      : Number(p.basePrice ?? 0);
                  return (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatBRL(price)}
                    </option>
                  );
                })}
              </select>
              <input
                type="number"
                min={1}
                max={30}
                value={pickQty}
                onChange={(e) => setPickQty(Number(e.target.value) || 1)}
                className="w-20 rounded-xl border border-[#2B2B2B] bg-[#161616] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
              />
              <button
                type="button"
                onClick={addItemToDraft}
                disabled={!pickProductId}
                className="rounded-xl bg-[#FFC800] px-4 py-2 text-xs font-bold text-[#080808] hover:bg-[#F4B900] disabled:opacity-40"
              >
                Adicionar
              </button>
            </div>

            {draft.items.length > 0 && (
              <ul className="divide-y divide-[#222] text-xs">
                {draft.items.map((item, idx) => (
                  <li key={`${item.productId}-${idx}`} className="flex items-center justify-between py-2">
                    <span className="text-white">
                      <strong className="text-[#FFC800]">{item.quantity}x</strong> {item.productName}
                      {item.variantName ? ` (${item.variantName})` : ''}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="font-bold tabular-nums">
                        {formatBRL(item.unitPrice * item.quantity)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            items: prev.items.filter((_, i) => i !== idx),
                          }))
                        }
                        className="text-[#F87171] hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Observações</label>
            <input
              type="text"
              value={draft.customerNotes}
              onChange={(e) => setDraft({ ...draft, customerNotes: e.target.value })}
              placeholder="Ex: Sem cebola, enviar sachês..."
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
            />
          </div>

          <p className="text-[11px] text-[#8E8E8E]">
            O pedido entra como <strong>{ORDER_STATUS_LABELS.confirmed}</strong> e segue direto
            para a fila da cozinha.
          </p>
        </div>
      </AdminModal>
    </div>
  );
}
