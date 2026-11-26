import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { BRAND_FALLBACK_IMAGES } from '../data/fallbackImages';
import { catalogRepository } from '../services/catalogRepository';
import type { BusinessSettings, Category, Product } from '../types';

/**
 * Shell neutro usado apenas enquanto a requisição inicial a GET /catalog está carregando.
 * Nenhum dado comercial (endereço, telefone, horário, taxa) é inventado.
 */
const LOADING_SETTINGS_SHELL: BusinessSettings = {
  name: 'Lanchonete Martins',
  slogan: null,
  phone: null,
  whatsappNumber: null,
  whatsappDisplay: null,
  address: null,
  city: null,
  state: null,
  cityState: null,
  deliveryFee: 0,
  minimumOrder: 0,
  isOpen: false,
  deliveryOpenNow: false,
  pickupOpenNow: false,
  deliveryOpensAt: null,
  deliveryClosesAt: null,
  pickupOpensAt: null,
  pickupClosesAt: null,
  acceptsPickup: true,
  acceptsDelivery: true,
  paymentMethods: [],
  estimatedDeliveryMinutes: null,
  deliveryEtaMin: null,
  deliveryEtaMax: null,
  pickupEtaMin: null,
  deliveryNeighborhoods: [],
  deliveryInstructions: null,
  instagramUrl: null,
  logoUrl: BRAND_FALLBACK_IMAGES.logo,
  coverImageUrl: BRAND_FALLBACK_IMAGES.heroCover,
  timezone: 'America/Sao_Paulo',
  businessHours: [],
};

interface CatalogContextValue {
  settings: BusinessSettings;
  hasLoaded: boolean;
  categories: Category[];
  products: Product[];
  featuredProducts: Product[];
  isLoading: boolean;
  error: string | null;
  refreshCatalog: () => Promise<void>;
  getCategoryById: (id: string) => Category | undefined;
  getCategoryBySlug: (slug: string) => Category | undefined;
  getProductById: (id: string) => Product | undefined;
  getProductBySlug: (slug: string) => Product | undefined;
  getProductsByCategory: (categoryId: string) => Product[];
}

const CatalogContext = createContext<CatalogContextValue | undefined>(undefined);

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<BusinessSettings>(LOADING_SETTINGS_SHELL);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCatalog = useCallback(async (forceRefresh = false) => {
    try {
      setIsLoading(true);
      setError(null);
      const snapshot = await catalogRepository.getCatalog({ forceRefresh });
      setSettings(snapshot.settings);
      setCategories(snapshot.categories);
      setProducts(snapshot.products);
      setHasLoaded(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar o cardápio. Tente novamente.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog(false);
  }, [loadCatalog]);

  const refreshCatalog = useCallback(async () => {
    await loadCatalog(true);
  }, [loadCatalog]);

  const value = useMemo<CatalogContextValue>(() => {
    const flaggedFeatured = products
      .filter((product) => product.featured && product.available)
      .sort((a, b) => (a.featuredOrder ?? 99) - (b.featuredOrder ?? 99));

    const featuredProducts =
      flaggedFeatured.length > 0
        ? flaggedFeatured
        : products.filter((p) => p.available).slice(0, 6);

    return {
      settings,
      hasLoaded,
      categories,
      products,
      featuredProducts,
      isLoading,
      error,
      refreshCatalog,
      getCategoryById: (id) => categories.find((cat) => cat.id === id),
      getCategoryBySlug: (slug) => categories.find((cat) => cat.slug === slug),
      getProductById: (id) => products.find((prod) => prod.id === id),
      getProductBySlug: (slug) => products.find((prod) => prod.slug === slug),
      getProductsByCategory: (categoryId) =>
        products
          .filter((prod) => prod.categoryId === categoryId)
          .sort((a, b) => a.sortOrder - b.sortOrder),
    };
  }, [settings, hasLoaded, categories, products, isLoading, error, refreshCatalog]);

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog(): CatalogContextValue {
  const ctx = useContext(CatalogContext);
  if (!ctx) {
    throw new Error('useCatalog deve ser utilizado dentro de CatalogProvider.');
  }
  return ctx;
}
