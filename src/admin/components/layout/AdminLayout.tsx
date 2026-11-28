import { Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import { preloadAllAdminModules } from '../../modulePreload';
import { AdminSkeletonCards } from '../ui/AdminEmptyState';
import { AdminHeader } from './AdminHeader';
import { AdminSidebar } from './AdminSidebar';

export function AdminLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { liveActionBanner, clearLiveActionBanner, storeStatusToast, clearStoreStatusToast } =
    useAdminStore();
  const { pathname } = useLocation();

  // Pré-carrega os demais módulos em segundo plano logo após abrir o painel.
  useEffect(() => {
    preloadAllAdminModules();
  }, []);

  // Ao trocar de módulo, volta ao topo instantaneamente (sem rolagem animada).
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);

  return (
    <div className="relative flex min-h-dvh bg-[#080808] text-white">
      {/* Detalhe diagonal amarelo discreto no topo (assinatura visual da referência Martins) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed right-0 top-0 z-0 h-28 w-72 overflow-hidden opacity-20 print:hidden"
      >
        <div className="absolute -right-8 -top-10 h-14 w-80 -rotate-12 bg-gradient-to-r from-transparent via-[#FFC800] to-[#F4B900] blur-md" />
      </div>

      <AdminSidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((v) => !v)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <AdminHeader onOpenMobileMenu={() => setMobileOpen(true)} />

        {liveActionBanner && (
          <div
            role="status"
            className={`flex items-center justify-between gap-2 border-b px-4 py-2 text-xs font-semibold sm:px-6 lg:px-7 print:hidden ${
              liveActionBanner.isError
                ? 'border-[#EF4444]/35 bg-[#EF4444]/15 text-red-200'
                : 'border-[#16C75B]/35 bg-[#16C75B]/15 text-emerald-200'
            }`}
          >
            <span>{liveActionBanner.text}</span>
            <button
              type="button"
              onClick={clearLiveActionBanner}
              className="text-xs opacity-75 hover:opacity-100"
            >
              ×
            </button>
          </div>
        )}

        <main className="flex-1 px-4 py-5 sm:px-6 lg:px-7">
          <div className="mx-auto w-full max-w-[1440px]">
            <Suspense
              fallback={
                <div className="animate-page-in">
                  <AdminSkeletonCards count={4} />
                </div>
              }
            >
              <div key={pathname} className="animate-page-in">
                <Outlet />
              </div>
            </Suspense>
          </div>
        </main>

        {/* Balão flutuante de status ao abrir/fechar a loja */}
        {storeStatusToast && (
          <div
            role="status"
            aria-live="polite"
            className={`pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4 print:hidden ${
              collapsed ? 'lg:pl-[76px]' : 'lg:pl-[248px]'
            }`}
          >
            <button
              type="button"
              onClick={clearStoreStatusToast}
              aria-label={storeStatusToast.isOpen ? 'Loja Aberta' : 'Loja Fechada'}
              className={`pointer-events-auto animate-slide-up inline-flex items-center gap-2.5 rounded-full px-5 py-2.5 text-sm font-extrabold tracking-tight transition hover:scale-[1.02] active:scale-[0.98] ${
                storeStatusToast.isOpen
                  ? 'bg-[#16C75B] text-[#052911] shadow-[0_12px_32px_rgba(22,199,91,0.38)] ring-1 ring-[#86EFAC]/50'
                  : 'bg-[#EF4444] text-white shadow-[0_12px_32px_rgba(239,68,68,0.42)] ring-1 ring-red-300/35'
              }`}
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  storeStatusToast.isOpen ? 'bg-[#052911]' : 'bg-white'
                }`}
              />
              <span>{storeStatusToast.isOpen ? 'Loja Aberta' : 'Loja Fechada'}</span>
            </button>
          </div>
        )}

        {/* Rodapé institucional fiel à imagem de referência */}
        <footer className="mt-auto border-t border-[#1A1A1A] px-4 py-3 sm:px-6 lg:px-7 print:hidden">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#8E8E8E]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#FFC800]" />
              <span>Lanchonete Martins</span>
              <span>•</span>
              <span>Painel Administrativo v1.0</span>
            </div>
            <p className="font-display text-sm font-bold italic text-[#E5E5E5]">
              Sabor e qualidade em um só lugar!
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
}
