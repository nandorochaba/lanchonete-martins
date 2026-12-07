import { type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from './components/layout/AdminLayout';
import { AdminLoginPage } from './components/layout/AdminLoginPage';
import { AdminPermissionDenied } from './components/ui/AdminEmptyState';
import { AdminAuthProvider, useAdminAuth } from './contexts/AdminAuthContext';
import { AdminStoreProvider } from './contexts/AdminStoreContext';
import { DashboardPage } from './modules/dashboard/DashboardPage';
import { lazyAdminModule } from './modulePreload';
import type { AdminModuleId } from './types';
import { getDefaultRouteForRole, MODULE_LABELS } from './utils/permissions';

const OrdersPage = lazyAdminModule('/admin/pedidos');
const KitchenPage = lazyAdminModule('/admin/cozinha');
const WhatsAppPage = lazyAdminModule('/admin/whatsapp');
const CatalogPage = lazyAdminModule('/admin/cardapio');
const InventoryPage = lazyAdminModule('/admin/estoque');
const FinancePage = lazyAdminModule('/admin/financeiro');
const CustomersPage = lazyAdminModule('/admin/clientes');
const ReportsPage = lazyAdminModule('/admin/relatorios');
const TeamPage = lazyAdminModule('/admin/equipe');
const StorePage = lazyAdminModule('/admin/minha-loja');
const AssistantPage = lazyAdminModule('/admin/assistente-ia');
const SettingsPage = lazyAdminModule('/admin/configuracoes');
const MyPlanPage = lazyAdminModule('/admin/meu-plano');

function RequireAdminAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAdminAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#080808] text-sm text-[#A5A5A5]">
        Carregando sessão administrativa...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/admin/login" replace />;
  }

  return <>{children}</>;
}

function GuardedModule({
  module,
  children,
}: {
  module: AdminModuleId;
  children: ReactNode;
}) {
  const { can } = useAdminAuth();
  if (!can(module, 'view')) {
    return <AdminPermissionDenied moduleName={MODULE_LABELS[module]} />;
  }
  // O carregamento (Suspense) fica no AdminLayout: assim, ao trocar de módulo,
  // a tela atual permanece visível até a próxima estar pronta (sem piscar).
  return <>{children}</>;
}

function AdminRoutes() {
  const { user, isAuthenticated, isPasswordRecovery } = useAdminAuth();
  const defaultRoute = user ? getDefaultRouteForRole(user.role) : '/admin';

  return (
    <Routes>
      <Route
        path="login"
        element={
          isAuthenticated && !isPasswordRecovery ? (
            <Navigate to={defaultRoute} replace />
          ) : (
            <AdminLoginPage />
          )
        }
      />

      <Route
        path="*"
        element={
          <RequireAdminAuth>
            <AdminStoreProvider>
              <Routes>
                <Route element={<AdminLayout />}>
                  <Route
                    index
                    element={
                      <GuardedModule module="dashboard">
                        <DashboardPage />
                      </GuardedModule>
                    }
                  />
                  <Route
                    path="pedidos"
                    element={
                      <GuardedModule module="orders">
                        <OrdersPage />
                      </GuardedModule>
                    }
                  />
                  <Route
                    path="cozinha"
                    element={
                      <GuardedModule module="kitchen">
                        <KitchenPage />
                      </GuardedModule>
                    }
                  />
                  <Route
                    path="whatsapp"
                    element={
                      <GuardedModule module="whatsapp">
                        <WhatsAppPage />
                      </GuardedModule>
                    }
                  />
                  <Route
                    path="cardapio"
                    element={
                      <GuardedModule module="catalog">
                        <CatalogPage />
                      </GuardedModule>
                    }
                  />
                  <Route
                    path="estoque"
                    element={
                      <GuardedModule module="inventory">
                        <InventoryPage />
                      </GuardedModule>
                    }
                  />
                  <Route
                    path="financeiro"
                    element={
                      <GuardedModule module="finance">
                        <FinancePage />
                      </GuardedModule>
                    }
                  />
                  <Route
                    path="clientes"
                    element={
                      <GuardedModule module="customers">
                        <CustomersPage />
                      </GuardedModule>
                    }
                  />
                  <Route
                    path="relatorios"
                    element={
                      <GuardedModule module="reports">
                        <ReportsPage />
                      </GuardedModule>
                    }
                  />
                  <Route
                    path="equipe"
                    element={
                      <GuardedModule module="team">
                        <TeamPage />
                      </GuardedModule>
                    }
                  />
                  <Route
                    path="minha-loja"
                    element={
                      <GuardedModule module="store">
                        <StorePage />
                      </GuardedModule>
                    }
                  />
                  <Route
                    path="assistente-ia"
                    element={
                      <GuardedModule module="assistant">
                        <AssistantPage />
                      </GuardedModule>
                    }
                  />
                  <Route
                    path="configuracoes"
                    element={
                      <GuardedModule module="settings">
                        <SettingsPage />
                      </GuardedModule>
                    }
                  />
                  <Route
                    path="meu-plano"
                    element={
                      <GuardedModule module="subscription">
                        <MyPlanPage />
                      </GuardedModule>
                    }
                  />
                  <Route path="*" element={<Navigate to="/admin" replace />} />
                </Route>
              </Routes>
            </AdminStoreProvider>
          </RequireAdminAuth>
        }
      />
    </Routes>
  );
}

export default function AdminApp() {
  return (
    <AdminAuthProvider>
      <AdminRoutes />
    </AdminAuthProvider>
  );
}
