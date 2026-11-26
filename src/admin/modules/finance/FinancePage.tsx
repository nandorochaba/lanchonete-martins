import {
  ArrowDownCircle,
  ArrowUpCircle,
  Calculator,
  DollarSign,
  Plus,
  Receipt,
  Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatBRL, roundMoney } from '../../../utils/currency';
import { HorizontalBarList } from '../../components/charts/BarChart';
import { AdminEmptyState, AdminIntegrationBanner } from '../../components/ui/AdminEmptyState';
import { AdminModal } from '../../components/ui/AdminModal';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import type {
  ExpenseCategory,
  FinancialEntryStatus,
  FinancialEntryType,
} from '../../types';
import { formatDateBR, getOperationalClock } from '../../utils/datetime';

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Aluguel',
  'Energia',
  'Água',
  'Internet',
  'Mercadorias',
  'Embalagens',
  'Funcionários',
  'Manutenção',
  'Marketing',
  'Outros',
];

export function FinancePage() {
  const {
    mode,
    setMode,
    isLiveAuthenticated,
    orders,
    financialTransactions,
    dailyClosings,
    addFinancialTransaction,
    recordDailyClosing,
  } = useAdminStore();
  const { can } = useAdminAuth();

  const [tab, setTab] = useState<'overview' | 'cashflow' | 'closing'>('overview');
  const [typeFilter, setTypeFilter] = useState<'all' | FinancialEntryType>('all');
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  // Modal Novo Lançamento
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txType, setTxType] = useState<FinancialEntryType>('expense');
  const [txCategory, setTxCategory] = useState<string>('Mercadorias');
  const [txDesc, setTxDesc] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txDate, setTxDate] = useState(() => getOperationalClock().dateIso);
  const [txMethod, setTxMethod] = useState<'pix' | 'cash' | 'transfer' | 'card'>('pix');
  const [txStatus, setTxStatus] = useState<FinancialEntryStatus>('paid');

  // Fechamento diário
  const [closingDate, setClosingDate] = useState(() => getOperationalClock().dateIso);
  const [closingDivergence, setClosingDivergence] = useState('0');
  const [closingNotes, setClosingNotes] = useState('');

  const showFeedback = (text: string, isError = false) => {
    setFeedback({ text, isError });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  // Regras financeiras rigorosas:
  // - Pedido cancelado NUNCA entra como faturamento ou receita
  // - Não confunde faturamento bruto, receita líquida, efetivamente recebido e lucro estimado
  const summary = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'cancelled');
    const cancelledOrders = orders.filter((o) => o.status === 'cancelled');

    const grossSales = roundMoney(validOrders.reduce((acc, o) => acc + o.subtotal + o.deliveryFee, 0));
    const discounts = roundMoney(validOrders.reduce((acc, o) => acc + o.discount, 0));
    const netRevenue = roundMoney(grossSales - discounts);

    const receivedTx = financialTransactions.filter(
      (t) => t.type === 'income' && t.status === 'paid'
    );
    const totalReceived = roundMoney(receivedTx.reduce((acc, t) => acc + t.amount, 0));

    const paidExpenses = financialTransactions.filter(
      (t) => t.type === 'expense' && t.status === 'paid'
    );
    const totalExpenses = roundMoney(paidExpenses.reduce((acc, t) => acc + t.amount, 0));

    const cashBalance = roundMoney(totalReceived - totalExpenses);
    const estimatedProfit = roundMoney(netRevenue - totalExpenses);
    const averageTicket = validOrders.length > 0 ? roundMoney(netRevenue / validOrders.length) : 0;

    // Despesas agrupadas por categoria
    const byCategoryMap = new Map<string, number>();
    for (const tx of paidExpenses) {
      byCategoryMap.set(tx.category, roundMoney((byCategoryMap.get(tx.category) ?? 0) + tx.amount));
    }
    const expensesByCategory = Array.from(byCategoryMap.entries())
      .map(([label, value]) => ({ label, value, color: '#EF4444' }))
      .sort((a, b) => b.value - a.value);

    const receivedPix = roundMoney(
      receivedTx.filter((t) => t.paymentMethod === 'pix').reduce((acc, t) => acc + t.amount, 0)
    );
    const receivedCash = roundMoney(
      receivedTx.filter((t) => t.paymentMethod === 'cash').reduce((acc, t) => acc + t.amount, 0)
    );

    return {
      validOrdersCount: validOrders.length,
      cancelledOrdersCount: cancelledOrders.length,
      grossSales,
      discounts,
      netRevenue,
      totalReceived,
      totalExpenses,
      cashBalance,
      estimatedProfit,
      averageTicket,
      expensesByCategory,
      receivedPix,
      receivedCash,
    };
  }, [orders, financialTransactions]);

  const filteredTx = useMemo(
    () =>
      financialTransactions.filter((t) => typeFilter === 'all' || t.type === typeFilter),
    [financialTransactions, typeFilter]
  );

  function handleAddTransaction() {
    const amount = Number(txAmount.replace(',', '.'));
    const res = addFinancialTransaction({
      type: txType,
      date: txDate,
      category: txCategory as ExpenseCategory,
      description: txDesc.trim(),
      amount: Number.isFinite(amount) ? amount : 0,
      paymentMethod: txMethod,
      status: txStatus,
    });
    showFeedback(res.message, !res.ok);
    if (res.ok) {
      setTxModalOpen(false);
      setTxDesc('');
      setTxAmount('');
    }
  }

  function handleSaveClosing() {
    const divNum = Number(closingDivergence.replace(',', '.')) || 0;
    const res = recordDailyClosing({
      date: closingDate,
      totalOrders: summary.validOrdersCount,
      cancelledOrders: summary.cancelledOrdersCount,
      grossSales: summary.grossSales,
      discounts: summary.discounts,
      netRevenue: summary.netRevenue,
      receivedCash: summary.receivedCash,
      receivedPix: summary.receivedPix,
      expenses: summary.totalExpenses,
      divergence: divNum,
      notes: closingNotes.trim(),
    });
    showFeedback(res.message, !res.ok);
    if (res.ok) {
      setClosingNotes('');
      setClosingDivergence('0');
    }
  }

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold ${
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
          title="Entre na sua conta para acompanhar o financeiro"
          description="Faça login com sua conta da lanchonete para registrar despesas, acompanhar entradas e fazer o fechamento diário do caixa."
          onSwitchDemo={() => setMode('demo')}
        />
      )}

      {/* Abas + Ação */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[#262626] bg-[#141414] p-1 text-xs font-semibold">
          {(
            [
              ['overview', 'Dashboard Financeiro'],
              ['cashflow', 'Fluxo de Caixa'],
              ['closing', 'Fechamento Diário'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-lg px-3.5 py-1.5 transition ${
                tab === id
                  ? 'bg-[#FFC800] font-bold text-[#080808]'
                  : 'text-[#A5A5A5] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {can('finance', 'create') && (
          <button
            type="button"
            onClick={() => setTxModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-4 py-2 text-xs font-extrabold text-[#080808] hover:bg-[#F4B900]"
          >
            <Plus className="h-4 w-4" />
            Novo Lançamento
          </button>
        )}
      </div>

      {/* ABA 1: DASHBOARD FINANCEIRO */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-[#262626] bg-[#161616] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#A5A5A5]">Faturamento Bruto</span>
                <DollarSign className="h-4 w-4 text-[#FFC800]" />
              </div>
              <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-white">
                {formatBRL(summary.grossSales)}
              </p>
              <p className="mt-1 text-[11px] text-[#8E8E8E]">
                Receita líquida: {formatBRL(summary.netRevenue)} (desc.: {formatBRL(summary.discounts)})
              </p>
            </div>

            <div className="rounded-2xl border border-[#262626] bg-[#161616] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#A5A5A5]">Efetivamente Recebido</span>
                <ArrowUpCircle className="h-4 w-4 text-[#16C75B]" />
              </div>
              <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-[#22E06B]">
                {formatBRL(summary.totalReceived)}
              </p>
              <p className="mt-1 text-[11px] text-[#8E8E8E]">
                Pix: {formatBRL(summary.receivedPix)} • Dinheiro: {formatBRL(summary.receivedCash)}
              </p>
            </div>

            <div className="rounded-2xl border border-[#262626] bg-[#161616] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#A5A5A5]">Despesas Pagas</span>
                <ArrowDownCircle className="h-4 w-4 text-[#EF4444]" />
              </div>
              <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-[#F87171]">
                {formatBRL(summary.totalExpenses)}
              </p>
              <p className="mt-1 text-[11px] text-[#8E8E8E]">
                {summary.expensesByCategory.length} categorias lançadas
              </p>
            </div>

            <div className="rounded-2xl border border-[#262626] bg-[#161616] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#A5A5A5]">Saldo & Lucro Estimado</span>
                <Wallet className="h-4 w-4 text-[#FFC800]" />
              </div>
              <p
                className={`mt-2 font-display text-2xl font-extrabold tabular-nums ${
                  summary.estimatedProfit >= 0 ? 'text-[#FFC800]' : 'text-[#F87171]'
                }`}
              >
                {formatBRL(summary.estimatedProfit)}
              </p>
              <p className="mt-1 text-[11px] text-[#8E8E8E]">
                Saldo caixa: {formatBRL(summary.cashBalance)} • Ticket médio:{' '}
                {formatBRL(summary.averageTicket)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-2xl border border-[#262626] bg-[#161616] p-5 lg:col-span-6">
              <h3 className="mb-4 font-display text-sm font-bold text-white">
                Despesas por Categoria
              </h3>
              <HorizontalBarList items={summary.expensesByCategory} />
            </div>

            <div className="rounded-2xl border border-[#262626] bg-[#161616] p-5 lg:col-span-6 space-y-3">
              <h3 className="font-display text-sm font-bold text-white">
                Resumo do Resultado
              </h3>
              <dl className="divide-y divide-[#222] text-xs">
                <div className="flex justify-between py-2">
                  <dt className="text-[#A5A5A5]">(+) Faturamento Bruto (excl. cancelados)</dt>
                  <dd className="font-bold tabular-nums text-white">{formatBRL(summary.grossSales)}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#A5A5A5]">(-) Descontos Concedidos</dt>
                  <dd className="font-bold tabular-nums text-amber-300">{formatBRL(summary.discounts)}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="font-semibold text-white">(=) Receita Líquida</dt>
                  <dd className="font-bold tabular-nums text-white">{formatBRL(summary.netRevenue)}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#A5A5A5]">(-) Despesas Operacionais Pagas</dt>
                  <dd className="font-bold tabular-nums text-[#F87171]">{formatBRL(summary.totalExpenses)}</dd>
                </div>
                <div className="flex justify-between pt-3 text-sm font-extrabold">
                  <dt className="text-[#FFC800]">(=) Lucro Operacional Estimado</dt>
                  <dd className="tabular-nums text-[#FFC800]">{formatBRL(summary.estimatedProfit)}</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      )}

      {/* ABA 2: FLUXO DE CAIXA */}
      {tab === 'cashflow' && (
        <div className="space-y-4">
          <div className="flex gap-1.5 text-xs">
            {(
              [
                ['all', 'Todos'],
                ['income', 'Entradas'],
                ['expense', 'Saídas / Despesas'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTypeFilter(k)}
                className={`rounded-xl px-3.5 py-1.5 font-semibold transition ${
                  typeFilter === k
                    ? 'bg-[#FFC800] font-bold text-[#080808]'
                    : 'bg-[#161616] text-[#A5A5A5] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {filteredTx.length === 0 ? (
            <AdminEmptyState
              title="Sem movimentações no fluxo de caixa"
              description="Cadastre despesas ou receitas para acompanhar o saldo diário."
              icon={<Receipt className="h-6 w-6" />}
            />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[#262626] bg-[#161616]">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#242424] bg-[#121212] text-[11px] font-semibold text-[#8E8E8E]">
                    <th className="px-4 py-3">Data</th>
                    <th className="px-4 py-3">Categoria</th>
                    <th className="px-4 py-3">Descrição</th>
                    <th className="px-4 py-3">Pagamento</th>
                    <th className="px-4 py-3">Situação</th>
                    <th className="px-4 py-3 text-right">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#202020]">
                  {filteredTx.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#1C1C1C]">
                      <td className="px-4 py-3 tabular-nums text-[#A5A5A5]">{tx.date}</td>
                      <td className="px-4 py-3 font-semibold text-white">{tx.category}</td>
                      <td className="px-4 py-3 text-[#CFCFCF]">{tx.description}</td>
                      <td className="px-4 py-3 uppercase text-[#A5A5A5]">{tx.paymentMethod}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            tx.status === 'paid'
                              ? 'bg-[#16C75B]/15 text-[#22E06B]'
                              : tx.status === 'pending'
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-[#EF4444]/15 text-[#F87171]'
                          }`}
                        >
                          {tx.status === 'paid'
                            ? 'Liquidado'
                            : tx.status === 'pending'
                              ? 'Pendente'
                              : 'Cancelado'}
                        </span>
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-extrabold tabular-nums ${
                          tx.type === 'income' ? 'text-[#22E06B]' : 'text-[#F87171]'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'} {formatBRL(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ABA 3: FECHAMENTO DIÁRIO */}
      {tab === 'closing' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-[#262626] bg-[#161616] p-5 lg:col-span-6">
            <div className="flex items-center gap-2">
              <Calculator className="h-5 w-5 text-[#FFC800]" />
              <h3 className="font-display text-base font-bold text-white">
                Registrar Fechamento Diário
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#242424] bg-[#111111] p-3.5 text-xs">
              <div>
                <p className="text-[#8E8E8E]">Pedidos Válidos</p>
                <p className="font-bold text-white">{summary.validOrdersCount}</p>
              </div>
              <div>
                <p className="text-[#8E8E8E]">Cancelamentos</p>
                <p className="font-bold text-[#F87171]">{summary.cancelledOrdersCount}</p>
              </div>
              <div>
                <p className="text-[#8E8E8E]">Recebido em Pix</p>
                <p className="font-bold text-cyan-300">{formatBRL(summary.receivedPix)}</p>
              </div>
              <div>
                <p className="text-[#8E8E8E]">Recebido em Dinheiro</p>
                <p className="font-bold text-[#22E06B]">{formatBRL(summary.receivedCash)}</p>
              </div>
              <div>
                <p className="text-[#8E8E8E]">Despesas do Dia</p>
                <p className="font-bold text-[#F87171]">{formatBRL(summary.totalExpenses)}</p>
              </div>
              <div>
                <p className="text-[#8E8E8E]">Receita Líquida</p>
                <p className="font-bold text-[#FFC800]">{formatBRL(summary.netRevenue)}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Data</label>
                <input
                  type="date"
                  value={closingDate}
                  onChange={(e) => setClosingDate(e.target.value)}
                  className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                  Divergência de Caixa (R$)
                </label>
                <input
                  type="text"
                  value={closingDivergence}
                  onChange={(e) => setClosingDivergence(e.target.value)}
                  placeholder="0,00"
                  className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Observações</label>
              <textarea
                rows={3}
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                placeholder="Anote conferências de troco, sangrias ou justificativas..."
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] p-2.5 text-xs text-white"
              />
            </div>

            {can('finance', 'create') && (
              <button
                type="button"
                onClick={handleSaveClosing}
                className="w-full rounded-xl bg-[#FFC800] py-2.5 text-xs font-extrabold text-[#080808] hover:bg-[#F4B900]"
              >
                Encerrar e Salvar Fechamento
              </button>
            )}
          </div>

          <div className="space-y-3 rounded-2xl border border-[#262626] bg-[#161616] p-5 lg:col-span-6">
            <h3 className="font-display text-base font-bold text-white">
              Histórico de Fechamentos ({dailyClosings.length})
            </h3>
            {dailyClosings.length === 0 ? (
              <AdminEmptyState
                title="Sem fechamentos salvos"
                description="Os fechamentos de caixa encerrados aparecerão aqui."
              />
            ) : (
              dailyClosings.map((cl) => (
                <div
                  key={cl.id}
                  className="rounded-xl border border-[#262626] bg-[#111111] p-4 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">Caixa {cl.date}</span>
                    <span className="text-[11px] text-[#8E8E8E]">
                      Por {cl.closedBy} em {formatDateBR(cl.closedAt)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <div>
                      <span className="text-[#8E8E8E]">Líquido: </span>
                      <strong className="text-[#FFC800]">{formatBRL(cl.netRevenue)}</strong>
                    </div>
                    <div>
                      <span className="text-[#8E8E8E]">Despesas: </span>
                      <strong className="text-[#F87171]">{formatBRL(cl.expenses)}</strong>
                    </div>
                    <div>
                      <span className="text-[#8E8E8E]">Divergência: </span>
                      <strong className={cl.divergence === 0 ? 'text-[#22E06B]' : 'text-amber-300'}>
                        {formatBRL(cl.divergence)}
                      </strong>
                    </div>
                  </div>
                  {cl.notes && <p className="text-[#A5A5A5]">{cl.notes}</p>}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Modal Novo Lançamento */}
      <AdminModal
        open={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        title="Novo Lançamento Financeiro"
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setTxModalOpen(false)}
              className="rounded-xl border border-[#2E2E2E] bg-[#1A1A1A] px-4 py-2 text-xs text-[#D4D4D4]"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleAddTransaction}
              className="rounded-xl bg-[#FFC800] px-5 py-2 text-xs font-extrabold text-[#080808]"
            >
              Registrar
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Tipo</label>
            <select
              value={txType}
              onChange={(e) => {
                const next = e.target.value as FinancialEntryType;
                setTxType(next);
                setTxCategory(next === 'expense' ? 'Mercadorias' : 'Vendas Delivery');
              }}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            >
              <option value="expense">Despesa / Saída</option>
              <option value="income">Receita / Entrada</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Categoria</label>
            <select
              value={txCategory}
              onChange={(e) => setTxCategory(e.target.value)}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            >
              {txType === 'expense' ? (
                EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))
              ) : (
                <>
                  <option value="Vendas Delivery">Vendas Delivery</option>
                  <option value="Vendas Retirada">Vendas Retirada</option>
                  <option value="Outros Recebimentos">Outros Recebimentos</option>
                </>
              )}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Descrição *</label>
            <input
              type="text"
              value={txDesc}
              onChange={(e) => setTxDesc(e.target.value)}
              placeholder="Ex: Compra de embalagens kraft"
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Valor (R$) *</label>
            <input
              type="text"
              value={txAmount}
              onChange={(e) => setTxAmount(e.target.value)}
              placeholder="0,00"
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Data</label>
            <input
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Pagamento</label>
            <select
              value={txMethod}
              onChange={(e) => setTxMethod(e.target.value as typeof txMethod)}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            >
              <option value="pix">Pix</option>
              <option value="cash">Dinheiro</option>
              <option value="transfer">Transferência</option>
              <option value="card">Cartão</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Situação</label>
            <select
              value={txStatus}
              onChange={(e) => setTxStatus(e.target.value as FinancialEntryStatus)}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            >
              <option value="paid">Pago / Recebido</option>
              <option value="pending">Pendente</option>
            </select>
          </div>
        </div>
      </AdminModal>
    </div>
  );
}
