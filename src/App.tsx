import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { CartDrawer } from './components/cart/CartDrawer';
import { FloatingCartButton } from './components/cart/FloatingCartButton';
import { Footer } from './components/layout/Footer';
import { Header } from './components/layout/Header';
import { MobileMenuDrawer } from './components/layout/MobileMenuDrawer';
import { StoreStatusBanner } from './components/layout/StoreStatusBanner';
import { BottomNavigation } from './components/navigation/BottomNavigation';
import { ProductDetailsModal } from './components/products/ProductDetailsModal';
import { CartProvider, useCart } from './contexts/CartContext';
import { CatalogProvider, useCatalog } from './contexts/CatalogContext';
import { ToastProvider } from './contexts/ToastContext';
import { CheckoutPage } from './pages/CheckoutPage';
import { HomePage } from './pages/HomePage';
import { MenuPage } from './pages/MenuPage';
import { OrdersPage } from './pages/OrdersPage';
import type { Product } from './types';

const AdminApp = lazy(() => import('./admin/AdminApp'));

function pageTransitionKey(pathname: string) {
  if (
    pathname === '/cardapio' ||
    pathname.startsWith('/categoria/') ||
    pathname.startsWith('/produto/')
  ) {
    return 'menu';
  }
  return pathname;
}

function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);

  return null;
}

function AppShell() {
  const { getProductById } = useCatalog();
  const { editingCartItem, clearEditingItem } = useCart();
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  const modalProduct = editingCartItem
    ? getProductById(editingCartItem.productId) ?? null
    : selectedProduct;

  const handleOpenProduct = useCallback((product: Product) => {
    setSelectedProduct(product);
  }, []);

  const handleCloseModal = useCallback(() => {
    if (editingCartItem) {
      clearEditingItem();
    }
    setSelectedProduct(null);

    if (location.pathname.startsWith('/produto/')) {
      navigate('/cardapio', { replace: true });
    }
  }, [editingCartItem, clearEditingItem, location.pathname, navigate]);

  return (
    <div className="flex min-h-dvh flex-col bg-[#090909] text-white">
      <ScrollToTop />

      <Header onOpenMenu={() => setMenuOpen(true)} />
      <StoreStatusBanner />

      <main className="flex-1">
        {/* Rotas do cardápio/categoria/produto compartilham a mesma chave para não
            reanimar ao trocar de categoria ou abrir um produto. */}
        <div key={pageTransitionKey(location.pathname)} className="animate-page-in">
        <Routes>
          <Route path="/" element={<HomePage onOpenProduct={handleOpenProduct} />} />
          <Route path="/cardapio" element={<MenuPage onOpenProduct={handleOpenProduct} />} />
          <Route
            path="/categoria/:categorySlug"
            element={<MenuPage onOpenProduct={handleOpenProduct} />}
          />
          <Route
            path="/produto/:productSlug"
            element={<MenuPage onOpenProduct={handleOpenProduct} />}
          />
          <Route path="/finalizar" element={<CheckoutPage />} />
          <Route path="/meus-pedidos" element={<OrdersPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </div>
      </main>

      <Footer />

      <FloatingCartButton />
      <BottomNavigation />
      <MobileMenuDrawer open={menuOpen} onClose={() => setMenuOpen(false)} />
      <CartDrawer />

      <ProductDetailsModal
        product={modalProduct}
        editingItem={editingCartItem}
        onClose={handleCloseModal}
      />
    </div>
  );
}

function PublicCatalogApp() {
  return (
    <CatalogProvider>
      <ToastProvider>
        <CartProvider>
          <AppShell />
        </CartProvider>
      </ToastProvider>
    </CatalogProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/admin/*"
          element={
            <Suspense
              fallback={
                <div className="flex min-h-dvh items-center justify-center bg-[#080808] text-sm text-[#A5A5A5]">
                  Carregando Painel Administrativo...
                </div>
              }
            >
              <AdminApp />
            </Suspense>
          }
        />
        <Route path="/*" element={<PublicCatalogApp />} />
      </Routes>
    </BrowserRouter>
  );
}
