import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCatalog } from '../../contexts/CatalogContext';
import type { Category } from '../../types';
import { CategoryCard } from './CategoryCard';

interface CategoryGridProps {
  selectedCategoryId?: string | null;
  onSelectCategory: (category: Category) => void;
  showViewAllLink?: boolean;
}

export function CategoryGrid({
  selectedCategoryId,
  onSelectCategory,
  showViewAllLink = true,
}: CategoryGridProps) {
  const { categories, getProductsByCategory, isLoading } = useCatalog();

  if (isLoading) {
    return (
      <section aria-label="Carregando categorias" className="mt-7">
        <div className="mb-4 flex items-center justify-between">
          <div className="skeleton-shimmer h-6 w-36 rounded-lg" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="skeleton-shimmer aspect-[4/4.3] rounded-2xl border border-[#242424]"
            />
          ))}
        </div>
      </section>
    );
  }

  if (categories.length === 0) return null;

  return (
    <section aria-labelledby="categories-heading" className="mt-7 sm:mt-9">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2
            id="categories-heading"
            className="font-display text-lg font-extrabold tracking-tight text-white sm:text-xl"
          >
            Categorias
          </h2>
          <p className="mt-0.5 text-xs text-[#A5A5A5] sm:text-sm">
            Escolha uma categoria para explorar o cardápio
          </p>
        </div>

        {showViewAllLink && (
          <Link
            to="/cardapio"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[#FFC400] transition hover:text-[#E5A900] sm:text-sm"
          >
            Cardápio completo
            <ChevronRight className="h-4 w-4" />
          </Link>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {categories.map((category) => (
          <CategoryCard
            key={category.id}
            category={category}
            itemCount={getProductsByCategory(category.id).length}
            selected={selectedCategoryId === category.id}
            onSelect={onSelectCategory}
          />
        ))}
      </div>
    </section>
  );
}
