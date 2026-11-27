import type { AdminModuleId, AdminRole, PermissionAction } from '../types';

export const ROLE_LABELS: Record<AdminRole, string> = {
  owner: 'Proprietário',
  manager: 'Gerente',
  attendant: 'Atendente',
  kitchen: 'Cozinha',
};

export const ROLE_DESCRIPTIONS: Record<AdminRole, string> = {
  owner: 'Acesso total a operação, gestão, financeiro, equipe e configurações da lanchonete.',
  manager: 'Acesso amplo aos pedidos, cardápio, estoque, clientes, financeiro e relatórios.',
  attendant: 'Foco em pedidos, atendimento no WhatsApp e consulta de clientes.',
  kitchen: 'Acesso dedicado ao painel da Cozinha para preparo e liberação dos pedidos.',
};

export const MODULE_LABELS: Record<AdminModuleId, string> = {
  dashboard: 'Visão Geral',
  orders: 'Pedidos',
  kitchen: 'Cozinha',
  whatsapp: 'WhatsApp',
  catalog: 'Cardápio',
  inventory: 'Estoque',
  finance: 'Financeiro',
  customers: 'Clientes',
  reports: 'Relatórios',
  team: 'Equipe',
  store: 'Minha Loja',
  assistant: 'Assistente IA',
  settings: 'Configurações',
  subscription: 'Meu Plano',
};

export const ACTION_LABELS: Record<PermissionAction, string> = {
  view: 'Visualizar',
  create: 'Criar',
  edit: 'Editar',
  delete: 'Excluir',
  approve: 'Aprovar',
  admin: 'Administrar',
};

const ALL_ACTIONS: PermissionAction[] = [
  'view',
  'create',
  'edit',
  'delete',
  'approve',
  'admin',
];

export type RolePermissionMatrix = Record<AdminRole, Record<AdminModuleId, PermissionAction[]>>;

export const DEFAULT_PERMISSION_MATRIX: RolePermissionMatrix = {
  owner: {
    dashboard: ALL_ACTIONS,
    orders: ALL_ACTIONS,
    kitchen: ALL_ACTIONS,
    whatsapp: ALL_ACTIONS,
    catalog: ALL_ACTIONS,
    inventory: ALL_ACTIONS,
    finance: ALL_ACTIONS,
    customers: ALL_ACTIONS,
    reports: ALL_ACTIONS,
    team: ALL_ACTIONS,
    store: ALL_ACTIONS,
    assistant: ALL_ACTIONS,
    settings: ALL_ACTIONS,
    subscription: ALL_ACTIONS,
  },
  manager: {
    dashboard: ['view'],
    orders: ['view', 'create', 'edit', 'approve'],
    kitchen: ['view', 'edit'],
    whatsapp: ['view', 'create', 'edit', 'approve'],
    catalog: ['view', 'create', 'edit'],
    inventory: ['view', 'create', 'edit', 'approve'],
    finance: ['view', 'create', 'edit'],
    customers: ['view', 'edit'],
    reports: ['view', 'approve'],
    team: ['view'],
    store: ['view', 'edit'],
    assistant: ['view', 'edit'],
    settings: ['view'],
    subscription: ['view'],
  },
  attendant: {
    dashboard: ['view'],
    orders: ['view', 'create', 'edit'],
    kitchen: ['view'],
    whatsapp: ['view', 'create', 'edit'],
    catalog: ['view'],
    inventory: [],
    finance: [],
    customers: ['view'],
    reports: [],
    team: [],
    store: ['view'],
    assistant: ['view'],
    settings: [],
    subscription: [],
  },
  kitchen: {
    dashboard: [],
    orders: ['view'],
    kitchen: ['view', 'edit'],
    whatsapp: [],
    catalog: [],
    inventory: ['view'],
    finance: [],
    customers: [],
    reports: [],
    team: [],
    store: [],
    assistant: [],
    settings: [],
    subscription: [],
  },
};

export function hasPermission(
  role: AdminRole,
  module: AdminModuleId,
  action: PermissionAction,
  matrix: RolePermissionMatrix = DEFAULT_PERMISSION_MATRIX
): boolean {
  const allowed = matrix[role]?.[module] ?? [];
  return allowed.includes('admin') || allowed.includes(action);
}

export function getDefaultRouteForRole(role: AdminRole): string {
  if (role === 'kitchen') return '/admin/cozinha';
  return '/admin';
}
