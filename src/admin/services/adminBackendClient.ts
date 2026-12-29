import { resolveCategoryFallbackImage, resolveProductFallbackImage } from '../../data/fallbackImages';
import { assertEdgeFunctionUrl, resolveEdgeFunctionUrl } from '../../utils/supabaseUrls';
import type {
  AdminCategory,
  AdminOrder,
  AdminProduct,
  AdminRole,
  AdminStoreSettings,
  AdminUser,
  AssistantSettings,
  AuditLogEntry,
  ConversationStatus,
  DailyClosing,
  FinancialTransaction,
  InventoryItem,
  InventoryMovement,
  KitchenDispatchConfig,
  KitchenDispatchMode,
  ManualOrderDraft,
  OrderNotificationSettings,
  OrderStatus,
  OrderStatusTransitionOptions,
  ProductRecipe,
  SalesSeriesPoint,
  StockMovementType,
  WhatsAppChannelKey,
  WhatsAppConversation,
  WhatsAppGroupItem,
  WhatsAppInstanceStatus,
  WhatsAppQrPayload,
} from '../types';
import { AdminServiceError } from './adminApiContracts';
import { getSupabaseClient } from './supabaseClient';

export const ADMIN_API_URL = resolveEdgeFunctionUrl(
  import.meta.env.VITE_ADMIN_API_URL as string | undefined,
  'martins-admin'
);

export interface AdminBootstrapPayload {
  ok: boolean;
  orders: AdminOrder[];
  sales_series_90d: SalesSeriesPoint[];
  categories: AdminCategory[];
  products: AdminProduct[];
  conversations: WhatsAppConversation[];
  store_settings: AdminStoreSettings;
  assistant_settings: AssistantSettings;
  inventory_items: InventoryItem[];
  inventory_movements: InventoryMovement[];
  product_recipes: ProductRecipe[];
  financial_transactions: FinancialTransaction[];
  daily_closings: DailyClosing[];
  team_members: AdminUser[];
  audit_logs: AuditLogEntry[];
}

async function getAccessToken(): Promise<string> {
  const client = getSupabaseClient();
  if (!client) {
    throw new AdminServiceError(
      'O serviço de acesso não está disponível neste momento.',
      'UNAUTHORIZED',
      401
    );
  }
  const { data } = await client.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new AdminServiceError(
      'Entre com seu e-mail e senha para salvar alterações na lanchonete.',
      'UNAUTHORIZED',
      401
    );
  }
  return token;
}

async function adminRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {}
): Promise<T> {
  const token = await getAccessToken();
  const baseUrl = assertEdgeFunctionUrl(ADMIN_API_URL, 'VITE_ADMIN_API_URL');
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), options.timeoutMs ?? 15_000);

  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const msg =
        (typeof data.error === 'string' && data.error) ||
        'Não foi possível concluir a operação. Tente novamente.';
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('martins:admin-unauthorized'));
        throw new AdminServiceError(msg, 'UNAUTHORIZED', 401);
      }
      if (res.status === 403) throw new AdminServiceError(msg, 'FORBIDDEN', 403);
      if (res.status === 404) throw new AdminServiceError(msg, 'NOT_FOUND', 404);
      if (res.status === 409) throw new AdminServiceError(msg, 'CONFLICT', 409);
      throw new AdminServiceError(msg, 'SERVER_ERROR', res.status);
    }
    return data as T;
  } catch (err) {
    if (err instanceof AdminServiceError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new AdminServiceError('A conexão demorou mais do que o esperado. Tente novamente.', 'TIMEOUT', 408);
    }
    throw new AdminServiceError('Sem conexão com a internet ou servidor indisponível.', 'OFFLINE', 0);
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchAdminBootstrap(): Promise<AdminBootstrapPayload> {
  const raw = await adminRequest<AdminBootstrapPayload>('/bootstrap', { method: 'GET' });
  const catSlugById = new Map(raw.categories.map((c) => [c.id, c.slug]));

  return {
    ...raw,
    categories: raw.categories.map((c) => ({
      ...c,
      imageUrl: c.imageUrl?.trim() || resolveCategoryFallbackImage(c.slug),
    })),
    products: raw.products.map((p) => ({
      ...p,
      imageUrl: p.imageUrl?.trim() || resolveProductFallbackImage(p.slug, catSlugById.get(p.categoryId)),
    })),
  };
}

export const adminBackendClient = {
  toggleStoreOpen(isOpen: boolean) {
    return adminRequest<{ ok: boolean; is_open: boolean }>('/store/toggle', {
      method: 'POST',
      body: { is_open: isOpen },
    });
  },
  updateStoreSettings(patch: Partial<AdminStoreSettings>) {
    return adminRequest<{ ok: boolean }>('/store/settings', {
      method: 'PUT',
      body: patch,
    });
  },
  updateStorePix(payload: { pixKeyType: string; pixKey: string }) {
    return adminRequest<{
      ok: boolean;
      pixKeyConfigured: boolean;
      pixKeyType: string;
      pixKeyMasked: string;
    }>('/store/pix', {
      method: 'PUT',
      body: payload,
    });
  },
  updateOrderStatus(
    orderId: string,
    status: OrderStatus,
    note?: string,
    options?: OrderStatusTransitionOptions
  ) {
    return adminRequest<{
      ok: boolean;
      idempotent?: boolean;
      order_id?: string;
      status?: OrderStatus;
      steps?: OrderStatus[];
      kitchen_dispatched?: boolean;
      notifications?: {
        claimed: number;
        sent: number;
        skipped: number;
        retried: number;
        failed: number;
      };
    }>(`/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'PATCH',
      body: {
        status,
        note,
        ...(options?.autoConfirm ? { autoConfirm: true } : {}),
        ...(options?.autoDispatchDelivery ? { autoDispatchDelivery: true } : {}),
      },
      timeoutMs: 25_000,
    });
  },
  resendOrderNotification(orderId: string, notificationId: string) {
    return adminRequest<{
      ok: boolean;
      message?: string;
      summary?: {
        claimed: number;
        sent: number;
        skipped: number;
        retried: number;
        failed: number;
      };
    }>(
      `/orders/${encodeURIComponent(orderId)}/notifications/${encodeURIComponent(notificationId)}/resend`,
      {
        method: 'POST',
        body: {},
        timeoutMs: 20_000,
      }
    );
  },
  updateOrderNotificationSettings(settings: OrderNotificationSettings) {
    return adminRequest<{ ok: boolean; settings: OrderNotificationSettings }>(
      '/notifications/config',
      {
        method: 'PUT',
        body: settings,
      }
    );
  },
  processPendingOrderNotifications(limit = 15) {
    return adminRequest<{
      ok: boolean;
      summary?: {
        claimed: number;
        sent: number;
        skipped: number;
        retried: number;
        failed: number;
      };
    }>('/notifications/process', {
      method: 'POST',
      body: { limit },
      timeoutMs: 25_000,
    });
  },
  createManualOrder(draft: ManualOrderDraft) {
    return adminRequest<{ ok: boolean; order_id: string; order_number: number }>(
      '/orders/manual',
      { method: 'POST', body: draft }
    );
  },
  controlWhatsApp(conversationId: string, status: ConversationStatus) {
    return adminRequest<{ ok: boolean; status: ConversationStatus }>('/whatsapp/control', {
      method: 'POST',
      body: { conversation_id: conversationId, status },
    });
  },
  sendWhatsAppMessage(conversationId: string, body: string) {
    return adminRequest<{ ok: boolean; provider_message_id?: string | null }>('/whatsapp/send', {
      method: 'POST',
      body: { conversation_id: conversationId, body },
    });
  },
  getWhatsAppInstances(mode?: KitchenDispatchMode) {
    const query = mode ? `?mode=${encodeURIComponent(mode)}` : '';
    return adminRequest<{
      ok: boolean;
      instances: { attendance: WhatsAppInstanceStatus; kitchen: WhatsAppInstanceStatus };
      kitchen_config?: KitchenDispatchConfig;
    }>(`/whatsapp/instances${query}`, { method: 'GET' });
  },
  getWhatsAppGroups() {
    return adminRequest<{
      ok: boolean;
      connected: boolean;
      groups: WhatsAppGroupItem[];
      message?: string;
      error?: string;
    }>('/whatsapp/groups', { method: 'GET', timeoutMs: 20_000 });
  },
  saveKitchenGroup(payload: {
    mode: KitchenDispatchMode;
    groupJid?: string | null;
    groupName?: string | null;
  }) {
    return adminRequest<{
      ok: boolean;
      kitchen_config: KitchenDispatchConfig;
    }>('/whatsapp/kitchen-group', {
      method: 'PUT',
      body: payload,
    });
  },
  createKitchenGroup(payload: { groupName: string; participantPhone: string }) {
    return adminRequest<{
      ok: boolean;
      groupJid: string;
      groupName: string;
      inviteUrl?: string | null;
      kitchen_config: KitchenDispatchConfig;
    }>('/whatsapp/kitchen-group/create', {
      method: 'POST',
      body: payload,
      timeoutMs: 25_000,
    });
  },
  getKitchenGroupInviteLink() {
    return adminRequest<{
      ok: boolean;
      inviteUrl: string;
      kitchen_config: KitchenDispatchConfig;
    }>('/whatsapp/kitchen-group/invite-link', {
      method: 'POST',
      body: {},
      timeoutMs: 18_000,
    });
  },
  testKitchenGroup(groupJid?: string) {
    return adminRequest<{
      ok: boolean;
      provider_message_id?: string | null;
      error?: string;
    }>('/whatsapp/kitchen-group/test', {
      method: 'POST',
      body: groupJid ? { groupJid } : {},
      timeoutMs: 20_000,
    });
  },
  connectWhatsAppInstance(channel: WhatsAppChannelKey) {
    return adminRequest<WhatsAppQrPayload>(`/whatsapp/instances/${encodeURIComponent(channel)}/connect`, {
      method: 'POST',
    });
  },
  pollWhatsAppQr(channel: WhatsAppChannelKey) {
    return adminRequest<WhatsAppQrPayload>(`/whatsapp/instances/${encodeURIComponent(channel)}/qr`, {
      method: 'GET',
    });
  },
  disconnectWhatsAppInstance(channel: WhatsAppChannelKey) {
    return adminRequest<{ ok: boolean; channel: WhatsAppChannelKey; connected: boolean }>(
      `/whatsapp/instances/${encodeURIComponent(channel)}/disconnect`,
      { method: 'POST' }
    );
  },
  saveCategory(cat: Omit<AdminCategory, 'id'> & { id?: string }) {
    if (cat.id) {
      return adminRequest<{ ok: boolean }>(`/categories/${encodeURIComponent(cat.id)}`, {
        method: 'PUT',
        body: cat,
      });
    }
    return adminRequest<{ ok: boolean }>('/categories', { method: 'POST', body: cat });
  },
  deleteCategory(id: string) {
    return adminRequest<{ ok: boolean }>(`/categories/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  saveProduct(prod: Omit<AdminProduct, 'id'> & { id?: string }) {
    if (prod.id) {
      return adminRequest<{ ok: boolean }>(`/products/${encodeURIComponent(prod.id)}`, {
        method: 'PUT',
        body: prod,
      });
    }
    return adminRequest<{ ok: boolean }>('/products', { method: 'POST', body: prod });
  },
  toggleProductAvailability(id: string) {
    return adminRequest<{ ok: boolean; is_available: boolean }>(
      `/products/${encodeURIComponent(id)}/availability`,
      { method: 'PATCH' }
    );
  },
  deleteProduct(id: string) {
    return adminRequest<{ ok: boolean }>(`/products/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  saveInventoryItem(item: Omit<InventoryItem, 'id' | 'updatedAt'> & { id?: string }) {
    if (item.id) {
      return adminRequest<{ ok: boolean }>(`/inventory/items/${encodeURIComponent(item.id)}`, {
        method: 'PUT',
        body: item,
      });
    }
    return adminRequest<{ ok: boolean }>('/inventory/items', { method: 'POST', body: item });
  },
  deleteInventoryItem(id: string) {
    return adminRequest<{ ok: boolean; deleted_id?: string }>(
      `/inventory/items/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
  },
  recordStockMovement(
    itemId: string,
    type: StockMovementType,
    quantity: number,
    reason: string
  ) {
    return adminRequest<{ ok: boolean }>('/inventory/movements', {
      method: 'POST',
      body: { itemId, type, quantity, reason },
    });
  },
  addFinancialTransaction(entry: Omit<FinancialTransaction, 'id' | 'createdBy'>) {
    return adminRequest<{ ok: boolean }>('/finance/transactions', {
      method: 'POST',
      body: entry,
    });
  },
  recordDailyClosing(closing: Omit<DailyClosing, 'id' | 'closedBy' | 'closedAt'>) {
    return adminRequest<{ ok: boolean }>('/finance/closings', {
      method: 'POST',
      body: closing,
    });
  },
  saveTeamMember(
    member: Omit<AdminUser, 'id' | 'avatarInitials' | 'authMode' | 'lastLoginAt' | 'createdAt'> & {
      id?: string;
      password?: string;
    }
  ) {
    return adminRequest<{ ok: boolean; member?: AdminUser }>('/team', {
      method: 'POST',
      body: member,
    });
  },
  updateTeamMember(
    id: string,
    member: {
      name: string;
      email: string;
      phone: string;
      role: AdminRole;
      active: boolean;
    }
  ) {
    return adminRequest<{ ok: boolean; member?: AdminUser }>(`/team/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: member,
    });
  },
  deleteTeamMember(id: string) {
    return adminRequest<{ ok: boolean; deleted_id: string }>(`/team/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
  toggleTeamMemberActive(id: string) {
    return adminRequest<{ ok: boolean }>(`/team/${encodeURIComponent(id)}/toggle`, { method: 'PATCH' });
  },
  resetTeamMemberPassword(id: string, password: string) {
    return adminRequest<{ ok: boolean }>(`/team/${encodeURIComponent(id)}/password`, {
      method: 'PATCH',
      body: { password },
    });
  },
  updateAssistantSettings(patch: Partial<AssistantSettings>) {
    return adminRequest<{ ok: boolean }>('/assistant/config', {
      method: 'PUT',
      body: patch,
    });
  },
};
