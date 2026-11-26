import { BarChart3, Download, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatBRL, roundMoney } from '../../../utils/currency';
import { HorizontalBarList, type BarDatum } from '../../components/charts/BarChart';
import { SalesAreaChart } from '../../components/charts/SalesAreaChart';
import { AdminIntegrationBanner } from '../../components/ui/AdminEmptyState';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import { ORDER_STATUS_LABELS } from '../../services/adminApiContracts';
import { formatDateTimeBR, formatTimeBR } from '../../utils/datetime';
import { downloadCsv, triggerReportPrint } from '../../utils/exportCsv';

type ReportId =
  | 'sales_day'
  | 'sales_week'
  | 'sales_month'
  | 'top_products'
  | 'top_categories'
  | 'peak_hours'
  | 'avg_ticket'
  | 'by_channel'
  | 'by_payment'
  | 'cancellations'
  | 'expenses'
  | 'financial_perf'
  | 'order_history';

const REPORT_CATALOG: Array<{ id: ReportId; label: string }> = [
  { id: 'sales_day', label: '1. Vendas por Dia' },
  { id: 'sales_week', label: '2. Vendas por Semana' },
  { id: 'sales_month', label: '3. Vendas por Mês' },
  { id: 'top_products', label: '4. Produtos Mais Vendidos' },
  { id: 'top_categories', label: '5. Categorias Mais Vendidas' },
  { id: 'peak_hours', label: '6. Horários de Maior Movimento' },
  { id: 'avg_ticket', label: '7. Ticket Médio' },
  { id: 'by_channel', label: '8. Vendas por Canal' },
  { id: 'by_payment', label: '9. Formas de Pagamento' },
  { id: 'cancellations', label: '10. Cancelamentos' },
  { id: 'expenses', label: '11. Despesas' },
  { id: 'financial_perf', label: '12. Desempenho Financeiro' },
  { id: 'order_history', label: '13. Histórico de Pedidos' },
];

export function ReportsPage() {
  const {
    mode,
    setMode,
    isLiveAuthenticated,
    salesSeries90d,
    orders,
    categories,
    products,
    financialTransactions,
  } = useAdminStore();
  const [selectedReport, setSelectedReport] = useState<ReportId>('sales_day');
  const [periodDays, setPeriodDays] = useState<7 | 30 | 90>(30);

  const seriesSlice = useMemo(
    () => salesSeries90d.slice(-periodDays),
    [salesSeries90d, periodDays]
  );

  const validOrders = useMemo(
    () => orders.filter((o) => o.status !== 'cancelled'),
    [orders]
  );
  const cancelledOrders = useMemo(
    () => orders.filter((o) => o.status === 'cancelled'),
    [orders]
  );

  const reportData = useMemo(() => {
    const prodCategory = new Map(products.map((p) => [p.id, p.categoryId]));
    const catName = new Map(categories.map((c) => [c.id, c.name]));

    // Semanas agrupadas
    const weeks: BarDatum[] = [];
    for (let i = 0; i < seriesSlice.length; i += 7) {
      const chunk = seriesSlice.slice(i, i + 7);
      if (chunk.length === 0) continue;
      const rev = roundMoney(chunk.reduce((a, b) => a + b.revenue, 0));
      const ord = chunk.reduce((a, b) => a + b.orders, 0);
      weeks.push({
        label: `${chunk[0].label} a ${chunk[chunk.length - 1].label}`,
        value: rev,
        secondary: `${ord} pedidos`,
      });
    }

    // Meses agrupados
    const monthMap = new Map<string, { rev: number; ord: number }>();
    for (const pt of salesSeries90d) {
      const ym = pt.dateKey.slice(0, 7);
      const curr = monthMap.get(ym) ?? { rev: 0, ord: 0 };
      curr.rev = roundMoney(curr.rev + pt.revenue);
      curr.ord += pt.orders;
      monthMap.set(ym, curr);
    }
    const months: BarDatum[] = Array.from(monthMap.entries()).map(([label, v]) => ({
      label,
      value: v.rev,
      secondary: `${v.ord} pedidos`,
    }));

    // Produtos e categorias
    const prodMap = new Map<string, { rev: number; qty: number }>();
    const catMap = new Map<string, { rev: number; qty: number }>();
    for (const o of validOrders) {
      for (const item of o.items) {
        const pCurr = prodMap.get(item.productName) ?? { rev: 0, qty: 0 };
        pCurr.rev = roundMoney(pCurr.rev + item.lineTotal);
        pCurr.qty += item.quantity;
        prodMap.set(item.productName, pCurr);

        const cId = item.productId ? prodCategory.get(item.productId) : undefined;
        const cLabel = (cId && catName.get(cId)) || 'Outros';
        const cCurr = catMap.get(cLabel) ?? { rev: 0, qty: 0 };
        cCurr.rev = roundMoney(cCurr.rev + item.lineTotal);
        cCurr.qty += item.quantity;
        catMap.set(cLabel, cCurr);
      }
    }

    const topProducts: BarDatum[] = Array.from(prodMap.entries())
      .map(([label, v]) => ({ label, value: v.rev, secondary: `${v.qty} un` }))
      .sort((a, b) => b.value - a.value);

    const topCategories: BarDatum[] = Array.from(catMap.entries())
      .map(([label, v]) => ({ label, value: v.rev, secondary: `${v.qty} un` }))
      .sort((a, b) => b.value - a.value);

    // Horários
    const hourMap = new Map<string, number>();
    for (const o of validOrders) {
      const hh = `${formatTimeBR(o.createdAt).slice(0, 2)}h`;
      hourMap.set(hh, (hourMap.get(hh) ?? 0) + 1);
    }
    const peakHours: BarDatum[] = Array.from(hourMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([label, value]) => ({ label, value }));

    // Canal
    const channelLabels = { catalog: 'Catálogo Online', whatsapp: 'WhatsApp', manual: 'Manual' };
    const byChannel: BarDatum[] = (['catalog', 'whatsapp', 'manual'] as const).map((ch) => {
      const list = validOrders.filter((o) => o.channel === ch);
      return {
        label: channelLabels[ch],
        value: roundMoney(list.reduce((a, b) => a + b.total, 0)),
        secondary: `${list.length} pedidos`,
      };
    });

    // Pagamento
    const byPayment: BarDatum[] = (['pix', 'cash'] as const).map((pm) => {
      const list = validOrders.filter((o) => o.paymentMethod === pm);
      return {
        label: pm === 'pix' ? 'Pix' : 'Dinheiro',
        value: roundMoney(list.reduce((a, b) => a + b.total, 0)),
        secondary: `${list.length} pedidos`,
        color: pm === 'pix' ? '#22D3EE' : '#16C75B',
      };
    });

    // Despesas
    const expMap = new Map<string, number>();
    for (const tx of financialTransactions.filter((t) => t.type === 'expense')) {
      expMap.set(tx.category, roundMoney((expMap.get(tx.category) ?? 0) + tx.amount));
    }
    const expenses: BarDatum[] = Array.from(expMap.entries())
      .map(([label, value]) => ({ label, value, color: '#EF4444' }))
      .sort((a, b) => b.value - a.value);

    const totalRevenuePeriod = roundMoney(seriesSlice.reduce((a, b) => a + b.revenue, 0));
    const totalOrdersPeriod = seriesSlice.reduce((a, b) => a + b.orders, 0);
    const avgTicketPeriod =
      totalOrdersPeriod > 0 ? roundMoney(totalRevenuePeriod / totalOrdersPeriod) : 0;

    return {
      weeks,
      months,
      topProducts,
      topCategories,
      peakHours,
      byChannel,
      byPayment,
      expenses,
      totalRevenuePeriod,
      totalOrdersPeriod,
      avgTicketPeriod,
    };
  }, [seriesSlice, salesSeries90d, validOrders, products, categories, financialTransactions]);

  function handleExportCsv() {
    const filename = `relatorio-${selectedReport}-${new Date().toISOString().slice(0, 10)}.csv`;

    if (selectedReport === 'order_history' || selectedReport === 'cancellations') {
      const list = selectedReport === 'cancellations' ? cancelledOrders : orders;
      downloadCsv(
        filename,
        ['Pedido', 'Data', 'Cliente', 'Canal', 'Pagamento', 'Status', 'Total (R$)'],
        list.map((o) => [
          `#${o.orderNumber}`,
          formatDateTimeBR(o.createdAt),
          o.customerName,
          o.channel,
          o.paymentMethod,
          ORDER_STATUS_LABELS[o.status],
          o.total.toFixed(2).replace('.', ','),
        ])
      );
      return;
    }

    if (selectedReport === 'sales_day' || selectedReport === 'avg_ticket') {
      downloadCsv(
        filename,
        ['Data', 'Dia', 'Pedidos', 'Faturamento (R$)', 'Ticket Médio (R$)'],
        seriesSlice.map((p) => [
          p.dateKey,
          p.sublabel,
          p.orders,
          p.revenue.toFixed(2).replace('.', ','),
          (p.orders > 0 ? p.revenue / p.orders : 0).toFixed(2).replace('.', ','),
        ])
      );
      return;
    }

    const barMap: Partial<Record<ReportId, BarDatum[]>> = {
      sales_week: reportData.weeks,
      sales_month: reportData.months,
      top_products: reportData.topProducts,
      top_categories: reportData.topCategories,
      peak_hours: reportData.peakHours,
      by_channel: reportData.byChannel,
      by_payment: reportData.byPayment,
      expenses: reportData.expenses,
    };

    const items = barMap[selectedReport] ?? [];
    downloadCsv(
      filename,
      ['Item / Grupo', 'Valor', 'Detalhe'],
      items.map((i) => [i.label, i.value.toFixed(2).replace('.', ','), i.secondary ?? ''])
    );
  }

  const currentLabel =
    REPORT_CATALOG.find((r) => r.id === selectedReport)?.label ?? 'Relatório Comercial';

  return (
    <div className="space-y-5">
      {mode === 'live' && !isLiveAuthenticated && (
        <AdminIntegrationBanner
          isDemo={false}
          title="Entre na sua conta para ver os relatórios da loja"
          description="Faça login com sua conta da lanchonete para acompanhar gráficos de vendas, produtos mais pedidos e resultados."
          onSwitchDemo={() => setMode('demo')}
        />
      )}

      {/* Barra superior */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-[#FFC800]" />
          <h2 className="font-display text-lg font-extrabold text-white">
            Relatórios de Vendas e Gestão
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#262626] bg-[#141414] p-1 text-xs font-semibold">
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setPeriodDays(d)}
                className={`rounded-lg px-3 py-1 transition ${
                  periodDays === d
                    ? 'bg-[#FFC800] font-bold text-[#080808]'
                    : 'text-[#A5A5A5] hover:text-white'
                }`}
              >
                {d} dias
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-3.5 py-2 text-xs font-extrabold text-[#080808] hover:bg-[#F4B900]"
          >
            <Download className="h-4 w-4" />
            Exportar Planilha (CSV)
          </button>
          <button
            type="button"
            onClick={triggerReportPrint}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#2C2C2C] bg-[#161616] px-3.5 py-2 text-xs font-bold text-white hover:border-[#FFC800]"
          >
            <Printer className="h-4 w-4" />
            Imprimir
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Lista dos 13 relatórios */}
        <aside className="rounded-2xl border border-[#262626] bg-[#161616] p-3 lg:col-span-3 print:hidden">
          <p className="mb-2 px-2 text-[10px] font-bold uppercase tracking-wider text-[#7A7A7A]">
            Relatórios Disponíveis (13)
          </p>
          <ul className="space-y-1 text-xs">
            {REPORT_CATALOG.map((rep) => (
              <li key={rep.id}>
                <button
                  type="button"
                  onClick={() => setSelectedReport(rep.id)}
                  className={`w-full rounded-xl px-3 py-2 text-left font-medium transition ${
                    selectedReport === rep.id
                      ? 'bg-[#FFC800] font-bold text-[#080808]'
                      : 'text-[#CFCFCF] hover:bg-[#202020] hover:text-white'
                  }`}
                >
                  {rep.label}
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {/* Área do relatório selecionado */}
        <section className="rounded-2xl border border-[#262626] bg-[#161616] p-5 lg:col-span-9 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#242424] pb-3">
            <div>
              <h3 className="font-display text-base font-extrabold text-white">{currentLabel}</h3>
              <p className="text-xs text-[#9C9C9C]">
                Janela selecionada: últimos {periodDays} dias • Lanchonete Martins
              </p>
            </div>
            <div className="flex gap-4 text-xs">
              <div>
                <p className="text-[#8E8E8E]">Faturamento ({periodDays}d)</p>
                <p className="font-bold text-[#FFC800]">{formatBRL(reportData.totalRevenuePeriod)}</p>
              </div>
              <div>
                <p className="text-[#8E8E8E]">Ticket Médio</p>
                <p className="font-bold text-white">{formatBRL(reportData.avgTicketPeriod)}</p>
              </div>
            </div>
          </div>

          {(selectedReport === 'sales_day' || selectedReport === 'avg_ticket') && (
            <SalesAreaChart data={seriesSlice} height={260} />
          )}

          {selectedReport === 'sales_week' && <HorizontalBarList items={reportData.weeks} />}
          {selectedReport === 'sales_month' && <HorizontalBarList items={reportData.months} />}
          {selectedReport === 'top_products' && (
            <HorizontalBarList items={reportData.topProducts} />
          )}
          {selectedReport === 'top_categories' && (
            <HorizontalBarList items={reportData.topCategories} />
          )}
          {selectedReport === 'peak_hours' && (
            <HorizontalBarList items={reportData.peakHours} formatAsCurrency={false} />
          )}
          {selectedReport === 'by_channel' && <HorizontalBarList items={reportData.byChannel} />}
          {selectedReport === 'by_payment' && <HorizontalBarList items={reportData.byPayment} />}
          {selectedReport === 'expenses' && <HorizontalBarList items={reportData.expenses} />}

          {selectedReport === 'financial_perf' && (
            <HorizontalBarList
              items={[
                { label: 'Faturamento Bruto no Período', value: reportData.totalRevenuePeriod, color: '#FFC800' },
                {
                  label: 'Total de Despesas Registradas',
                  value: roundMoney(
                    financialTransactions
                      .filter((t) => t.type === 'expense')
                      .reduce((a, b) => a + b.amount, 0)
                  ),
                  color: '#EF4444',
                },
                {
                  label: 'Resultado Estimado',
                  value: Math.max(
                    0,
                    roundMoney(
                      reportData.totalRevenuePeriod -
                        financialTransactions
                          .filter((t) => t.type === 'expense')
                          .reduce((a, b) => a + b.amount, 0)
                    )
                  ),
                  color: '#16C75B',
                },
              ]}
            />
          )}

          {(selectedReport === 'cancellations' || selectedReport === 'order_history') && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[580px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#242424] text-[11px] font-semibold text-[#8E8E8E]">
                    <th className="py-2 pr-3">#Pedido</th>
                    <th className="py-2 pr-3">Data</th>
                    <th className="py-2 pr-3">Cliente</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#202020]">
                  {(selectedReport === 'cancellations' ? cancelledOrders : orders).map((o) => (
                    <tr key={o.id}>
                      <td className="py-2.5 pr-3 font-bold text-white">#{o.orderNumber}</td>
                      <td className="py-2.5 pr-3 text-[#A5A5A5]">{formatDateTimeBR(o.createdAt)}</td>
                      <td className="py-2.5 pr-3 text-[#E5E5E5]">{o.customerName}</td>
                      <td className="py-2.5 pr-3 text-[#CFCFCF]">
                        {ORDER_STATUS_LABELS[o.status]}
                      </td>
                      <td className="py-2.5 text-right font-bold text-[#FFC800]">
                        {formatBRL(o.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
