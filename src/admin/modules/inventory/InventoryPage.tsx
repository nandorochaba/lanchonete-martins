import {
  AlertTriangle,
  ArrowDownUp,
  Boxes,
  ClipboardList,
  Info,
  Plus,
  Search,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatBRL, roundMoney } from '../../../utils/currency';
import { AdminEmptyState, AdminIntegrationBanner } from '../../components/ui/AdminEmptyState';
import { AdminModal } from '../../components/ui/AdminModal';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import type { StockMovementType, StockUnit } from '../../types';
import { formatDateTimeBR } from '../../utils/datetime';

const MOVEMENT_LABELS: Record<StockMovementType, string> = {
  entry: 'Entrada',
  exit: 'Saída',
  adjustment: 'Ajuste (Novo Saldo)',
  loss: 'Perda',
  waste: 'Desperdício',
  inventory: 'Inventário',
};

export function InventoryPage() {
  const {
    mode,
    setMode,
    isLiveAuthenticated,
    inventoryItems,
    inventoryMovements,
    productRecipes,
    saveInventoryItem,
    recordStockMovement,
  } = useAdminStore();
  const { can } = useAdminAuth();

  const [tab, setTab] = useState<'items' | 'movements' | 'recipes'>('items');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  // Modal Novo Insumo
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [itemName, setItemName] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemUnit, setItemUnit] = useState<StockUnit>('un');
  const [itemQty, setItemQty] = useState('0');
  const [itemMin, setItemMin] = useState('10');
  const [itemCost, setItemCost] = useState('0');
  const [itemSupplier, setItemSupplier] = useState('');

  // Modal Movimentação
  const [movModalOpen, setMovModalOpen] = useState(false);
  const [movItemId, setMovItemId] = useState('');
  const [movType, setMovType] = useState<StockMovementType>('entry');
  const [movQty, setMovQty] = useState('');
  const [movReason, setMovReason] = useState('');

  const showFeedback = (text: string, isError = false) => {
    setFeedback({ text, isError });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventoryItems.filter(
      (i) =>
        !q ||
        i.name.toLowerCase().includes(q) ||
        i.supplier.toLowerCase().includes(q)
    );
  }, [inventoryItems, search]);

  const outOfStock = inventoryItems.filter((i) => i.active && i.currentQuantity <= 0);
  const lowStock = inventoryItems.filter(
    (i) => i.active && i.currentQuantity > 0 && i.currentQuantity <= i.minimumQuantity
  );
  const totalInventoryValue = roundMoney(
    inventoryItems.reduce((acc, i) => acc + i.currentQuantity * i.unitCost, 0)
  );

  function handleCreateItem() {
    const res = saveInventoryItem({
      name: itemName.trim(),
      description: itemDesc.trim(),
      unit: itemUnit,
      currentQuantity: Number(itemQty.replace(',', '.')) || 0,
      minimumQuantity: Number(itemMin.replace(',', '.')) || 0,
      unitCost: Number(itemCost.replace(',', '.')) || 0,
      supplier: itemSupplier.trim() || 'Fornecedor local',
      active: true,
    });
    showFeedback(res.message, !res.ok);
    if (res.ok) {
      setItemModalOpen(false);
      setItemName('');
      setItemDesc('');
      setItemSupplier('');
    }
  }

  function handleRecordMovement() {
    const qty = Number(movQty.replace(',', '.'));
    const res = recordStockMovement(movItemId, movType, qty, movReason);
    showFeedback(res.message, !res.ok);
    if (res.ok) {
      setMovModalOpen(false);
      setMovQty('');
      setMovReason('');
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
          title="Entre na sua conta para gerenciar o estoque"
          description="Faça login com sua conta da lanchonete para cadastrar insumos, registrar entradas e acompanhar níveis mínimos."
          onSwitchDemo={() => setMode('demo')}
        />
      )}

      {/* Resumo de Alertas */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#EF4444]/35 bg-[#161616] p-4">
          <p className="text-xs text-[#A5A5A5]">Itens sem Estoque</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-[#F87171]">
            {outOfStock.length}
          </p>
          <p className="mt-1 truncate text-[11px] text-[#8E8E8E]">
            {outOfStock.map((i) => i.name).join(', ') || 'Nenhum item zerado'}
          </p>
        </div>

        <div className="rounded-2xl border border-amber-500/35 bg-[#161616] p-4">
          <p className="text-xs text-[#A5A5A5]">Estoque Baixo (Repor)</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-amber-300">
            {lowStock.length}
          </p>
          <p className="mt-1 truncate text-[11px] text-[#8E8E8E]">
            {lowStock.map((i) => i.name).join(', ') || 'Níveis saudáveis'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#262626] bg-[#161616] p-4">
          <p className="text-xs text-[#A5A5A5]">Capital em Insumos</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-[#FFC800]">
            {formatBRL(totalInventoryValue)}
          </p>
          <p className="mt-1 text-[11px] text-[#8E8E8E]">
            {inventoryItems.length} insumos cadastrados
          </p>
        </div>
      </div>

      {/* Abas + Ações */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[#262626] bg-[#141414] p-1 text-xs font-semibold">
          {(
            [
              ['items', 'Insumos'],
              ['movements', 'Movimentações'],
              ['recipes', 'Ficha Técnica'],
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

        {can('inventory', 'create') && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setMovItemId(inventoryItems[0]?.id ?? '');
                setMovModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#FFC800]/40 bg-[#FFC800]/10 px-3.5 py-2 text-xs font-bold text-[#FFC800] hover:bg-[#FFC800]/20"
            >
              <ArrowDownUp className="h-4 w-4" />
              Movimentar Estoque
            </button>
            <button
              type="button"
              onClick={() => setItemModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-4 py-2 text-xs font-extrabold text-[#080808] hover:bg-[#F4B900]"
            >
              <Plus className="h-4 w-4" />
              Novo Insumo
            </button>
          </div>
        )}
      </div>

      {/* ABA INSUMOS */}
      {tab === 'items' && (
        <div className="space-y-3">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A7A7A]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar insumo ou fornecedor..."
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#161616] py-2 pl-9 pr-3 text-xs text-white focus:border-[#FFC800] focus:outline-none"
            />
          </div>

          {filteredItems.length === 0 ? (
            <AdminEmptyState
              title="Nenhum insumo cadastrado"
              description="Cadastre ingredientes, embalagens e bebidas para controlar o estoque e receber avisos de reposição."
              icon={<Boxes className="h-6 w-6" />}
            />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[#262626] bg-[#161616]">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#242424] bg-[#121212] text-[11px] font-semibold text-[#8E8E8E]">
                    <th className="px-4 py-3">Insumo</th>
                    <th className="px-4 py-3">Fornecedor</th>
                    <th className="px-4 py-3">Saldo Atual</th>
                    <th className="px-4 py-3">Mínimo</th>
                    <th className="px-4 py-3">Custo Unit.</th>
                    <th className="px-4 py-3">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#202020]">
                  {filteredItems.map((item) => {
                    const isZero = item.currentQuantity <= 0;
                    const isLow = !isZero && item.currentQuantity <= item.minimumQuantity;
                    return (
                      <tr key={item.id} className="hover:bg-[#1C1C1C]">
                        <td className="px-4 py-3">
                          <p className="font-bold text-white">{item.name}</p>
                          <p className="text-[11px] text-[#8E8E8E]">{item.description}</p>
                        </td>
                        <td className="px-4 py-3 text-[#CFCFCF]">{item.supplier}</td>
                        <td className="px-4 py-3 font-extrabold tabular-nums text-white">
                          {item.currentQuantity} {item.unit}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-[#A5A5A5]">
                          {item.minimumQuantity} {item.unit}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-[#FFC800]">
                          {formatBRL(item.unitCost)}
                        </td>
                        <td className="px-4 py-3">
                          {isZero ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#EF4444]/20 px-2.5 py-0.5 text-[11px] font-bold text-[#F87171]">
                              <AlertTriangle className="h-3 w-3" /> Sem Estoque
                            </span>
                          ) : isLow ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                              <AlertTriangle className="h-3 w-3" /> Estoque Baixo
                            </span>
                          ) : (
                            <span className="rounded-full bg-[#16C75B]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#22E06B]">
                              Normal
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ABA MOVIMENTAÇÕES */}
      {tab === 'movements' && (
        <div className="overflow-x-auto rounded-2xl border border-[#262626] bg-[#161616]">
          {inventoryMovements.length === 0 ? (
            <div className="p-6">
              <AdminEmptyState
                title="Sem movimentações registradas"
                description="Entradas, saídas, perdas e contagens de inventário aparecerão aqui."
              />
            </div>
          ) : (
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#242424] bg-[#121212] text-[11px] font-semibold text-[#8E8E8E]">
                  <th className="px-4 py-3">Data/Hora</th>
                  <th className="px-4 py-3">Insumo</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Variação</th>
                  <th className="px-4 py-3">Motivo</th>
                  <th className="px-4 py-3">Responsável</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#202020]">
                {inventoryMovements.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 tabular-nums text-[#A5A5A5]">
                      {formatDateTimeBR(m.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-bold text-white">{m.itemName}</td>
                    <td className="px-4 py-3 text-[#D4D4D4]">{MOVEMENT_LABELS[m.type]}</td>
                    <td
                      className={`px-4 py-3 font-extrabold tabular-nums ${
                        m.quantityDelta >= 0 ? 'text-[#22E06B]' : 'text-[#F87171]'
                      }`}
                    >
                      {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta} {m.unit}
                    </td>
                    <td className="px-4 py-3 text-[#BDBDBD]">{m.reason}</td>
                    <td className="px-4 py-3 text-[#A5A5A5]">{m.performedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* ABA FICHA TÉCNICA */}
      {tab === 'recipes' && (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-2xl border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-4 py-3 text-xs text-blue-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Controle das receitas:</strong> a ficha técnica mostra quanto de cada
              ingrediente vai em cada lanche e ajuda a calcular o custo estimado por porção.
            </span>
          </div>

          {productRecipes.length === 0 ? (
            <AdminEmptyState
              title="Nenhuma ficha técnica cadastrada"
              description="Relacione os ingredientes de cada lanche para acompanhar o custo de preparo."
              icon={<ClipboardList className="h-6 w-6" />}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {productRecipes.map((recipe) => {
                const estimatedCost = roundMoney(
                  recipe.ingredients.reduce((acc, ing) => {
                    const inv = inventoryItems.find((i) => i.id === ing.itemId);
                    return acc + (inv ? inv.unitCost * ing.quantity : 0);
                  }, 0)
                );

                return (
                  <div
                    key={recipe.productId}
                    className="rounded-2xl border border-[#262626] bg-[#161616] p-5"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#242424] pb-3">
                      <h3 className="font-display text-sm font-bold text-white">
                        {recipe.productName}
                      </h3>
                      <span className="rounded-full bg-[#FFC800]/15 px-2.5 py-0.5 text-xs font-bold text-[#FFC800]">
                        Custo est.: {formatBRL(estimatedCost)}
                      </span>
                    </div>
                    <ul className="mt-3 space-y-2 text-xs">
                      {recipe.ingredients.map((ing) => (
                        <li
                          key={ing.itemId}
                          className="flex items-center justify-between rounded-xl bg-[#111111] px-3 py-2"
                        >
                          <span className="text-[#E5E5E5]">{ing.itemName}</span>
                          <span className="font-bold tabular-nums text-[#FFC800]">
                            {ing.quantity} {ing.unit}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal Novo Insumo */}
      <AdminModal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title="Cadastrar Insumo"
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setItemModalOpen(false)}
              className="rounded-xl border border-[#2E2E2E] bg-[#1A1A1A] px-4 py-2 text-xs text-[#D4D4D4]"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleCreateItem}
              className="rounded-xl bg-[#FFC800] px-5 py-2 text-xs font-extrabold text-[#080808]"
            >
              Salvar Insumo
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Nome *</label>
            <input
              type="text"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="Ex: Queijo Cheddar Fatiado"
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Descrição</label>
            <input
              type="text"
              value={itemDesc}
              onChange={(e) => setItemDesc(e.target.value)}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Unidade</label>
            <select
              value={itemUnit}
              onChange={(e) => setItemUnit(e.target.value as StockUnit)}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            >
              {(['un', 'kg', 'g', 'L', 'ml', 'cx', 'pct'] as StockUnit[]).map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Fornecedor</label>
            <input
              type="text"
              value={itemSupplier}
              onChange={(e) => setItemSupplier(e.target.value)}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Qtd. Atual</label>
            <input
              type="text"
              value={itemQty}
              onChange={(e) => setItemQty(e.target.value)}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Qtd. Mínima</label>
            <input
              type="text"
              value={itemMin}
              onChange={(e) => setItemMin(e.target.value)}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
              Custo Unitário (R$)
            </label>
            <input
              type="text"
              value={itemCost}
              onChange={(e) => setItemCost(e.target.value)}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            />
          </div>
        </div>
      </AdminModal>

      {/* Modal Movimentação */}
      <AdminModal
        open={movModalOpen}
        onClose={() => setMovModalOpen(false)}
        title="Registrar Movimentação de Estoque"
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setMovModalOpen(false)}
              className="rounded-xl border border-[#2E2E2E] bg-[#1A1A1A] px-4 py-2 text-xs text-[#D4D4D4]"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleRecordMovement}
              className="rounded-xl bg-[#FFC800] px-5 py-2 text-xs font-extrabold text-[#080808]"
            >
              Confirmar
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Insumo</label>
            <select
              value={movItemId}
              onChange={(e) => setMovItemId(e.target.value)}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            >
              {inventoryItems.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} (Saldo: {i.currentQuantity} {i.unit})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Tipo</label>
            <select
              value={movType}
              onChange={(e) => setMovType(e.target.value as StockMovementType)}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            >
              {(Object.keys(MOVEMENT_LABELS) as StockMovementType[]).map((k) => (
                <option key={k} value={k}>
                  {MOVEMENT_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Quantidade *</label>
            <input
              type="text"
              value={movQty}
              onChange={(e) => setMovQty(e.target.value)}
              placeholder="Ex: 10"
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Motivo / Nota</label>
            <input
              type="text"
              value={movReason}
              onChange={(e) => setMovReason(e.target.value)}
              placeholder="Ex: Compra semanal / Contagem"
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            />
          </div>
        </div>
      </AdminModal>
    </div>
  );
}
