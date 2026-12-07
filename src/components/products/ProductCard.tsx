import { ShoppingCart, SlidersHorizontal, Ban } from 'lucide-react';
import { useCart } from '../../contexts/CartContext';
import { useCatalog } from '../../contexts/CatalogContext';
import { useToast } from '../../contexts/ToastContext';
import type { Product } from '../../types';
import { formatBRL } from '../../utils/currency';
import {
  getAvailableAddonGroups,
  getProductStartingPrice,
} from '../../utils/pricing';
import { SmartImage } from '../ui/SmartImage';

interface ProductCardProps {
  product: Product;
  onOpenDetails: (product: Product) => void;
  compact?: boolean;
}

export function ProductCard({
  product,
  onOpenDetails,
  compact = false,
}: ProductCardProps) {
  const { addItem } = useCart();
  const { getCategoryById } = useCatalog();
  const { showToast } = useToast();

  const category = getCategoryById(product.categoryId);
  const startingPrice = getProductStartingPrice(product);
  const addonGroups = getAvailableAddonGroups(product);
  const hasRequiredOptions = Boolean(product.requiresOptionSelection);
  const hasRequiredAddonGroup = addonGroups.some((g) => g.isRequired || g.minSelection > 0);
  const mustOpenModal = hasRequiredOptions || hasRequiredAddonGroup;
  const isCustomizable = hasRequiredOptions || addonGroups.length > 0;

  function handleActionClick(e: React.MouseEvent<HTMLButtonElement>) {
    e.stopPropagation();

    if (!product.available) return;

    if (mustOpenModal) {
      onOpenDetails(product);
      return;
    }

    addItem({
      product,
      categoryName: category?.name ?? '',
      selectedOption: null,
      selectedAddons: [],
      quantity: 1,
      notes: '',
    });

    showToast(`${product.name} adicionado`, {
      description: `${formatBRL(product.price)} • Clique no carrinho para revisar.`,
    });
  }

  return (
    <article
      className={`group relative flex flex-col overflow-hidden rounded-2xl border border-[#2A2A2A] bg-[#151515] transition duration-200 ${
        product.available
          ? 'hover:-translate-y-0.5 hover:border-[#FFC400]/50 hover:shadow-xl hover:shadow-black/50'
          : 'opacity-65'
      }`}
    >
      <button
        type="button"
        onClick={() => onOpenDetails(product)}
        className="flex flex-1 flex-col text-left focus-visible:outline-none"
        aria-label={`Ver detalhes de ${product.name}`}
      >
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#111111]">
          <SmartImage
            src={product.image}
            alt={product.name}
            containerClassName="h-full w-full"
            className={`h-full w-full object-cover transition duration-300 ${
              product.available ? 'group-hover:scale-105' : 'grayscale'
            }`}
          />

          <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
            {isCustomizable && product.available && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#090909]/85 px-2 py-0.5 text-[11px] font-semibold text-[#FFC400] backdrop-blur-sm">
                <SlidersHorizontal className="h-3 w-3" />
                Personalizável
              </span>
            )}
            {!product.available && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-red-950/90 px-2 py-0.5 text-[11px] font-semibold text-red-200 backdrop-blur-sm">
                <Ban className="h-3 w-3" />
                Indisponível
              </span>
            )}
          </div>
        </div>

        <div className={`flex flex-1 flex-col ${compact ? 'p-3 sm:p-4' : 'p-3.5 sm:p-4'}`}>
          <h3
            className={`font-display font-bold leading-snug text-white transition group-hover:text-[#FFC400] ${
              compact ? 'text-sm sm:text-base' : 'text-base'
            }`}
          >
            {product.name}
          </h3>

          {product.description && (
            <p
              className={`mt-1.5 line-clamp-2 flex-1 leading-relaxed text-[#A5A5A5] ${
                compact ? 'text-xs sm:text-[13px]' : 'text-[13px]'
              }`}
            >
              {product.description}
            </p>
          )}

          <div className="mt-3 flex items-baseline gap-1.5">
            {hasRequiredOptions && (
              <span className="text-[11px] font-medium text-[#A5A5A5]">A partir de</span>
            )}
            <span className="font-display text-base font-extrabold tabular-nums text-[#FFC400] sm:text-lg">
              {formatBRL(startingPrice)}
            </span>
          </div>
        </div>
      </button>

      <div className={`${compact ? 'px-3 pb-3 sm:px-4 sm:pb-4' : 'px-3.5 pb-3.5 sm:px-4 sm:pb-4'}`}>
        <button
          type="button"
          onClick={handleActionClick}
          disabled={!product.available}
          className={`flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-extrabold transition active:scale-[0.98] sm:text-sm ${
            product.available
              ? 'bg-[#FFC400] text-[#090909] hover:bg-[#E5A900]'
              : 'cursor-not-allowed bg-[#262626] text-[#808080]'
          }`}
        >
          {product.available ? (
            mustOpenModal ? (
              <>
                <SlidersHorizontal className="h-4 w-4 shrink-0" />
                <span>{product.slug === 'acai' ? 'Montar meu Açaí' : 'Escolher opções'}</span>
              </>
            ) : (
              <>
                <ShoppingCart className="h-4 w-4 shrink-0" />
                <span>Adicionar</span>
              </>
            )
          ) : (
            <span>Indisponível</span>
          )}
        </button>
      </div>
    </article>
  );
}
