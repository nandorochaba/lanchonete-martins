import { lazy, type ComponentType } from 'react';

/**
 * Carregadores dos módulos do painel. Ficam centralizados para que possam ser
 * pré-carregados (ao passar o mouse/tocar no menu ou logo após abrir o painel),
 * evitando a "piscada" do esqueleto de carregamento ao trocar de módulo.
 */
type Loader = () => Promise<{ default: ComponentType }>;

const pick =
  <K extends string>(importer: () => Promise<Record<K, ComponentType>>, name: K): Loader =>
  () =>
    importer().then((m) => ({ default: m[name] }));

export const ADMIN_MODULE_LOADERS: Record<string, Loader> = {
  '/admin/pedidos': pick(() => import('./modules/orders/OrdersPage'), 'OrdersPage'),
  '/admin/cozinha': pick(() => import('./modules/kitchen/KitchenPage'), 'KitchenPage'),
  '/admin/whatsapp': pick(() => import('./modules/whatsapp/WhatsAppPage'), 'WhatsAppPage'),
  '/admin/cardapio': pick(() => import('./modules/catalog/CatalogPage'), 'CatalogPage'),
  '/admin/estoque': pick(() => import('./modules/inventory/InventoryPage'), 'InventoryPage'),
  '/admin/financeiro': pick(() => import('./modules/finance/FinancePage'), 'FinancePage'),
  '/admin/clientes': pick(() => import('./modules/customers/CustomersPage'), 'CustomersPage'),
  '/admin/relatorios': pick(() => import('./modules/reports/ReportsPage'), 'ReportsPage'),
  '/admin/equipe': pick(() => import('./modules/team/TeamPage'), 'TeamPage'),
  '/admin/minha-loja': pick(() => import('./modules/store/StorePage'), 'StorePage'),
  '/admin/assistente-ia': pick(
    () => import('./modules/assistant/AssistantPage'),
    'AssistantPage'
  ),
  '/admin/configuracoes': pick(
    () => import('./modules/settings/SettingsPage'),
    'SettingsPage'
  ),
  '/admin/meu-plano': pick(
    () => import('./modules/subscription/pages/MyPlanPage'),
    'MyPlanPage'
  ),
};

const lazyCache = new Map<string, ReturnType<typeof lazy>>();

export function lazyAdminModule(path: string) {
  let component = lazyCache.get(path);
  if (!component) {
    component = lazy(ADMIN_MODULE_LOADERS[path]);
    lazyCache.set(path, component);
  }
  return component;
}

const preloaded = new Set<string>();

/** Pré-carrega um módulo (ex.: ao passar o mouse ou tocar no item do menu). */
export function preloadAdminModule(path: string) {
  const loader = ADMIN_MODULE_LOADERS[path];
  if (!loader || preloaded.has(path)) return;
  preloaded.add(path);
  loader().catch(() => preloaded.delete(path));
}

/** Pré-carrega todos os módulos em segundo plano, sem atrapalhar a tela atual. */
export function preloadAllAdminModules() {
  const paths = Object.keys(ADMIN_MODULE_LOADERS);
  const idle =
    (window as Window & { requestIdleCallback?: (cb: () => void) => number })
      .requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 300));

  const next = () => {
    const path = paths.shift();
    if (!path) return;
    preloadAdminModule(path);
    idle(next);
  };
  idle(next);
}
