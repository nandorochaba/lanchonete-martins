import { Menu, ShoppingCart, MessageCircle, Info } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { useCart } from '../../contexts/CartContext';
import { useCatalog } from '../../contexts/CatalogContext';
import { formatBRL } from '../../utils/currency';
import { buildWhatsAppSupportUrl } from '../../utils/whatsapp';

interface HeaderProps {
  onOpenMenu: () => void;
}

export function Header({ onOpenMenu }: HeaderProps) {
  const { settings, hasLoaded } = useCatalog();
  const { totals, badgePulseKey, openCart } = useCart();
  const supportUrl = buildWhatsAppSupportUrl(settings);

  return (
    <header className="sticky top-0 z-40 border-b border-[#242424] bg-[#090909]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:h-[72px] sm:px-6 lg:px-8">
        {/* Esquerda: Menu + Logotipo Oficial */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Abrir menu de navegação"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#2A2A2A] bg-[#151515] text-white transition hover:border-[#FFC400]/50 hover:text-[#FFC400] active:scale-95"
          >
            <Menu className="h-5 w-5" />
          </button>

          <Link
            to="/"
            aria-label={`${settings.name} — Ir para a página inicial`}
            className="group flex items-center gap-2.5 focus-visible:rounded-lg"
          >
            <img
              src={settings.logoUrl}
              alt={settings.name}
              className="h-10 w-auto object-contain transition duration-200 group-hover:scale-[1.03] sm:h-12"
            />
          </Link>
        </div>

        {/* Centro: Navegação Desktop */}
        <nav aria-label="Navegação principal" className="hidden items-center gap-1 lg:flex">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `rounded-xl px-4 py-2 text-sm font-medium transition ${
                isActive
                  ? 'bg-[#FFC400]/12 text-[#FFC400]'
                  : 'text-[#D4D4D4] hover:bg-[#181818] hover:text-white'
              }`
            }
          >
            Início
          </NavLink>
          <NavLink
            to="/cardapio"
            className={({ isActive }) =>
              `rounded-xl px-4 py-2 text-sm font-medium transition ${
                isActive
                  ? 'bg-[#FFC400]/12 text-[#FFC400]'
                  : 'text-[#D4D4D4] hover:bg-[#181818] hover:text-white'
              }`
            }
          >
            Cardápio
          </NavLink>
          <NavLink
            to="/meus-pedidos"
            className={({ isActive }) =>
              `rounded-xl px-4 py-2 text-sm font-medium transition ${
                isActive
                  ? 'bg-[#FFC400]/12 text-[#FFC400]'
                  : 'text-[#D4D4D4] hover:bg-[#181818] hover:text-white'
              }`
            }
          >
            Meus Pedidos
          </NavLink>

          {supportUrl ? (
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium text-[#D4D4D4] transition hover:bg-[#181818] hover:text-[#FFC400]"
            >
              <MessageCircle className="h-4 w-4 text-[#FFC400]" />
              Suporte
            </a>
          ) : (
            <a
              href="/#informacoes"
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium text-[#D4D4D4] transition hover:bg-[#181818] hover:text-[#FFC400]"
            >
              <Info className="h-4 w-4 text-[#FFC400]" />
              Informações
            </a>
          )}
        </nav>

        {/* Direita: Status real da API + Carrinho */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          {hasLoaded && (
            <div
              className={`hidden items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold sm:flex ${
                settings.isOpen
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  settings.isOpen ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <span>{settings.isOpen ? 'Aberta agora' : 'Fechada no momento'}</span>
            </div>
          )}

          <button
            type="button"
            onClick={openCart}
            aria-label={`Abrir carrinho de compras com ${totals.itemsCount} ${
              totals.itemsCount === 1 ? 'item' : 'itens'
            }`}
            className="relative inline-flex h-11 items-center gap-2.5 rounded-full border border-[#303030] bg-[#151515] px-3.5 text-white transition hover:border-[#FFC400]/60 hover:bg-[#1D1D1D] active:scale-95 sm:px-4"
          >
            <div className="relative">
              <ShoppingCart className="h-5 w-5 text-white" />
              <span
                key={badgePulseKey}
                className={`animate-badge-pop absolute -right-2.5 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-extrabold leading-none ${
                  totals.itemsCount > 0
                    ? 'bg-[#FFC400] text-[#090909]'
                    : 'bg-[#2B2B2B] text-[#D4D4D4]'
                }`}
              >
                {totals.itemsCount}
              </span>
            </div>

            {totals.itemsCount > 0 && (
              <span className="hidden text-sm font-bold tabular-nums text-[#FFC400] sm:inline">
                {formatBRL(totals.subtotal)}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
