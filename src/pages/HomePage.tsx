import { AlertCircle, RefreshCw, SearchX } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CategoryGrid } from '../components/categories/CategoryGrid';
import { HeroBanner } from '../components/home/HeroBanner';
import { SearchBar } from '../components/home/SearchBar';
import { FeaturedProducts } from '../components/products/FeaturedProducts';
import { ProductCard } from '../components/products/ProductCard';
import { useCatalog } from '../contexts/CatalogContext';
import type { Category, Product } from '../types';
import { filterProducts } from '../utils/search';

interface HomePageProps {
  onOpenProduct: (product: Product) => void;
}

export function HomePage({ onOpenProduct }: HomePageProps) {
  const { products, categories, isLoading, error, hasLoaded, refreshCatalog } =
    useCatalog();
  const [searchQuery, setSearchQuery] = useState('');
  const navigate = useNavigate();

  const hasSearch = searchQuery.trim().length > 0;

  const searchResults = useMemo(() => {
    if (!hasSearch) return [];
    return filterProducts(products, categories, searchQuery);
  }, [products, categories, searchQuery, hasSearch]);

  function handleSelectCategory(category: Category) {
    navigate(`/categoria/${category.slug}`);
  }

  return (
    <div>
      <HeroBanner />

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mt-5 sm:mt-6">
          <SearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            resultsCount={hasSearch ? searchResults.length : undefined}
          />
        </div>

        {/* Estado de erro fatal ao carregar o catálogo */}
        {error && !hasLoaded && !isLoading ? (
          <section
            aria-label="Erro ao carregar catálogo"
            className="mt-8 flex flex-col items-center justify-center rounded-3xl border border-red-500/30 bg-[#151515] px-6 py-12 text-center"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
              <AlertCircle className="h-7 w-7" />
            </span>
            <h2 className="font-display mt-4 text-lg font-bold text-white">
              Erro ao carregar o cardápio
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-[#A5A5A5]">{error}</p>
            <button
              type="button"
              onClick={() => void refreshCatalog()}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#FFC400] px-5 py-2.5 text-sm font-extrabold text-[#090909] transition hover:bg-[#E5A900]"
            >
              <RefreshCw className="h-4 w-4" />
              Tentar novamente
            </button>
          </section>
        ) : hasSearch ? (
          <section aria-label="Resultados da pesquisa" className="mt-6 animate-fade-in">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-extrabold text-white">
                Resultados para &ldquo;{searchQuery.trim()}&rdquo;
              </h2>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs font-bold text-[#FFC400] hover:text-[#E5A900]"
              >
                Limpar pesquisa
              </button>
            </div>

            {searchResults.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {searchResults.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    onOpenDetails={onOpenProduct}
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-3xl border border-[#262626] bg-[#141414] px-6 py-12 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1F1F1F] text-[#FFC400]">
                  <SearchX className="h-7 w-7" />
                </span>
                <h3 className="font-display mt-4 text-base font-bold text-white">
                  Nenhum produto encontrado
                </h3>
                <p className="mt-1.5 max-w-sm text-sm text-[#A5A5A5]">
                  Não encontramos itens com &ldquo;{searchQuery.trim()}&rdquo;. Tente buscar
                  por outro nome ou ingrediente (ex.: bacon, nutella, frango, açaí).
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="mt-5 rounded-xl bg-[#FFC400] px-5 py-2.5 text-sm font-extrabold text-[#090909] transition hover:bg-[#E5A900]"
                >
                  Limpar busca e ver cardápio
                </button>
              </div>
            )}
          </section>
        ) : (
          <>
            <CategoryGrid onSelectCategory={handleSelectCategory} />
            <FeaturedProducts onOpenProduct={onOpenProduct} />
          </>
        )}
      </div>
    </div>
  );
}
