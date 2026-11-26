import { ChevronRight, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCatalog } from '../../contexts/CatalogContext';
import type { Product } from '../../types';
import { ProductCard } from './ProductCard';

interface FeaturedProductsProps {
  onOpenProduct: (product: Product) => void;
}

export function FeaturedProducts({ onOpenProduct }: FeaturedProductsProps) {
  const { featuredProducts, isLoading } = useCatalog();

  if (isLoading) {
    return (
      <section aria-label="Carregando destaques" className="mt-9">
        <div className="mb-4 skeleton-shimmer h-7 w-48 rounded-lg" />
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="skeleton-shimmer h-72 rounded-2xl" />
          ))}
        </div>
      </section>
    );
  }

  if (featuredProducts.length === 0) return null;

  return (
    <section aria-labelledby="featured-heading" className="mt-9 sm:mt-11">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FFC400]/15 text-[#FFC400]">
            <Star className="h-4.5 w-4.5 fill-[#FFC400]" />
          </span>
          <div>
            <h2
              id="featured-heading"
              className="font-display text-lg font-extrabold tracking-tight text-white sm:text-xl"
            >
              Destaques da Martins
            </h2>
            <p className="text-xs text-[#A5A5A5] sm:text-sm">
              Os queridinhos do nosso cardápio
            </p>
          </div>
        </div>

        <Link
          to="/cardapio"
          className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[#FFC400] transition hover:text-[#E5A900] sm:text-sm"
        >
          Ver todos
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {featuredProducts.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            onOpenDetails={onOpenProduct}
            compact
          />
        ))}
      </div>
    </section>
  );
}
