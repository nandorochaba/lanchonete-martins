import { Download, Eye, EyeOff, MapPin, Phone, Search, Shield, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatBRL } from '../../../utils/currency';
import { OrderStatusBadge } from '../../components/ui/AdminBadge';
import { AdminEmptyState, AdminIntegrationBanner } from '../../components/ui/AdminEmptyState';
import { AdminDrawer } from '../../components/ui/AdminModal';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import type { AdminCustomer } from '../../types';
import { formatDateBR, formatPhoneBR, maskPhoneLGPD } from '../../utils/datetime';
import { downloadCsv } from '../../utils/exportCsv';

export function CustomersPage() {
  const { mode, setMode, isLiveAuthenticated, customers, orders } = useAdminStore();
  const { can } = useAdminAuth();

  const [search, setSearch] = useState('');
  const [segment, setSegment] = useState<'all' | 'recorrente' | 'vip' | 'inativo'>('all');
  const [revealPii, setRevealPii] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<AdminCustomer | null>(null);

  const canRevealPii = can('customers', 'edit') || can('customers', 'admin');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (segment !== 'all' && !c.tags.includes(segment)) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.phone.includes(q.replace(/\D/g, ''))) {
        return false;
      }
      return true;
    });
  }, [customers, segment, search]);

  const customerOrders = useMemo(() => {
    if (!selectedCustomer) return [];
    const digits = selectedCustomer.phone.replace(/\D/g, '');
    return orders.filter((o) => o.customerPhone.replace(/\D/g, '') === digits);
  }, [selectedCustomer, orders]);

  function handleExportCsv() {
    downloadCsv(
      `clientes-lanchonete-martins-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Nome', 'Telefone', 'Bairro', 'Pedidos', 'Total Gasto (R$)', 'Último Pedido'],
      filtered.map((c) => [
        c.name,
        revealPii && canRevealPii ? formatPhoneBR(c.phone) : maskPhoneLGPD(c.phone),
        c.neighborhood ?? '',
        c.ordersCount,
        c.totalSpent.toFixed(2).replace('.', ','),
        formatDateBR(c.lastOrderAt),
      ])
    );
  }

  return (
    <div className="space-y-5">
      {mode === 'live' && !isLiveAuthenticated && (
        <AdminIntegrationBanner
          isDemo={false}
          title="Entre na sua conta para ver seus clientes"
          description="A lista de clientes é montada automaticamente a partir dos pedidos da lanchonete."
          onSwitchDemo={() => setMode('demo')}
        />
      )}

      {/* Barra de privacidade + Exportação */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-white">Clientes & Recorrência</h2>
          <p className="inline-flex items-center gap-1.5 text-xs text-[#9C9C9C]">
            <Shield className="h-3.5 w-3.5 text-[#FFC800]" />
            Telefones ocultados por padrão para proteger a privacidade dos clientes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canRevealPii && (
            <button
              type="button"
              onClick={() => setRevealPii((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2A2A2A] bg-[#161616] px-3 py-2 text-xs font-semibold text-[#D4D4D4] hover:border-[#FFC800] hover:text-white"
            >
              {revealPii ? <EyeOff className="h-4 w-4 text-[#FFC800]" /> : <Eye className="h-4 w-4" />}
              {revealPii ? 'Ocultar Telefones' : 'Mostrar Telefones'}
            </button>
          )}
          {canRevealPii && filtered.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-4 py-2 text-xs font-extrabold text-[#080808] hover:bg-[#F4B900]"
            >
              <Download className="h-4 w-4" />
              Exportar Planilha (CSV)
            </button>
          )}
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#242424] bg-[#161616] p-3.5">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A7A7A]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente por nome ou telefone..."
            className="w-full rounded-xl border border-[#2B2B2B] bg-[#0F0F0F] py-2 pl-9 pr-3 text-xs text-white focus:border-[#FFC800] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {(
            [
              ['all', 'Todos'],
              ['recorrente', 'Recorrentes'],
              ['vip', 'VIP'],
              ['inativo', 'Inativos (+14d)'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSegment(key)}
              className={`rounded-xl px-3 py-1.5 font-semibold transition ${
                segment === key
                  ? 'bg-[#FFC800] font-bold text-[#080808]'
                  : 'bg-[#1E1E1E] text-[#A5A5A5] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tabela */}
      {filtered.length === 0 ? (
        <AdminEmptyState
          title="Nenhum cliente encontrado"
          description="Os clientes aparecerão aqui automaticamente conforme os pedidos forem registrados."
          icon={<Users className="h-6 w-6" />}
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#262626] bg-[#161616]">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#242424] bg-[#121212] text-[11px] font-semibold text-[#8E8E8E]">
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Telefone</th>
                <th className="px-4 py-3">Bairro</th>
                <th className="px-4 py-3">Pedidos</th>
                <th className="px-4 py-3">Total Gasto</th>
                <th className="px-4 py-3">Último Pedido</th>
                <th className="px-4 py-3">Perfil</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#202020]">
              {filtered.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setSelectedCustomer(c)}
                  className="cursor-pointer transition hover:bg-[#1E1E1E]"
                >
                  <td className="px-4 py-3 font-bold text-white">{c.name}</td>
                  <td className="px-4 py-3 tabular-nums text-[#CFCFCF]">
                    {revealPii && canRevealPii ? formatPhoneBR(c.phone) : maskPhoneLGPD(c.phone)}
                  </td>
                  <td className="px-4 py-3 text-[#A5A5A5]">{c.neighborhood || 'Retirada'}</td>
                  <td className="px-4 py-3 font-bold tabular-nums text-white">{c.ordersCount}</td>
                  <td className="px-4 py-3 font-bold tabular-nums text-[#FFC800]">
                    {formatBRL(c.totalSpent)}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-[#A5A5A5]">
                    {formatDateBR(c.lastOrderAt)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {c.tags.map((tag) => (
                        <span
                          key={tag}
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            tag === 'vip'
                              ? 'bg-[#FFC800]/20 text-[#FFC800]'
                              : tag === 'recorrente'
                                ? 'bg-[#16C75B]/15 text-[#22E06B]'
                                : tag === 'inativo'
                                  ? 'bg-[#EF4444]/15 text-[#F87171]'
                                  : 'bg-[#262626] text-[#A5A5A5]'
                          }`}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Drawer Histórico do Cliente */}
      <AdminDrawer
        open={Boolean(selectedCustomer)}
        onClose={() => setSelectedCustomer(null)}
        title={selectedCustomer?.name ?? ''}
        subtitle="Histórico de consumo e relacionamento"
      >
        {selectedCustomer && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-[#242424] bg-[#181818] p-3">
                <p className="text-[11px] text-[#8E8E8E]">Pedidos</p>
                <p className="mt-1 font-display text-lg font-extrabold text-white">
                  {selectedCustomer.ordersCount}
                </p>
              </div>
              <div className="rounded-xl border border-[#242424] bg-[#181818] p-3">
                <p className="text-[11px] text-[#8E8E8E]">Total Gasto</p>
                <p className="mt-1 font-display text-lg font-extrabold text-[#FFC800]">
                  {formatBRL(selectedCustomer.totalSpent)}
                </p>
              </div>
              <div className="rounded-xl border border-[#242424] bg-[#181818] p-3">
                <p className="text-[11px] text-[#8E8E8E]">Ticket Médio</p>
                <p className="mt-1 font-display text-lg font-extrabold text-white">
                  {formatBRL(selectedCustomer.averageTicket)}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[#242424] bg-[#181818] p-4 space-y-2 text-xs">
              <p className="inline-flex items-center gap-2 text-[#D4D4D4]">
                <Phone className="h-3.5 w-3.5 text-[#FFC800]" />
                {revealPii && canRevealPii
                  ? formatPhoneBR(selectedCustomer.phone)
                  : maskPhoneLGPD(selectedCustomer.phone)}
              </p>
              <p className="inline-flex items-center gap-2 text-[#D4D4D4]">
                <MapPin className="h-3.5 w-3.5 text-[#FFC800]" />
                {selectedCustomer.address
                  ? `${selectedCustomer.address}${selectedCustomer.neighborhood ? ` — ${selectedCustomer.neighborhood}` : ''}`
                  : 'Sem endereço registrado'}
              </p>
              <p className="text-[#8E8E8E]">
                Cliente desde {formatDateBR(selectedCustomer.firstOrderAt)}
              </p>
            </div>

            {selectedCustomer.favoriteItems.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-bold text-white">Produtos Favoritos</p>
                <div className="flex flex-wrap gap-1.5">
                  {selectedCustomer.favoriteItems.map((item) => (
                    <span
                      key={item}
                      className="rounded-full border border-[#FFC800]/30 bg-[#FFC800]/10 px-3 py-1 text-xs font-semibold text-[#FFC800]"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div>
              <p className="mb-2 text-xs font-bold text-white">
                Pedidos Anteriores ({customerOrders.length})
              </p>
              <div className="space-y-2">
                {customerOrders.map((o) => (
                  <div
                    key={o.id}
                    className="rounded-xl border border-[#242424] bg-[#181818] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">
                        #{o.orderNumber} • {formatDateBR(o.createdAt)}
                      </span>
                      <OrderStatusBadge status={o.status} compact />
                    </div>
                    <p className="mt-1 text-[#A5A5A5]">
                      {o.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}
                    </p>
                    <p className="mt-1 font-bold text-[#FFC800]">{formatBRL(o.total)}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </AdminDrawer>
    </div>
  );
}
