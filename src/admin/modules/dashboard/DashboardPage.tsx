import {
  ArrowRight,
  BarChart3,
  Boxes,
  Clock,
  Globe,
  MessageCircle,
  Power,
  ShoppingBag,
  ShoppingCart,
  Star,
  Store,
  TrendingDown,
  TrendingUp,
  Trophy,
  UtensilsCrossed,
  Zap,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { formatBRL, roundMoney } from '../../../utils/currency';
import { SalesAreaChart } from '../../components/charts/SalesAreaChart';
import { SparklineChart } from '../../components/charts/SparklineChart';
import { OrderStatusBadge, PaymentMethodBadge } from '../../components/ui/AdminBadge';
import {
  AdminConnectionError,
  AdminEmptyState,
  AdminIntegrationBanner,
  AdminSkeletonCards,
} from '../../components/ui/AdminEmptyState';
import { ConfirmDialog } from '../../components/ui/AdminModal';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import type { AdminOrder } from '../../types';
import { formatTimeBR, getOperationalClock } from '../../utils/datetime';
import { OrderDetailDrawer } from '../orders/OrderDetailDrawer';

type ChartRange = 7 | 30 | 90;

export function DashboardPage() {
  const {
    mode,
    setMode,
    isLiveAuthenticated,
    isLoadingData,
    loadError,
    connection,
    orders,
    salesSeries90d,
    products,
    storeSettings,
    toggleStoreOpen,
    refreshAll,
  } = useAdminStore();
  const { can } = useAdminAuth();
  const navigate = useNavigate();

  const [chartRange, setChartRange] = useState<ChartRange>(7);
  const [storeConfirmOpen, setStoreConfirmOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [toastBanner, setToastBanner] = useState<{ text: string; isError?: boolean } | null>(null);

  const showFeedback = (text: string, isError = false) => {
    setToastBanner({ text, isError });
    window.setTimeout(() => setToastBanner(null), 4000);
  };

  // Indicadores calculados a partir dos dados ativos do modo selecionado (zero números hardcoded em Live!)
  const metrics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'cancelled');
    const todayIso = getOperationalClock().dateIso;
    const todaySeries = salesSeries90d[salesSeries90d.length - 1];
    const yesterdaySeries = salesSeries90d[salesSeries90d.length - 2];

    const todayOrders = validOrders.filter((o) => o.createdAt.slice(0, 10) === todayIso);
    const revenueToday =
      mode === 'demo' && todaySeries
        ? todaySeries.revenue
        : roundMoney(todayOrders.reduce((acc, o) => acc + o.total, 0));

    const ordersCountToday =
      mode === 'demo' && todaySeries ? todaySeries.orders : todayOrders.length;

    const ticketToday =
      ordersCountToday > 0 ? roundMoney(revenueToday / ordersCountToday) : 0;

    const revenueYesterday = yesterdaySeries?.revenue ?? 0;
    const ordersYesterday = yesterdaySeries?.orders ?? 0;
    const ticketYesterday =
      ordersYesterday > 0 ? roundMoney(revenueYesterday / ordersYesterday) : 0;

    const pctDiff = (curr: number, prev: number): number | null => {
      if (prev <= 0) return null;
      return Math.round(((curr - prev) / prev) * 100);
    };

    // Ranking de produtos mais vendidos
    const soldMap = new Map<
      string,
      { name: string; count: number; revenue: number; image: string }
    >();
    for (const order of validOrders) {
      for (const item of order.items) {
        const key = item.productId ?? item.productName;
        const prod = products.find((p) => p.id === item.productId || p.name === item.productName);
        const existing = soldMap.get(key) ?? {
          name: item.productName,
          count: 0,
          revenue: 0,
          image: prod?.imageUrl ?? '/images/products/hamburguer-martins-classico.webp',
        };
        existing.count += item.quantity;
        existing.revenue = roundMoney(existing.revenue + item.lineTotal);
        soldMap.set(key, existing);
      }
    }

    const topProducts = Array.from(soldMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);

    const last7Rev = salesSeries90d.slice(-7).map((d) => d.revenue);
    const last7Ord = salesSeries90d.slice(-7).map((d) => d.orders);
    const last7Ticket = salesSeries90d
      .slice(-7)
      .map((d) => (d.orders > 0 ? roundMoney(d.revenue / d.orders) : 0));

    return {
      revenueToday,
      ordersCountToday,
      ticketToday,
      revDelta: pctDiff(revenueToday, revenueYesterday),
      ordDelta: pctDiff(ordersCountToday, ordersYesterday),
      ticketDelta: pctDiff(ticketToday, ticketYesterday),
      topProducts,
      topProduct: topProducts[0] ?? null,
      last7Rev,
      last7Ord,
      last7Ticket,
    };
  }, [orders, salesSeries90d, products, mode]);

  const chartData = useMemo(
    () => salesSeries90d.slice(-chartRange),
    [salesSeries90d, chartRange]
  );

  const recentOrders = useMemo(() => orders.slice(0, 5), [orders]);

  const todaySchedules = useMemo(() => {
    const weekday = getOperationalClock().weekday;
    const row = storeSettings.businessHours.find((h) => h.weekday === weekday);
    if (!row) {
      return { store: '18:00 às 23:00', delivery: '18:00 às 23:00', hasDifferentDelivery: false };
    }
    if (row.isClosed) {
      return { store: 'Fechada hoje', delivery: 'Fechada hoje', hasDifferentDelivery: false };
    }
    const storeOpen = row.opensAt ?? '18:00';
    const storeClose = row.closesAt ?? '23:00';
    const delivOpen = row.deliveryOpensAt ?? storeOpen;
    const delivClose = row.deliveryClosesAt ?? storeClose;
    return {
      store: `${storeOpen} às ${storeClose}`,
      delivery: `${delivOpen} às ${delivClose}`,
      hasDifferentDelivery: delivOpen !== storeOpen || delivClose !== storeClose,
    };
  }, [storeSettings.businessHours]);

  const maxTopCount = Math.max(...metrics.topProducts.map((p) => p.count), 1);

  if (loadError && mode === 'live' && !connection.apiOnline) {
    return <AdminConnectionError message={loadError} onRetry={() => void refreshAll()} />;
  }

  return (
    <div className="space-y-5">
      {toastBanner && (
        <div
          role="status"
          className={`animate-slide-up rounded-2xl border px-4 py-3 text-xs font-semibold ${
            toastBanner.isError
              ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-red-200'
              : 'border-[#16C75B]/40 bg-[#16C75B]/15 text-emerald-200'
          }`}
        >
          {toastBanner.text}
        </div>
      )}

      {mode === 'live' && !isLiveAuthenticated && (
        <AdminIntegrationBanner
          isDemo={false}
          title="Entre com sua conta para acompanhar os pedidos da loja"
          description={`Cardápio carregado com ${products.length} itens e loja atualmente ${storeSettings.isOpen ? 'aberta' : 'fechada'}. Faça login com seu e-mail e senha para ver vendas e gerenciar pedidos.`}
          onSwitchDemo={() => setMode('demo')}
        />
      )}

      {/* Linha 1: 4 KPI Cards (Fiel à imagem de referência) */}
      {isLoadingData && mode === 'live' && products.length === 0 ? (
        <AdminSkeletonCards count={4} />
      ) : (
        <section
          aria-label="Indicadores principais do dia"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {/* Card 1: Vendas Hoje */}
          <div className="relative overflow-hidden rounded-2xl border border-[#262626] bg-[#161616] p-4 transition hover:border-[#333333]">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FFC800] text-[#080808] shadow-md shadow-[#FFC800]/20">
                <ShoppingCart className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1 pr-14">
                <p className="text-xs font-medium text-[#A5A5A5]">Vendas Hoje</p>
                <p className="mt-1 whitespace-nowrap font-display text-xl font-extrabold tabular-nums tracking-tight text-white 2xl:text-2xl">
                  {formatBRL(metrics.revenueToday)}
                </p>
                {metrics.revDelta !== null ? (
                  <p
                    className={`mt-1 inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold ${
                      metrics.revDelta >= 0 ? 'text-[#16C75B]' : 'text-[#EF4444]'
                    }`}
                  >
                    {metrics.revDelta >= 0 ? (
                      <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <TrendingDown className="h-3.5 w-3.5 shrink-0" />
                    )}
                    {metrics.revDelta >= 0 ? `+${metrics.revDelta}%` : `${metrics.revDelta}%`}{' '}
                    <span className="font-normal text-[#8E8E8E]">vs ontem</span>
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-[#7A7A7A]">Sem comparativo anterior</p>
                )}
              </div>
            </div>
            <div className="pointer-events-none absolute bottom-2.5 right-3">
              <SparklineChart values={metrics.last7Rev} className="h-10 w-16" />
            </div>
          </div>

          {/* Card 2: Pedidos Hoje */}
          <div className="relative overflow-hidden rounded-2xl border border-[#262626] bg-[#161616] p-4 transition hover:border-[#333333]">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FFC800] text-[#080808] shadow-md shadow-[#FFC800]/20">
                <ShoppingBag className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1 pr-14">
                <p className="text-xs font-medium text-[#A5A5A5]">Pedidos Hoje</p>
                <p className="mt-1 whitespace-nowrap font-display text-xl font-extrabold tabular-nums tracking-tight text-white 2xl:text-2xl">
                  {metrics.ordersCountToday}
                </p>
                {metrics.ordDelta !== null ? (
                  <p
                    className={`mt-1 inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold ${
                      metrics.ordDelta >= 0 ? 'text-[#16C75B]' : 'text-[#EF4444]'
                    }`}
                  >
                    {metrics.ordDelta >= 0 ? (
                      <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <TrendingDown className="h-3.5 w-3.5 shrink-0" />
                    )}
                    {metrics.ordDelta >= 0 ? `+${metrics.ordDelta}%` : `${metrics.ordDelta}%`}{' '}
                    <span className="font-normal text-[#8E8E8E]">vs ontem</span>
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-[#7A7A7A]">Nenhum pedido hoje</p>
                )}
              </div>
            </div>
            <div className="pointer-events-none absolute bottom-2.5 right-3">
              <SparklineChart values={metrics.last7Ord} className="h-10 w-16" />
            </div>
          </div>

          {/* Card 3: Ticket Médio */}
          <div className="relative overflow-hidden rounded-2xl border border-[#262626] bg-[#161616] p-4 transition hover:border-[#333333]">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FFC800] text-[#080808] shadow-md shadow-[#FFC800]/20">
                <BarChart3 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1 pr-14">
                <p className="text-xs font-medium text-[#A5A5A5]">Ticket Médio</p>
                <p className="mt-1 whitespace-nowrap font-display text-xl font-extrabold tabular-nums tracking-tight text-white 2xl:text-2xl">
                  {formatBRL(metrics.ticketToday)}
                </p>
                {metrics.ticketDelta !== null ? (
                  <p
                    className={`mt-1 inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold ${
                      metrics.ticketDelta >= 0 ? 'text-[#16C75B]' : 'text-[#EF4444]'
                    }`}
                  >
                    {metrics.ticketDelta >= 0 ? (
                      <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <TrendingDown className="h-3.5 w-3.5 shrink-0" />
                    )}
                    {metrics.ticketDelta >= 0
                      ? `+${metrics.ticketDelta}%`
                      : `${metrics.ticketDelta}%`}{' '}
                    <span className="font-normal text-[#8E8E8E]">vs ontem</span>
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-[#7A7A7A]">Aguardando vendas</p>
                )}
              </div>
            </div>
            <div className="pointer-events-none absolute bottom-2.5 right-3">
              <SparklineChart values={metrics.last7Ticket} className="h-10 w-16" />
            </div>
          </div>

          {/* Card 4: Produto Mais Vendido */}
          <div className="relative overflow-hidden rounded-2xl border border-[#262626] bg-[#161616] p-4 transition hover:border-[#333333]">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-start gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FFC800] text-[#080808] shadow-md shadow-[#FFC800]/20">
                  <Star className="h-5 w-5 fill-[#080808]" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#A5A5A5]">Produto Mais Vendido</p>
                  {metrics.topProduct ? (
                    <>
                      <p className="mt-1 truncate font-display text-[15px] font-extrabold text-white">
                        {metrics.topProduct.name}
                      </p>
                      <p className="mt-0.5 whitespace-nowrap text-[11px] font-medium text-[#A5A5A5]">
                        <span className="font-bold text-[#FFC800]">
                          {metrics.topProduct.count}
                        </span>{' '}
                        {metrics.topProduct.count === 1 ? 'pedido' : 'pedidos'}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="mt-1 font-display text-sm font-bold text-[#D4D4D4]">
                        Sem vendas ainda
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#7A7A7A]">Ranking oficial vazio</p>
                    </>
                  )}
                </div>
              </div>

              {metrics.topProduct && (
                <img
                  src={metrics.topProduct.image}
                  alt={metrics.topProduct.name}
                  className="h-12 w-12 shrink-0 rounded-xl object-cover ring-1 ring-[#2E2E2E]"
                />
              )}
            </div>
          </div>
        </section>
      )}

      {/* Linha 2: Gráfico Principal (8 cols) + Status da Loja (4 cols) */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Gráfico de Vendas */}
        <div className="rounded-2xl border border-[#262626] bg-[#161616] p-5 xl:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <BarChart3 className="h-5 w-5 text-[#FFC800]" />
              <h2 className="font-display text-base font-bold text-white sm:text-lg">
                Vendas nos Últimos {chartRange} Dias
              </h2>
            </div>

            <div
              className="inline-flex items-center rounded-xl border border-[#282828] bg-[#101010] p-1 text-xs font-semibold"
              role="tablist"
              aria-label="Período do gráfico de vendas"
            >
              {([7, 30, 90] as ChartRange[]).map((range) => (
                <button
                  key={range}
                  type="button"
                  role="tab"
                  aria-selected={chartRange === range}
                  onClick={() => setChartRange(range)}
                  className={`rounded-lg px-3 py-1 transition ${
                    chartRange === range
                      ? 'bg-[#FFC800] font-bold text-[#080808]'
                      : 'text-[#A5A5A5] hover:text-white'
                  }`}
                >
                  {range} dias
                </button>
              ))}
            </div>
          </div>

          <SalesAreaChart data={chartData} height={240} />
        </div>

        {/* Status da Loja */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#262626] bg-[#161616] p-5 xl:col-span-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Store className="h-5 w-5 text-[#FFC800]" />
                <h2 className="font-display text-base font-bold text-white sm:text-lg">
                  Status da Loja
                </h2>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                  storeSettings.isOpen
                    ? 'bg-[#16C75B] text-[#052911]'
                    : storeSettings.manualIsOpen && !storeSettings.withinBusinessHours
                      ? 'bg-[#FFC800]/20 text-[#FFC800] ring-1 ring-[#FFC800]/40'
                      : 'bg-[#EF4444]/20 text-[#F87171] ring-1 ring-[#EF4444]/40'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    storeSettings.isOpen
                      ? 'bg-[#052911]'
                      : storeSettings.manualIsOpen && !storeSettings.withinBusinessHours
                        ? 'bg-[#FFC800]'
                        : 'bg-[#EF4444]'
                  }`}
                />
                {storeSettings.isOpen
                  ? 'Aberta'
                  : storeSettings.manualIsOpen && !storeSettings.withinBusinessHours
                    ? 'Fora do horário'
                    : 'Fechada'}
              </span>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-[#242424] bg-[#121212] p-3.5">
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#A5A5A5]" />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-[#9C9C9C]">Horário da loja hoje:</p>
                <p className="mt-0.5 text-sm font-bold text-white">{todaySchedules.store}</p>
                {todaySchedules.hasDifferentDelivery && (
                  <p className="mt-0.5 text-xs font-semibold text-[#FFC800]">
                    Delivery: {todaySchedules.delivery}
                  </p>
                )}
                <p className="mt-1 text-[11px] text-[#7A7A7A]">
                  Horário de Brasília • Controle manual:{' '}
                  <strong className="text-[#FFC800]">
                    {storeSettings.manualIsOpen ? 'Aberta' : 'Fechada'}
                  </strong>
                </p>
                {storeSettings.isOpen && storeSettings.deliveryOpenNow === false && (
                  <p className="mt-1 text-[11px] font-medium text-amber-300">
                    Catálogo aberto agora apenas para retirada no balcão.
                  </p>
                )}
                {storeSettings.manualIsOpen && !storeSettings.withinBusinessHours && (
                  <Link
                    to="/admin/minha-loja"
                    className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#FFC800] hover:underline"
                  >
                    Ajustar horários da loja →
                  </Link>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-[#9C9C9C]">Canais ativos:</p>
              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between rounded-xl border border-[#222222] bg-[#121212] px-3.5 py-2">
                  <span className="inline-flex items-center gap-2.5 font-medium text-white">
                    <MessageCircle className="h-4 w-4 text-[#16C75B]" />
                    WhatsApp
                  </span>
                  <span className="text-[11px] font-semibold text-[#16C75B]">
                    {connection.assistantOnline ? 'Ativo' : 'Offline'}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-[#222222] bg-[#121212] px-3.5 py-2">
                  <span className="inline-flex items-center gap-2.5 font-medium text-white">
                    <Globe className="h-4 w-4 text-[#FFC800]" />
                    Catálogo Online
                  </span>
                  <span className="text-[11px] font-semibold text-[#16C75B]">
                    {connection.apiOnline ? 'Online' : 'Offline'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={!can('store', 'edit')}
            onClick={() => setStoreConfirmOpen(true)}
            className={`mt-5 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-extrabold transition disabled:cursor-not-allowed disabled:opacity-50 ${
              storeSettings.manualIsOpen
                ? 'bg-[#FFC800] text-[#080808] hover:bg-[#F4B900]'
                : 'bg-[#16C75B] text-[#052911] hover:bg-emerald-400'
            }`}
          >
            <Power className="h-4 w-4" />
            {storeSettings.manualIsOpen ? 'Fechar Loja' : 'Abrir Loja'}
          </button>
        </div>
      </section>

      {/* Linha 3: Últimos Pedidos (5 cols) + Produtos Mais Vendidos (4 cols) + Atalhos Rápidos (3 cols) */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Últimos Pedidos */}
        <div className="rounded-2xl border border-[#262626] bg-[#161616] p-5 xl:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-5 w-5 text-[#FFC800]" />
              <h2 className="font-display text-base font-bold text-white">Últimos Pedidos</h2>
            </div>
            <Link
              to="/admin/pedidos"
              className="inline-flex items-center gap-1 text-xs font-bold text-[#FFC800] hover:underline"
            >
              Ver todos
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentOrders.length === 0 ? (
            <AdminEmptyState
              title="Nenhum pedido registrado"
              description="Quando novos pedidos chegarem pelo catálogo online ou WhatsApp, aparecerão aqui instantaneamente."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[11.5px]">
                <thead>
                  <tr className="border-b border-[#242424] text-[10.5px] font-semibold text-[#8E8E8E]">
                    <th className="pb-2.5 pr-1.5">#Pedido</th>
                    <th className="pb-2.5 pr-1.5">Cliente</th>
                    <th className="pb-2.5 pr-1.5">Total</th>
                    <th className="pb-2.5 pr-1.5">Pgto</th>
                    <th className="pb-2.5 pr-1.5">Status</th>
                    <th className="pb-2.5 text-right">Hora</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#202020]">
                  {recentOrders.map((order) => (
                    <tr
                      key={order.id}
                      onClick={() => setSelectedOrder(order)}
                      className="cursor-pointer transition hover:bg-[#1E1E1E]"
                    >
                      <td className="whitespace-nowrap py-2.5 pr-1.5 font-bold tabular-nums text-white">
                        #{order.orderNumber}
                      </td>
                      <td className="max-w-[92px] truncate py-2.5 pr-1.5 font-medium text-[#D4D4D4]">
                        {order.customerName}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-1.5 font-semibold tabular-nums text-white">
                        {formatBRL(order.total)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-1.5">
                        <PaymentMethodBadge method={order.paymentMethod} />
                      </td>
                      <td className="py-2.5 pr-1.5">
                        <OrderStatusBadge status={order.status} compact />
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-right tabular-nums text-[#A5A5A5]">
                        {formatTimeBR(order.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Produtos Mais Vendidos */}
        <div className="rounded-2xl border border-[#262626] bg-[#161616] p-5 xl:col-span-4">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-[#FFC800]" />
              <h2 className="font-display text-base font-bold text-white">
                Produtos Mais Vendidos
              </h2>
            </div>
            <Link
              to="/admin/relatorios"
              className="inline-flex items-center gap-1 text-xs font-bold text-[#FFC800] hover:underline"
            >
              Ver todos
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {metrics.topProducts.length === 0 ? (
            <AdminEmptyState
              title="Sem ranking ainda"
              description="O ranking proporcional de saída aparecerá após os primeiros pedidos concluídos."
            />
          ) : (
            <ul className="space-y-3.5">
              {metrics.topProducts.map((item, idx) => {
                const widthPct = Math.max(12, Math.round((item.count / maxTopCount) * 100));
                return (
                  <li key={item.name} className="flex items-center gap-3">
                    <span className="w-4 text-center font-display text-sm font-extrabold text-[#A5A5A5]">
                      {idx + 1}
                    </span>
                    <img
                      src={item.image}
                      alt={item.name}
                      className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-[#2A2A2A]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-semibold text-white">{item.name}</span>
                        <span className="shrink-0 tabular-nums text-[#A5A5A5]">
                          {item.count} {item.count === 1 ? 'pedido' : 'pedidos'}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#242424]">
                        <div
                          style={{ width: `${widthPct}%` }}
                          className="h-full rounded-full bg-gradient-to-r from-[#F4B900] to-[#FFC800] transition-all duration-500"
                        />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Atalhos Rápidos */}
        <div className="rounded-2xl border border-[#262626] bg-[#161616] p-5 xl:col-span-3">
          <div className="mb-4 flex items-center gap-2">
            <Zap className="h-5 w-5 text-[#FFC800]" />
            <h2 className="font-display text-base font-bold text-white">Atalhos Rápidos</h2>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => navigate('/admin/pedidos?novo=1')}
              className="group flex flex-col items-center justify-center gap-2 rounded-2xl border border-[#2A2A2A] bg-[#1E1E1E] px-3 py-5 text-center transition hover:border-[#FFC800]/60 hover:bg-[#242424]"
            >
              <ShoppingCart className="h-6 w-6 text-[#FFC800] transition group-hover:scale-110" />
              <span className="text-xs font-bold text-white">Novo Pedido</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/admin/cardapio')}
              className="group flex flex-col items-center justify-center gap-2 rounded-2xl border border-[#2A2A2A] bg-[#1E1E1E] px-3 py-5 text-center transition hover:border-[#FFC800]/60 hover:bg-[#242424]"
            >
              <UtensilsCrossed className="h-6 w-6 text-[#FFC800] transition group-hover:scale-110" />
              <span className="text-xs font-bold text-white">Cardápio</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/admin/relatorios')}
              className="group flex flex-col items-center justify-center gap-2 rounded-2xl border border-[#2A2A2A] bg-[#1E1E1E] px-3 py-5 text-center transition hover:border-[#FFC800]/60 hover:bg-[#242424]"
            >
              <BarChart3 className="h-6 w-6 text-[#FFC800] transition group-hover:scale-110" />
              <span className="text-xs font-bold text-white">Relatórios</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/admin/estoque')}
              className="group flex flex-col items-center justify-center gap-2 rounded-2xl border border-[#2A2A2A] bg-[#1E1E1E] px-3 py-5 text-center transition hover:border-[#FFC800]/60 hover:bg-[#242424]"
            >
              <Boxes className="h-6 w-6 text-[#FFC800] transition group-hover:scale-110" />
              <span className="text-xs font-bold text-white">Estoque</span>
            </button>
          </div>
        </div>
      </section>

      {/* Modal de confirmação obrigatória antes de abrir/fechar loja */}
      <ConfirmDialog
        open={storeConfirmOpen}
        onClose={() => setStoreConfirmOpen(false)}
        onConfirm={() => {
          const res = toggleStoreOpen(!storeSettings.manualIsOpen);
          if (!res.ok) showFeedback(res.message, true);
        }}
        title={
          storeSettings.manualIsOpen
            ? 'Confirmar fechamento da loja?'
            : 'Confirmar abertura da loja?'
        }
        description={
          storeSettings.manualIsOpen
            ? 'Ao fechar a loja, novos pedidos ficarão pausados no cardápio online e o assistente avisará os clientes no WhatsApp.'
            : 'O controle manual será liberado e o cardápio online receberá pedidos dentro dos horários configurados.'
        }
        confirmLabel={storeSettings.manualIsOpen ? 'Sim, Fechar Loja' : 'Sim, Abrir Loja'}
        variant={storeSettings.manualIsOpen ? 'danger' : 'primary'}
      />

      {/* Drawer de detalhes do pedido clicado */}
      <OrderDetailDrawer
        order={selectedOrder ? orders.find((o) => o.id === selectedOrder.id) ?? selectedOrder : null}
        onClose={() => setSelectedOrder(null)}
        onFeedback={showFeedback}
      />
    </div>
  );
}
