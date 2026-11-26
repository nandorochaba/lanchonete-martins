import { ShoppingCart } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useCart } from '../../contexts/CartContext';
import { formatBRL } from '../../utils/currency';

export function FloatingCartButton() {
  const { totals, isCartOpen, openCart, badgePulseKey } = useCart();
  const location = useLocation();

  if (totals.itemsCount === 0 || isCartOpen || location.pathname === '/finalizar') {
    return null;
  }

  return (
    <div className="fixed bottom-20 right-4 z-30 md:bottom-6 md:right-6">
      <button
        type="button"
        onClick={openCart}
        aria-label={`Ver carrinho com ${totals.itemsCount} ${
          totals.itemsCount === 1 ? 'item' : 'itens'
        }, total ${formatBRL(totals.total)}`}
        className="animate-scale-in group flex items-center gap-3 rounded-full bg-[#FFC400] py-3 pl-4 pr-5 text-[#090909] shadow-[0_10px_30px_rgba(255,196,0,0.32)] transition hover:bg-[#E5A900] active:scale-95"
      >
        <div className="relative flex items-center">
          <ShoppingCart className="h-5 w-5 stroke-[2.4]" />
          <span
            key={badgePulseKey}
            className="animate-badge-pop absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#090909] px-1 text-[11px] font-extrabold text-[#FFC400]"
          >
            {totals.itemsCount}
          </span>
        </div>

        <div className="flex flex-col text-left leading-tight">
          <span className="text-[11px] font-bold uppercase tracking-wide opacity-80">
            Ver pedido
          </span>
          <span className="font-display text-sm font-extrabold tabular-nums">
            {formatBRL(totals.total)}
          </span>
        </div>
      </button>
    </div>
  );
}
