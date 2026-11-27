import {
  BarChart3,
  Bot,
  Boxes,
  ChefHat,
  ClipboardList,
  Crown,
  DollarSign,
  Home,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShoppingCart,
  Store,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { NavLink } from 'react-router-dom';
import { BRAND_FALLBACK_IMAGES } from '../../../data/fallbackImages';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import { preloadAdminModule } from '../../modulePreload';
import type { AdminModuleId } from '../../types';

interface NavItemConfig {
  id: AdminModuleId;
  label: string;
  to: string;
  end?: boolean;
  icon: ComponentType<{ className?: string }>;
}

const NAV_GROUPS: Array<{ title: string; items: NavItemConfig[] }> = [
  {
    title: 'Operação',
    items: [
      { id: 'dashboard', label: 'Visão Geral', to: '/admin', end: true, icon: Home },
      { id: 'orders', label: 'Pedidos', to: '/admin/pedidos', icon: ShoppingCart },
      { id: 'kitchen', label: 'Cozinha', to: '/admin/cozinha', icon: ChefHat },
      { id: 'whatsapp', label: 'WhatsApp', to: '/admin/whatsapp', icon: MessageCircle },
    ],
  },
  {
    title: 'Gestão',
    items: [
      { id: 'catalog', label: 'Cardápio', to: '/admin/cardapio', icon: ClipboardList },
      { id: 'inventory', label: 'Estoque', to: '/admin/estoque', icon: Boxes },
      { id: 'finance', label: 'Financeiro', to: '/admin/financeiro', icon: DollarSign },
      { id: 'customers', label: 'Clientes', to: '/admin/clientes', icon: Users },
      { id: 'reports', label: 'Relatórios', to: '/admin/relatorios', icon: BarChart3 },
    ],
  },
  {
    title: 'Configurações',
    items: [
      { id: 'team', label: 'Equipe', to: '/admin/equipe', icon: UsersRound },
      { id: 'store', label: 'Minha Loja', to: '/admin/minha-loja', icon: Store },
      { id: 'assistant', label: 'Assistente IA', to: '/admin/assistente-ia', icon: Bot },
      { id: 'settings', label: 'Configurações', to: '/admin/configuracoes', icon: Settings },
      { id: 'subscription', label: 'Meu Plano', to: '/admin/meu-plano', icon: Crown },
    ],
  },
];

interface AdminSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function AdminSidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: AdminSidebarProps) {
  const { can } = useAdminAuth();
  const { pendingOrdersCount, unreadWhatsAppCount, lowStockCount } = useAdminStore();

  function getBadgeCount(id: AdminModuleId): number {
    if (id === 'orders') return pendingOrdersCount;
    if (id === 'whatsapp') return unreadWhatsAppCount;
    if (id === 'inventory') return lowStockCount;
    return 0;
  }

  const sidebarContent = (isMobileDrawer: boolean) => {
    const compact = !isMobileDrawer && collapsed;

    return (
      <div className="flex h-full flex-col bg-[#0E0E0E] text-white">
        {/* Cabeçalho com logotipo oficial */}
        <div
          className={`flex items-center border-b border-[#1E1E1E] px-4 py-4 ${
            compact ? 'justify-center' : 'justify-between'
          }`}
        >
          <NavLink
            to="/admin"
            onClick={isMobileDrawer ? onCloseMobile : undefined}
            className="flex items-center gap-2.5 focus-visible:rounded-lg"
            title="Lanchonete Martins — Painel Administrativo"
          >
            <img
              src={BRAND_FALLBACK_IMAGES.logo}
              alt="Lanchonete Martins"
              className={compact ? 'h-9 w-9 object-contain' : 'h-14 w-auto object-contain'}
            />
          </NavLink>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Fechar menu"
              className="rounded-xl border border-[#262626] bg-[#161616] p-2 text-[#A5A5A5] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            !compact && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Recolher barra lateral"
                title="Recolher menu"
                className="rounded-lg p-1.5 text-[#7A7A7A] transition hover:bg-[#1B1B1B] hover:text-white"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        {!isMobileDrawer && compact && (
          <div className="flex justify-center border-b border-[#1A1A1A] py-2">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expandir barra lateral"
              title="Expandir menu"
              className="rounded-lg p-1.5 text-[#8E8E8E] transition hover:bg-[#1B1B1B] hover:text-[#FFC800]"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Navegação agrupada */}
        <nav
          aria-label="Navegação do painel administrativo"
          className="no-scrollbar flex-1 space-y-2 overflow-y-auto px-3 py-3"
        >
          {NAV_GROUPS.map((group, groupIndex) => {
            const visibleItems = group.items.filter((item) => can(item.id, 'view'));
            if (visibleItems.length === 0) return null;

            return (
              <div
                key={group.title}
                className={groupIndex > 0 ? 'border-t border-[#1D1D1D] pt-2.5' : ''}
              >
                {!compact && (
                  <p className="mb-1.5 px-3 text-[10px] font-bold tracking-wider text-[#666666] uppercase">
                    {group.title}
                  </p>
                )}
                <ul className="space-y-1">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const badge = getBadgeCount(item.id);

                    return (
                      <li key={item.id}>
                        <NavLink
                          to={item.to}
                          end={item.end}
                          onClick={isMobileDrawer ? onCloseMobile : undefined}
                          onMouseEnter={() => preloadAdminModule(item.to)}
                          onFocus={() => preloadAdminModule(item.to)}
                          onTouchStart={() => preloadAdminModule(item.to)}
                          title={compact ? item.label : undefined}
                          className={({ isActive }) =>
                            `group relative flex items-center rounded-xl transition-[background-color,color,box-shadow,transform] duration-200 ease-out active:scale-[0.98] ${
                              compact
                                ? 'justify-center px-2 py-2.5'
                                : 'justify-between gap-3 px-3.5 py-2.5'
                            } ${
                              isActive
                                ? 'bg-[#FFC800] font-bold text-[#080808] shadow-md shadow-[#FFC800]/15'
                                : 'font-medium text-[#BDBDBD] hover:bg-[#191919] hover:text-white'
                            }`
                          }
                        >
                          {({ isActive }) => (
                            <>
                              <span className="flex min-w-0 items-center gap-3">
                                <Icon
                                  className={`h-[18px] w-[18px] shrink-0 transition-colors duration-200 ${
                                    isActive
                                      ? 'text-[#080808]'
                                      : 'text-[#8C8C8C] group-hover:text-[#FFC800]'
                                  }`}
                                />
                                {!compact && (
                                  <span className="truncate text-[13.5px]">{item.label}</span>
                                )}
                              </span>

                              {badge > 0 && (
                                <span
                                  className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-extrabold leading-none ${
                                    compact ? 'absolute right-1 top-1 h-4 min-w-4 text-[9px]' : ''
                                  } ${
                                    isActive
                                      ? 'bg-[#080808] text-[#FFC800]'
                                      : item.id === 'inventory'
                                        ? 'bg-amber-500/20 text-amber-300'
                                        : 'bg-[#EF4444] text-white'
                                  }`}
                                >
                                  {badge}
                                </span>
                              )}
                            </>
                          )}
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        {/* Card inferior da marca (fiel à referência) */}
        {!compact && (
          <div className="border-t border-[#1D1D1D] p-3">
            <div className="relative flex items-center justify-between gap-2 overflow-hidden rounded-2xl border border-[#262626] bg-gradient-to-br from-[#1A1A1A] to-[#111111] px-3.5 py-3">
              <div className="relative z-10 max-w-[120px]">
                <p className="font-display text-[12px] font-bold italic leading-snug text-[#F2F2F2]">
                  Obrigado por fazer parte da nossa história!
                </p>
              </div>
              <img
                src="/images/products/hamburguer-bacon-supreme.webp"
                alt="Hambúrguer artesanal Martins"
                className="h-14 w-14 shrink-0 rounded-xl object-cover shadow-lg shadow-black/60"
              />
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sidebar Fixa */}
      <aside
        className={`hidden shrink-0 border-r border-[#1F1F1F] transition-[width] duration-200 lg:block ${
          collapsed ? 'w-[76px]' : 'w-[248px]'
        }`}
      >
        <div className="sticky top-0 h-dvh">{sidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="animate-fade-in fixed inset-0 z-50 flex bg-black/75 backdrop-blur-xs lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseMobile();
          }}
        >
          <div className="animate-slide-in-left h-full w-[268px] border-r border-[#242424] shadow-2xl">
            {sidebarContent(true)}
          </div>
        </div>
      )}
    </>
  );
}
