import { AlertCircle, ArrowLeft, RefreshCw, SearchX } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { SearchBar } from '../components/home/SearchBar';
import { AcaiBuilder } from '../components/products/AcaiBuilder';
import { ProductCard } from '../components/products/ProductCard';
import { useCatalog } from '../contexts/CatalogContext';
import type { Category, Product } from '../types';
import { filterProducts } from '../utils/search';

interface MenuPageProps {
  onOpenProduct: (product: Product) => void;
}

export function MenuPage({ onOpenProduct }: MenuPageProps) {
  const { categorySlug, productSlug } = useParams<{
    categorySlug?: string;
    productSlug?: string;
  }>();
  const navigate = useNavigate();
  const {
    settings,
    categories,
    products,
    isLoading,
    error,
    hasLoaded,
    refreshCatalog,
    getCategoryBySlug,
    getProductBySlug,
    getCategoryById,
  } = useCatalog();

  const [searchQuery, setSearchQuery] = useState('');

  const deepLinkedProduct = productSlug ? getProductBySlug(productSlug) : undefined;

  useEffect(() => {
    if (deepLinkedProduct) {
      onOpenProduct(deepLinkedProduct);
    }
  }, [deepLinkedProduct, onOpenProduct]);

  const activeCategory: Category | undefined = useMemo(() => {
    if (categorySlug) return getCategoryBySlug(categorySlug);
    if (deepLinkedProduct) return getCategoryById(deepLinkedProduct.categoryId);
    return undefined;
  }, [categorySlug, deepLinkedProduct, getCategoryBySlug, getCategoryById]);

  const filteredProducts = useMemo(() => {
    return filterProducts(
      products,
      categories,
      searchQuery,
      activeCategory?.id ?? null
    );
  }, [products, categories, searchQuery, activeCategory]);

  const globalMatchCount = useMemo(() => {
    if (!searchQuery.trim() || !activeCategory) return 0;
    return filterProducts(products, categories, searchQuery, null).length;
  }, [products, categories, searchQuery, activeCategory]);

  const sections = useMemo(() => {
    if (activeCategory) {
      const hasSubcategories = filteredProducts.some((p) => Boolean(p.subcategory));
      if (hasSubcategories) {
        const subMap = new Map<string, Product[]>();
        filteredProducts.forEach((product) => {
          const key = product.subcategory ?? activeCategory.fullName;
          const group = subMap.get(key) ?? [];
          group.push(product);
          subMap.set(key, group);
        });
        return Array.from(subMap.entries()).map(([title, items]) => ({
          id: title,
          title,
          description: activeCategory.description,
          items,
        }));
      }

      return [
        {
          id: activeCategory.id,
          title: activeCategory.fullName,
          description: activeCategory.description,
          items: filteredProducts,
        },
      ];
    }

    return categories
      .map((category) => ({
        id: category.id,
        title: category.fullName,
        description: category.description,
        items: filteredProducts.filter((p) => p.categoryId === category.id),
      }))
      .filter((section) => section.items.length > 0);
  }, [activeCategory, categories, filteredProducts]);

  function handleSelectTab(slug: string | null) {
    if (!slug) {
      navigate('/cardapio');
    } else {
      navigate(`/categoria/${slug}`);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pb-6 pt-5 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A5A5A5] transition hover:text-[#FFC400]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao início
          </Link>
          <h1 className="font-display mt-1.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            {activeCategory ? activeCategory.fullName : 'Cardápio Completo'}
          </h1>
          <p className="mt-1 text-xs text-[#A5A5A5] sm:text-sm">
            {activeCategory
              ? activeCategory.description ||
                `${filteredProducts.length} ${
                  filteredProducts.length === 1 ? 'item disponível' : 'itens disponíveis'
                } nesta categoria.`
              : hasLoaded
                ? `Todos os ${products.length} itens da ${settings.name} organizados em ${categories.length} categorias.`
                : 'Carregando cardápio atualizado...'}
          </p>
        </div>
      </div>

      <div className="mt-5">
        <SearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder={
            activeCategory
              ? `Buscar em ${activeCategory.name}...`
              : 'O que você deseja pedir?'
          }
          resultsCount={searchQuery.trim() ? filteredProducts.length : undefined}
        />
      </div>

      {/* Abas de categorias vindas do Supabase */}
      {categories.length > 0 && (
        <div className="sticky top-16 z-20 -mx-4 mt-4 border-y border-[#202020] bg-[#090909]/95 px-4 py-3 backdrop-blur-md sm:top-[72px] sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div
            role="tablist"
            aria-label="Filtrar por categoria"
            className="no-scrollbar flex items-center gap-2 overflow-x-auto lg:flex-wrap"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!activeCategory}
              onClick={() => handleSelectTab(null)}
              className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-bold transition sm:text-[13px] ${
                !activeCategory
                  ? 'bg-[#FFC400] text-[#090909] shadow'
                  : 'border border-[#2C2C2C] bg-[#151515] text-[#D4D4D4] hover:border-[#FFC400]/50 hover:text-white'
              }`}
            >
              Todos ({products.length})
            </button>

            {categories.map((category) => {
              const isSelected = activeCategory?.id === category.id;
              return (
                <button
                  key={category.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleSelectTab(category.slug)}
                  className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-bold transition sm:text-[13px] ${
                    isSelected
                      ? 'bg-[#FFC400] text-[#090909] shadow'
                      : 'border border-[#2C2C2C] bg-[#151515] text-[#D4D4D4] hover:border-[#FFC400]/50 hover:text-white'
                  }`}
                >
                  {category.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {isLoading && !hasLoaded ? (
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="skeleton-shimmer h-80 rounded-2xl" />
          ))}
        </div>
      ) : error && !hasLoaded ? (
        <div className="mt-10 flex flex-col items-center justify-center rounded-3xl border border-red-500/30 bg-[#141414] px-6 py-14 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
            <AlertCircle className="h-7 w-7" />
          </span>
          <h2 className="font-display mt-4 text-lg font-bold text-white">
            Não foi possível carregar os produtos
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
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="mt-10 flex flex-col items-center justify-center rounded-3xl border border-[#262626] bg-[#141414] px-6 py-14 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1F1F1F] text-[#FFC400]">
            <SearchX className="h-7 w-7" />
          </span>
          <h2 className="font-display mt-4 text-lg font-bold text-white">
            Nenhum item encontrado
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-[#A5A5A5]">
            {searchQuery.trim()
              ? `Não encontramos "${searchQuery.trim()}"${
                  activeCategory ? ` na categoria ${activeCategory.name}` : ''
                }.`
              : 'Esta categoria ainda não possui produtos cadastrados.'}
          </p>

          <div className="mt-5 flex flex-wrap justify-center gap-3">
            {activeCategory && globalMatchCount > 0 && (
              <button
                type="button"
                onClick={() => navigate('/cardapio')}
                className="rounded-xl bg-[#FFC400] px-5 py-2.5 text-sm font-extrabold text-[#090909] transition hover:bg-[#E5A900]"
              >
                Ver {globalMatchCount} resultado{globalMatchCount > 1 ? 's' : ''} em todo o cardápio
              </button>
            )}

            {searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="rounded-xl border border-[#303030] bg-[#1A1A1A] px-5 py-2.5 text-sm font-bold text-white transition hover:border-[#FFC400]"
              >
                Limpar pesquisa
              </button>
            )}
          </div>
        </div>
      ) : activeCategory?.slug === 'acai' &&
        !searchQuery.trim() &&
        filteredProducts.length === 1 ? (
        <AcaiBuilder
          product={filteredProducts[0]}
          categoryName={activeCategory.name}
        />
      ) : (
        <div className="mt-7 space-y-10 animate-fade-in">
          {sections.map((section) => (
            <section key={section.id} aria-labelledby={`section-${section.id}`}>
              <div className="mb-4 flex flex-wrap items-end justify-between gap-2 border-b border-[#222222] pb-3">
                <div>
                  <h2
                    id={`section-${section.id}`}
                    className="font-display text-lg font-extrabold text-white sm:text-xl"
                  >
                    {section.title}
                  </h2>
                  {section.description && (
                    <p className="mt-0.5 text-xs text-[#A5A5A5] sm:text-sm">
                      {section.description}
                    </p>
                  )}
                </div>
                <span className="rounded-full bg-[#1C1C1C] px-3 py-1 text-xs font-semibold text-[#C4C4C4]">
                  {section.items.length} {section.items.length === 1 ? 'item' : 'itens'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {section.items.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    onOpenDetails={onOpenProduct}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
