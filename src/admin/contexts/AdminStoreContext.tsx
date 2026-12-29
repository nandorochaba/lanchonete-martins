import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { roundMoney } from '../../utils/currency';
import {
  createDemoAssistantSettings,
  createDemoAuditLogs,
  createDemoCategories,
  createDemoConversations,
  createDemoFinance,
  createDemoInventory,
  createDemoOrders,
  createDemoProducts,
  createDemoSalesSeries90Days,
  createDemoStoreSettings,
  createDemoTeam,
} from '../mocks/demoData';
import {
  canTransitionOrderStatus,
  checkLiveApiHealth,
  checkLiveAssistantHealth,
  fetchLiveCatalogForAdmin,
  ORDER_STATUS_LABELS,
} from '../services/adminApiContracts';
import { adminBackendClient, fetchAdminBootstrap } from '../services/adminBackendClient';
import {
  REALTIME_PUBLICATION_READY,
  subscribeToOrderEvents,
} from '../services/realtimeService';
import { getSupabaseClient, isSupabaseConfigured } from '../services/supabaseClient';
import type {
  AdminCategory,
  AdminCustomer,
  AdminNotification,
  AdminOrder,
  AdminProduct,
  AdminRole,
  AdminStoreSettings,
  AdminUser,
  AssistantHealthStatus,
  AssistantSettings,
  AuditCategory,
  AuditLogEntry,
  ConversationStatus,
  DailyClosing,
  DataSourceMode,
  FinancialTransaction,
  InventoryItem,
  InventoryMovement,
  ManualOrderDraft,
  OrderCustomerNotification,
  OrderNotificationSettings,
  OrderStatus,
  OrderStatusTransitionOptions,
  ProductRecipe,
  SalesSeriesPoint,
  StockMovementType,
  SystemConnectionState,
  WhatsAppConversation,
} from '../types';
import {
  getStatusLabelForEvent,
  mergeOrderNotificationSettings,
  normalizeBrCustomerPhone,
  ORDER_NOTIFICATION_EVENT_RANK,
  renderOrderNotificationTemplate,
  resolveEventTypeForStatus,
  resolveTemplateKey,
  validateOrderNotificationSettings,
} from '../utils/orderNotifications';
import { useAdminAuth } from './AdminAuthContext';

const EMPTY_STORE_SHELL: AdminStoreSettings = {
  name: 'Lanchonete Martins',
  slogan: 'Sabor e qualidade em um só lugar!',
  phone: '',
  whatsappPhone: '',
  address: '',
  city: 'Lagoa Formosa',
  state: 'MG',
  instagramUrl: '',
  deliveryFee: 0,
  minimumOrder: 0,
  isOpen: false,
  manualIsOpen: false,
  withinBusinessHours: false,
  temporaryPauseReason: '',
  acceptsDelivery: true,
  acceptsPickup: true,
  paymentMethods: ['pix', 'cash'],
  pixKeyConfigured: false,
  pixKeyType: 'Celular',
  pixKeyMasked: '—',
  deliveryEtaMin: 30,
  deliveryEtaMax: 50,
  pickupEtaMin: 20,
  deliveryNeighborhoods: [],
  deliveryInstructions: '',
  catalogBannerMessage: '',
  timezone: 'America/Sao_Paulo',
  logoUrl: '/images/brand/logo-martins.png',
  businessHours: [],
  exceptions: [],
};

function playSoftOrderBeep(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // Autoplay bloqueado antes de interação
  }
}

export interface AdminFloatingToast {
  id: number;
  text: string;
  isError: boolean;
  isStoreStatus?: boolean;
}

interface AdminStoreContextValue {
  mode: DataSourceMode;
  setMode: (mode: DataSourceMode) => void;
  isLiveAuthenticated: boolean;
  isLoadingData: boolean;
  loadError: string | null;
  floatingToasts: AdminFloatingToast[];
  showFloatingToast: (
    text: string,
    isError?: boolean,
    options?: { durationMs?: number; isStoreStatus?: boolean }
  ) => void;
  dismissFloatingToast: (id: number) => void;
  lastSyncedAt: string | null;
  connection: SystemConnectionState;
  assistantHealth: AssistantHealthStatus | null;
  soundAlertsEnabled: boolean;
  setSoundAlertsEnabled: (enabled: boolean) => void;
  refreshAll: () => Promise<void>;

  orders: AdminOrder[];
  salesSeries90d: SalesSeriesPoint[];
  categories: AdminCategory[];
  products: AdminProduct[];
  conversations: WhatsAppConversation[];
  inventoryItems: InventoryItem[];
  inventoryMovements: InventoryMovement[];
  productRecipes: ProductRecipe[];
  financialTransactions: FinancialTransaction[];
  dailyClosings: DailyClosing[];
  customers: AdminCustomer[];
  teamMembers: AdminUser[];
  storeSettings: AdminStoreSettings;
  assistantSettings: AssistantSettings;
  auditLogs: AuditLogEntry[];
  notifications: AdminNotification[];

  pendingOrdersCount: number;
  unreadWhatsAppCount: number;
  lowStockCount: number;
  unreadNotificationsCount: number;

  toggleStoreOpen: (nextOpen: boolean, reason?: string) => { ok: boolean; message: string };
  updateOrderStatus: (
    orderId: string,
    nextStatus: OrderStatus,
    note?: string,
    options?: OrderStatusTransitionOptions
  ) => Promise<{ ok: boolean; message: string; status?: OrderStatus }>;
  resendOrderNotification: (
    orderId: string,
    notificationId: string
  ) => Promise<{ ok: boolean; message: string }>;
  createManualOrder: (draft: ManualOrderDraft) => { ok: boolean; order?: AdminOrder; message: string };
  simulateIncomingOrder: () => void;

  setConversationStatus: (conversationId: string, status: ConversationStatus) => { ok: boolean; message: string };
  sendWhatsAppReply: (conversationId: string, body: string) => { ok: boolean; message: string };
  markConversationRead: (conversationId: string) => void;

  saveCategory: (cat: Omit<AdminCategory, 'id'> & { id?: string }) => { ok: boolean; message: string };
  deleteCategory: (categoryId: string) => { ok: boolean; message: string };
  reorderCategory: (categoryId: string, direction: 'up' | 'down') => void;
  saveProduct: (prod: Omit<AdminProduct, 'id'> & { id?: string }) => { ok: boolean; message: string };
  toggleProductAvailability: (productId: string) => { ok: boolean; message: string };
  deleteProduct: (productId: string) => { ok: boolean; message: string };

  saveInventoryItem: (
    item: Omit<InventoryItem, 'id' | 'updatedAt'> & { id?: string }
  ) => Promise<{ ok: boolean; message: string }>;
  deleteInventoryItem: (itemId: string) => Promise<{ ok: boolean; message: string }>;
  recordStockMovement: (
    itemId: string,
    type: StockMovementType,
    quantity: number,
    reason: string
  ) => { ok: boolean; message: string };
  saveProductRecipe: (recipe: ProductRecipe) => { ok: boolean; message: string };

  addFinancialTransaction: (
    entry: Omit<FinancialTransaction, 'id' | 'createdBy'>
  ) => { ok: boolean; message: string };
  recordDailyClosing: (
    closing: Omit<DailyClosing, 'id' | 'closedBy' | 'closedAt'>
  ) => { ok: boolean; message: string };

  saveTeamMember: (
    member: Omit<AdminUser, 'id' | 'avatarInitials' | 'authMode' | 'lastLoginAt' | 'createdAt'> & {
      id?: string;
      password?: string;
    }
  ) => Promise<{ ok: boolean; message: string }>;
  updateTeamMember: (
    memberId: string,
    member: {
      name: string;
      email: string;
      phone: string;
      role: AdminRole;
      active: boolean;
    }
  ) => Promise<{ ok: boolean; message: string }>;
  deleteTeamMember: (memberId: string) => Promise<{ ok: boolean; message: string }>;
  toggleTeamMemberActive: (memberId: string) => { ok: boolean; message: string };
  resetTeamMemberPassword: (
    memberId: string,
    newPassword: string
  ) => Promise<{ ok: boolean; message: string }>;
  updateStoreSettings: (patch: Partial<AdminStoreSettings>) => { ok: boolean; message: string };
  updateCatalogPhone: (rawPhone: string) => Promise<{ ok: boolean; message: string }>;
  updateStorePix: (pixKeyType: string, pixKey: string) => Promise<{ ok: boolean; message: string }>;
  updateAssistantSettings: (
    patch: Partial<AssistantSettings>
  ) => Promise<{ ok: boolean; message: string }>;
  updateOrderNotificationSettings: (
    settings: OrderNotificationSettings
  ) => Promise<{ ok: boolean; message: string }>;
  markAllNotificationsRead: () => void;
  dismissNotification: (id: string) => void;
  appendAuditLog: (entry: {
    category: AuditCategory;
    action: string;
    targetEntity: string;
    targetId: string;
    beforeValue?: string | null;
    afterValue?: string | null;
  }) => void;
}

const AdminStoreContext = createContext<AdminStoreContextValue | undefined>(undefined);

function deriveCustomersFromOrders(orders: AdminOrder[]): AdminCustomer[] {
  const byPhone = new Map<string, AdminOrder[]>();
  for (const order of orders) {
    const key = order.customerPhone.replace(/\D/g, '') || order.customerName.toLowerCase();
    const list = byPhone.get(key) ?? [];
    list.push(order);
    byPhone.set(key, list);
  }

  const now = Date.now();
  const customers: AdminCustomer[] = [];

  for (const [key, custOrders] of byPhone.entries()) {
    const sorted = [...custOrders].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    const validOrders = sorted.filter((o) => o.status !== 'cancelled');
    const totalSpent = roundMoney(validOrders.reduce((acc, o) => acc + o.total, 0));
    const latest = sorted[sorted.length - 1];
    const earliest = sorted[0];
    const daysSinceLast = (now - new Date(latest.createdAt).getTime()) / 86_400_000;

    const itemCounts = new Map<string, number>();
    for (const o of validOrders) {
      for (const item of o.items) {
        itemCounts.set(item.productName, (itemCounts.get(item.productName) ?? 0) + item.quantity);
      }
    }
    const favoriteItems = Array.from(itemCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name]) => name);

    const tags: AdminCustomer['tags'] = [];
    if (validOrders.length >= 2) tags.push('recorrente');
    else tags.push('novo');
    if (totalSpent >= 120) tags.push('vip');
    if (daysSinceLast >= 14) tags.push('inativo');

    const latestWithAddress = [...sorted].reverse().find((o) => o.deliveryAddress);

    customers.push({
      id: `cust-${key}`,
      name: latest.customerName,
      phone: latest.customerPhone,
      address: latestWithAddress?.deliveryAddress ?? null,
      neighborhood: latestWithAddress?.neighborhood ?? null,
      firstOrderAt: earliest.createdAt,
      lastOrderAt: latest.createdAt,
      ordersCount: validOrders.length,
      totalSpent,
      averageTicket: validOrders.length > 0 ? roundMoney(totalSpent / validOrders.length) : 0,
      favoriteItems,
      tags,
    });
  }

  return customers.sort((a, b) => b.totalSpent - a.totalSpent);
}

export function AdminStoreProvider({ children }: { children: ReactNode }) {
  const { user } = useAdminAuth();
  const isLiveAuthenticated = user?.authMode === 'supabase';

  const [mode, setModeState] = useState<DataSourceMode>('live');

  useEffect(() => {
    if (isLiveAuthenticated) {
      setModeState('live');
    }
  }, [isLiveAuthenticated]);

  const [isLoadingData, setIsLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [floatingToasts, setFloatingToasts] = useState<AdminFloatingToast[]>([]);
  const toastTimersRef = useRef<Map<number, number>>(new Map());
  const toastSeqRef = useRef(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [soundAlertsEnabled, setSoundAlertsEnabled] = useState(true);

  const [connection, setConnection] = useState<SystemConnectionState>({
    apiOnline: true,
    assistantOnline: true,
    supabaseConfigured: isSupabaseConfigured(),
    realtimeConnected: false,
    realtimePublished: REALTIME_PUBLICATION_READY,
    lastCheckedAt: null,
    latencyMs: null,
    error: null,
  });
  const [assistantHealth, setAssistantHealth] = useState<AssistantHealthStatus | null>(null);

  // Estado LIVE (100% real do Supabase via martins-admin + martins-api — NUNCA misturado com mocks!)
  const [liveOrders, setLiveOrders] = useState<AdminOrder[]>([]);
  const [liveSales90d, setLiveSales90d] = useState<SalesSeriesPoint[]>([]);
  const [liveCategories, setLiveCategories] = useState<AdminCategory[]>([]);
  const [liveProducts, setLiveProducts] = useState<AdminProduct[]>([]);
  const [liveConversations, setLiveConversations] = useState<WhatsAppConversation[]>([]);
  const [liveInvItems, setLiveInvItems] = useState<InventoryItem[]>([]);
  const [liveInvMovements, setLiveInvMovements] = useState<InventoryMovement[]>([]);
  const [liveRecipes, setLiveRecipes] = useState<ProductRecipe[]>([]);
  const [liveFinTx, setLiveFinTx] = useState<FinancialTransaction[]>([]);
  const [liveClosings, setLiveClosings] = useState<DailyClosing[]>([]);
  const [liveTeam, setLiveTeam] = useState<AdminUser[]>([]);
  const [liveStoreSettings, setLiveStoreSettings] = useState<AdminStoreSettings>(EMPTY_STORE_SHELL);
  const [liveAssistantSettings, setLiveAssistantSettings] = useState<AssistantSettings>(() =>
    createDemoAssistantSettings()
  );
  const [liveAuditLogs, setLiveAuditLogs] = useState<AuditLogEntry[]>([]);

  // Estado DEMO (sandbox isolado em memória — NUNCA gravado no Supabase!)
  const [demoOrders, setDemoOrders] = useState<AdminOrder[]>(() => createDemoOrders());
  const [demoSales90d] = useState<SalesSeriesPoint[]>(() => createDemoSalesSeries90Days());
  const [demoCategories, setDemoCategories] = useState<AdminCategory[]>(() => createDemoCategories());
  const [demoProducts, setDemoProducts] = useState<AdminProduct[]>(() => createDemoProducts());
  const [demoConversations, setDemoConversations] = useState<WhatsAppConversation[]>(() =>
    createDemoConversations()
  );
  const initialInv = useMemo(() => createDemoInventory(), []);
  const [demoInvItems, setDemoInvItems] = useState<InventoryItem[]>(initialInv.items);
  const [demoInvMovements, setDemoInvMovements] = useState<InventoryMovement[]>(initialInv.movements);
  const [demoRecipes, setDemoRecipes] = useState<ProductRecipe[]>(initialInv.recipes);

  const initialFin = useMemo(() => createDemoFinance(), []);
  const [demoFinTx, setDemoFinTx] = useState<FinancialTransaction[]>(initialFin.transactions);
  const [demoClosings, setDemoClosings] = useState<DailyClosing[]>(initialFin.closings);
  const [demoTeam, setDemoTeam] = useState<AdminUser[]>(() => createDemoTeam());
  const [demoStore, setDemoStore] = useState<AdminStoreSettings>(() => createDemoStoreSettings());
  const [demoAssistant, setDemoAssistant] = useState<AssistantSettings>(() =>
    createDemoAssistantSettings()
  );
  const [demoAuditLogs, setDemoAuditLogs] = useState<AuditLogEntry[]>(() => createDemoAuditLogs());

  const [realtimeNotifications, setRealtimeNotifications] = useState<AdminNotification[]>([]);
  const [readNotificationIds, setReadNotificationIds] = useState<Set<string>>(() => new Set());
  const [dismissedNotificationIds, setDismissedNotificationIds] = useState<Set<string>>(() => new Set());

  const dismissFloatingToast = useCallback((id: number) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setFloatingToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showFloatingToast = useCallback(
    (
      text: string,
      isError = false,
      options?: { durationMs?: number; isStoreStatus?: boolean }
    ) => {
      const clean = text.trim();
      if (!clean) return;
      const id = ++toastSeqRef.current;
      const isStoreStatus = Boolean(options?.isStoreStatus);
      const durationMs = options?.durationMs ?? (isStoreStatus ? 3500 : isError ? 5000 : 4000);

      setFloatingToasts((prev) => {
        const filtered = prev.filter((t) => {
          const shouldReplace =
            (isStoreStatus && t.isStoreStatus) || t.text === clean;
          if (shouldReplace) {
            const oldTimer = toastTimersRef.current.get(t.id);
            if (oldTimer) {
              window.clearTimeout(oldTimer);
              toastTimersRef.current.delete(t.id);
            }
          }
          return !shouldReplace;
        });
        const next = [...filtered, { id, text: clean, isError, isStoreStatus }];
        if (next.length > 3) {
          const evicted = next.shift();
          if (evicted) {
            const oldTimer = toastTimersRef.current.get(evicted.id);
            if (oldTimer) {
              window.clearTimeout(oldTimer);
              toastTimersRef.current.delete(evicted.id);
            }
          }
        }
        return next;
      });

      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setFloatingToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const appendAuditLog = useCallback(
    (entry: {
      category: AuditCategory;
      action: string;
      targetEntity: string;
      targetId: string;
      beforeValue?: string | null;
      afterValue?: string | null;
    }) => {
      if (mode !== 'demo') return;
      const log: AuditLogEntry = {
        id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actorName: user?.name ?? 'Administrador',
        actorRole: user?.role ?? 'owner',
        category: entry.category,
        action: entry.action,
        targetEntity: entry.targetEntity,
        targetId: entry.targetId,
        beforeValue: entry.beforeValue ?? null,
        afterValue: entry.afterValue ?? null,
        createdAt: new Date().toISOString(),
      };
      setDemoAuditLogs((prev) => [log, ...prev]);
    },
    [mode, user]
  );

  const refreshAll = useCallback(async () => {
    setIsLoadingData(true);
    setLoadError(null);
    try {
      const [apiHealth, assistantStatus] = await Promise.allSettled([
        checkLiveApiHealth(),
        checkLiveAssistantHealth(),
      ]);

      const apiOk = apiHealth.status === 'fulfilled' && apiHealth.value.online;
      const latency = apiHealth.status === 'fulfilled' ? apiHealth.value.latencyMs : null;
      const assistantOk = assistantStatus.status === 'fulfilled' && assistantStatus.value.online;

      if (assistantStatus.status === 'fulfilled') {
        setAssistantHealth(assistantStatus.value);
      }

      if (isLiveAuthenticated) {
        try {
          const boot = await fetchAdminBootstrap();
          setLiveOrders(boot.orders);
          setLiveSales90d(boot.sales_series_90d);
          setLiveCategories(boot.categories);
          setLiveProducts(boot.products);
          setLiveConversations(boot.conversations);
          setLiveStoreSettings(boot.store_settings);
          const defaultAssistant = createDemoAssistantSettings();
          setLiveAssistantSettings({
            ...defaultAssistant,
            ...boot.assistant_settings,
            rules: {
              ...defaultAssistant.rules,
              ...(boot.assistant_settings?.rules ?? {}),
            },
            orderStatusNotifications: mergeOrderNotificationSettings(
              boot.assistant_settings?.orderStatusNotifications
            ),
          });
          setLiveInvItems(boot.inventory_items);
          setLiveInvMovements(boot.inventory_movements);
          setLiveRecipes(boot.product_recipes);
          setLiveFinTx(boot.financial_transactions);
          setLiveClosings(boot.daily_closings);
          setLiveTeam(boot.team_members);
          setLiveAuditLogs(boot.audit_logs);
        } catch (err) {
          if (mode === 'live') {
            setLoadError(
              err instanceof Error
                ? err.message
                : 'Não foi possível carregar os dados da lanchonete agora.'
            );
          }
        }
      } else {
        try {
          const catalog = await fetchLiveCatalogForAdmin();
          setLiveCategories(catalog.categories);
          setLiveProducts(catalog.products);
          setLiveStoreSettings(catalog.store);
        } catch (err) {
          if (mode === 'live') {
            setLoadError(
              err instanceof Error ? err.message : 'Não foi possível carregar o cardápio agora.'
            );
          }
        }
      }

      setConnection((prev) => ({
        ...prev,
        apiOnline: apiOk,
        assistantOnline: assistantOk,
        supabaseConfigured: isSupabaseConfigured(),
        lastCheckedAt: new Date().toISOString(),
        latencyMs: latency,
        error: apiOk
          ? null
          : apiHealth.status === 'fulfilled'
            ? apiHealth.value.error
            : 'Serviço temporariamente indisponível',
      }));
      setLastSyncedAt(new Date().toISOString());
    } finally {
      setIsLoadingData(false);
    }
  }, [isLiveAuthenticated, mode]);

  useEffect(() => {
    void refreshAll();
    const interval = window.setInterval(() => {
      void checkLiveApiHealth().then((health) => {
        setConnection((prev) => ({
          ...prev,
          apiOnline: health.online,
          latencyMs: health.latencyMs,
          lastCheckedAt: new Date().toISOString(),
          error: health.error,
        }));
      });
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [refreshAll]);

  useEffect(() => {
    const sub = subscribeToOrderEvents(
      isLiveAuthenticated && mode === 'live',
      (evt) => {
        if (evt.table === 'orders' && evt.eventType === 'INSERT') {
          if (soundAlertsEnabled) playSoftOrderBeep();
          setRealtimeNotifications((prev) => [
            {
              id: `rt-${Date.now()}`,
              title: evt.orderNumber ? `Novo Pedido #${evt.orderNumber}` : 'Novo pedido recebido',
              description: 'Atualizado automaticamente em tempo real.',
              severity: 'info',
              module: 'orders',
              read: false,
              createdAt: new Date().toISOString(),
            },
            ...prev,
          ]);
        }
        void refreshAll();
      },
      (connected) => {
        setConnection((prev) => ({ ...prev, realtimeConnected: connected }));
      }
    );
    return () => sub.unsubscribe();
  }, [isLiveAuthenticated, mode, refreshAll, soundAlertsEnabled]);

  const setMode = useCallback((next: DataSourceMode) => {
    setModeState(next);
  }, []);

  const runLiveBackend = useCallback(
    (actionLabel: string, task: () => Promise<unknown>): { ok: boolean; message: string } => {
      if (!isLiveAuthenticated) {
        return {
          ok: false,
          message: `Para salvar "${actionLabel}", entre com sua conta da lanchonete na tela de login.`,
        };
      }
      void task()
        .then(async () => {
          showFloatingToast(`${actionLabel} salvo com sucesso!`, false);
          await refreshAll();
        })
        .catch((err) => {
          showFloatingToast(
            err instanceof Error ? err.message : `Não foi possível concluir "${actionLabel}".`,
            true
          );
        });
      return { ok: true, message: '' };
    },
    [isLiveAuthenticated, refreshAll, showFloatingToast]
  );

  // ---------------- Ações operacionais ----------------
  const toggleStoreOpen = useCallback(
    (nextOpen: boolean, reason?: string) => {
      if (mode === 'live') {
        if (!isLiveAuthenticated) {
          return {
            ok: false,
            message: 'Entre com sua conta da lanchonete na tela de login para alterar o status da loja.',
          };
        }
        const prevManual = liveStoreSettings.manualIsOpen;
        const prevIsOpen = liveStoreSettings.isOpen;
        const prevDeliveryOpen = liveStoreSettings.deliveryOpenNow;
        setLiveStoreSettings((prev) => ({
          ...prev,
          manualIsOpen: nextOpen,
          isOpen: nextOpen && prev.withinBusinessHours,
          deliveryOpenNow: nextOpen && Boolean(prev.withinDeliveryHours),
        }));
        showFloatingToast(nextOpen ? 'Loja Aberta' : 'Loja Fechada', !nextOpen, {
          durationMs: 3500,
          isStoreStatus: true,
        });
        void adminBackendClient
          .toggleStoreOpen(nextOpen)
          .then(async () => {
            await refreshAll();
          })
          .catch((err) => {
            setLiveStoreSettings((prev) => ({
              ...prev,
              manualIsOpen: prevManual,
              isOpen: prevIsOpen,
              deliveryOpenNow: prevDeliveryOpen,
            }));
            setFloatingToasts((prev) => prev.filter((t) => !t.isStoreStatus));
            showFloatingToast(
              err instanceof Error ? err.message : 'Não foi possível alterar o status da loja.',
              true
            );
          });
        return {
          ok: true,
          message: '',
        };
      }

      const prevState = demoStore.isOpen;
      setDemoStore((prev) => ({
        ...prev,
        isOpen: nextOpen,
        manualIsOpen: nextOpen,
        temporaryPauseReason: nextOpen ? '' : (reason?.trim() ?? ''),
      }));
      showFloatingToast(nextOpen ? 'Loja Aberta' : 'Loja Fechada', !nextOpen, {
        durationMs: 3500,
        isStoreStatus: true,
      });
      appendAuditLog({
        category: 'store_status',
        action: nextOpen ? 'Loja aberta manualmente' : 'Loja fechada manualmente',
        targetEntity: 'Status da Loja',
        targetId: '1',
        beforeValue: prevState ? 'Aberta' : 'Fechada',
        afterValue: `${nextOpen ? 'Aberta' : 'Fechada'}${reason ? ` (${reason})` : ''}`,
      });
      return {
        ok: true,
        message: '',
      };
    },
    [
      mode,
      isLiveAuthenticated,
      liveStoreSettings.manualIsOpen,
      liveStoreSettings.isOpen,
      liveStoreSettings.deliveryOpenNow,
      showFloatingToast,
      refreshAll,
      demoStore.isOpen,
      appendAuditLog,
    ]
  );

  const updateOrderStatus = useCallback(
    async (
      orderId: string,
      nextStatus: OrderStatus,
      note?: string,
      options?: OrderStatusTransitionOptions
    ): Promise<{ ok: boolean; message: string; status?: OrderStatus }> => {
      const sourceOrders = mode === 'live' ? liveOrders : demoOrders;
      const target = sourceOrders.find((o) => o.id === orderId);
      if (!target) return { ok: false, message: 'Pedido não encontrado.' };

      const isAtomicConfirmToPrepare =
        Boolean(options?.autoConfirm) &&
        target.status === 'pending_confirmation' &&
        nextStatus === 'preparing';

      const isAtomicDeliveryDispatch =
        Boolean(options?.autoDispatchDelivery) &&
        target.status === 'preparing' &&
        target.deliveryType === 'delivery' &&
        (nextStatus === 'ready' || nextStatus === 'out_for_delivery');

      if (target.status === nextStatus && !isAtomicDeliveryDispatch) {
        return {
          ok: true,
          status: target.status,
          message: `Pedido #${target.orderNumber} já está em "${ORDER_STATUS_LABELS[target.status]}".`,
        };
      }

      if (
        !isAtomicConfirmToPrepare &&
        !isAtomicDeliveryDispatch &&
        !canTransitionOrderStatus(target.status, nextStatus, target.deliveryType)
      ) {
        return {
          ok: false,
          message: `Transição inválida: não é permitido mudar de "${ORDER_STATUS_LABELS[target.status]}" para "${ORDER_STATUS_LABELS[nextStatus]}".`,
        };
      }

      // MODO LIVE: aguarda confirmação real e persistida no backend ANTES de declarar sucesso (Correção Problema 1)
      if (mode === 'live') {
        if (!isLiveAuthenticated) {
          return {
            ok: false,
            message: 'Entre com sua conta da lanchonete na tela de login para alterar o status do pedido.',
          };
        }
        try {
          const res = await adminBackendClient.updateOrderStatus(orderId, nextStatus, note, options);
          const finalStatus = res.status ?? (isAtomicDeliveryDispatch ? 'out_for_delivery' : nextStatus);
          await refreshAll();
          return {
            ok: true,
            status: finalStatus,
            message:
              finalStatus === 'out_for_delivery' && isAtomicDeliveryDispatch
                ? `Pedido #${target.orderNumber} pronto e liberado para entrega!`
                : `Pedido #${target.orderNumber} atualizado para ${ORDER_STATUS_LABELS[finalStatus]}.`,
          };
        } catch (err) {
          return {
            ok: false,
            message:
              err instanceof Error
                ? err.message
                : 'Não foi possível confirmar a alteração de status no servidor.',
          };
        }
      }

      // MODO DEMO: simula a mesma transição atômica + fila Transactional Outbox + registro no chat
      const nowIso = new Date().toISOString();
      const actor = user?.name ?? 'Operador';
      const steps: OrderStatus[] = isAtomicConfirmToPrepare
        ? ['confirmed', 'preparing']
        : isAtomicDeliveryDispatch
          ? ['ready', 'out_for_delivery']
          : [nextStatus];
      const finalStatus = steps[steps.length - 1];
      const notifSettings = mergeOrderNotificationSettings(demoAssistant.orderStatusNotifications);
      const finalEventType = resolveEventTypeForStatus(finalStatus, target.deliveryType);
      const normalizedPhone = normalizeBrCustomerPhone(target.customerPhone);

      let generatedDemoMessage: string | null = null;
      let generatedNotifId: string | null = null;
      let demoNotifToAppend: OrderCustomerNotification | null = null;

      if (finalStatus !== 'cancelled' && finalEventType) {
        const alreadyExists = (target.notifications ?? []).some(
          (n) => n.eventType === finalEventType
        );
        if (!alreadyExists) {
          const isEnabled = notifSettings.enabled && notifSettings.events[finalEventType];
          const skipReason = !isEnabled
            ? 'disabled_by_settings'
            : !target.customerPhone.trim()
              ? 'missing_phone'
              : !normalizedPhone
                ? 'invalid_phone'
                : null;

          generatedNotifId = `demo-notif-${target.id}-${finalEventType}`;
          if (!skipReason) {
            const tplKey = resolveTemplateKey(finalEventType, target.deliveryType);
            const storeAddr = [
              demoStore.address,
              demoStore.city && demoStore.state
                ? `${demoStore.city}/${demoStore.state}`
                : demoStore.city,
            ]
              .filter(Boolean)
              .join(' — ');
            generatedDemoMessage = renderOrderNotificationTemplate(
              notifSettings.templates[tplKey],
              {
                customerName: target.customerName,
                orderNumber: target.orderNumber,
                deliveryType: target.deliveryType,
                statusLabel: getStatusLabelForEvent(finalEventType, target.deliveryType),
                storeName: demoStore.name,
                storeAddress: storeAddr,
              }
            );
          }

          demoNotifToAppend = {
            id: generatedNotifId,
            orderId: target.id,
            orderNumber: target.orderNumber,
            eventType: finalEventType,
            deliveryType: target.deliveryType,
            targetStatus: finalStatus,
            status: skipReason ? 'skipped' : 'sent',
            skipReason,
            attemptCount: skipReason ? 0 : 1,
            maxAttempts: 5,
            nextRetryAt: null,
            providerMessageId: skipReason ? null : `3EB0DEMO${Date.now()}`,
            providerDeliveryStatus: skipReason ? null : 'sent',
            lastError: null,
            triggeredBy: 'status_update',
            resendCount: 0,
            lastResentAt: null,
            lastResentBy: null,
            sentAt: skipReason ? null : nowIso,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
        }
      }

      setDemoOrders((prev) =>
        prev.map((order) => {
          if (order.id !== orderId) return order;

          const newHistory = [...order.history];
          let prevSt = order.status;
          for (const st of steps) {
            const stepNote =
              st === 'confirmed' && steps.length > 1
                ? 'Confirmado automaticamente ao iniciar o preparo'
                : st === 'ready' && steps.length > 1
                  ? 'Pedido finalizado na cozinha'
                  : st === 'out_for_delivery' && steps.length > 1
                    ? note?.trim() || 'Pedido pronto e liberado para entrega'
                    : note?.trim() || `Status alterado para ${ORDER_STATUS_LABELS[st]}`;
            newHistory.push({
              id: `h-${Date.now()}-${st}`,
              orderId: order.id,
              oldStatus: prevSt,
              newStatus: st,
              note: stepNote,
              changedBy: actor,
              createdAt: nowIso,
            });
            prevSt = st;
          }

          let nextNotifs: OrderCustomerNotification[] = [...(order.notifications ?? [])];
          if (finalStatus === 'cancelled') {
            nextNotifs = nextNotifs.map((n) =>
              n.status === 'pending' || n.status === 'failed'
                ? { ...n, status: 'skipped', skipReason: 'order_cancelled', updatedAt: nowIso }
                : n
            );
          } else if (finalEventType) {
            const targetRank = ORDER_NOTIFICATION_EVENT_RANK[finalEventType];
            nextNotifs = nextNotifs.map((n) =>
              (n.status === 'pending' || n.status === 'failed') &&
              ORDER_NOTIFICATION_EVENT_RANK[n.eventType] < targetRank
                ? {
                    ...n,
                    status: 'skipped',
                    skipReason: 'superseded_by_newer_status',
                    updatedAt: nowIso,
                  }
                : n
            );

            if (
              demoNotifToAppend &&
              !nextNotifs.some((n) => n.eventType === demoNotifToAppend.eventType)
            ) {
              nextNotifs.push(demoNotifToAppend);
            }
          }

          return {
            ...order,
            status: finalStatus,
            paymentStatus:
              finalStatus === 'delivered'
                ? 'paid'
                : finalStatus === 'cancelled' && order.paymentStatus === 'paid'
                  ? 'refunded'
                  : order.paymentStatus,
            kitchenNotificationStatus:
              steps.includes('confirmed') ? 'sent' : order.kitchenNotificationStatus,
            notifications: nextNotifs,
            updatedAt: nowIso,
            history: newHistory,
          };
        })
      );

      // Registra notificação automática no histórico da conversa SEM alterar bot_active / human_active
      if (generatedDemoMessage && normalizedPhone && finalEventType) {
        const msgText = generatedDemoMessage;
        const notifIdRef = generatedNotifId;
        setDemoConversations((prev) => {
          const idx = prev.findIndex(
            (c) => normalizeBrCustomerPhone(c.customerPhone) === normalizedPhone
          );
          const sysMsg = {
            id: `sys-notif-${Date.now()}`,
            conversationId: idx >= 0 ? prev[idx].id : `conv-demo-${normalizedPhone}`,
            orderId: target.id,
            direction: 'outbound' as const,
            actor: 'system' as const,
            messageType: 'order_status_notification',
            body: msgText,
            providerMessageId: `3EB0DEMO${Date.now()}`,
            deliveryStatus: 'sent' as const,
            metadata: {
              auto_order_notification: true,
              notification_id: notifIdRef,
              event_type: finalEventType,
              order_number: target.orderNumber,
            },
            createdAt: nowIso,
          };
          if (idx >= 0) {
            return prev.map((c, i) =>
              i === idx
                ? {
                    ...c,
                    lastMessagePreview: msgText.split('\n')[0] || msgText,
                    lastMessageAt: nowIso,
                    messages: [...c.messages, sysMsg],
                  }
                : c
            );
          }
          return [
            {
              id: sysMsg.conversationId,
              customerPhone: normalizedPhone,
              customerName: target.customerName,
              status: 'bot_active',
              activeOrderId: target.id,
              activeOrderNumber: target.orderNumber,
              unreadCount: 0,
              lastMessagePreview: msgText.split('\n')[0] || msgText,
              lastMessageAt: nowIso,
              humanTakenAt: null,
              humanTakenBy: null,
              botResumedAt: null,
              totalCustomerOrders: 1,
              totalCustomerSpent: target.total,
              messages: [sysMsg],
            },
            ...prev,
          ];
        });
      }

      appendAuditLog({
        category: finalStatus === 'cancelled' ? 'cancellation' : 'order',
        action: `Alteração de status para ${ORDER_STATUS_LABELS[finalStatus]}`,
        targetEntity: 'orders',
        targetId: `#${target.orderNumber}`,
        beforeValue: target.status,
        afterValue: finalStatus,
      });

      return {
        ok: true,
        status: finalStatus,
        message:
          finalStatus === 'out_for_delivery' && isAtomicDeliveryDispatch
            ? `Pedido #${target.orderNumber} pronto e liberado para entrega!`
            : `Pedido #${target.orderNumber} atualizado para ${ORDER_STATUS_LABELS[finalStatus]}.`,
      };
    },
    [
      mode,
      liveOrders,
      demoOrders,
      isLiveAuthenticated,
      refreshAll,
      user,
      demoAssistant.orderStatusNotifications,
      demoStore.address,
      demoStore.city,
      demoStore.state,
      demoStore.name,
      appendAuditLog,
    ]
  );

  const resendOrderNotification = useCallback(
    async (
      orderId: string,
      notificationId: string
    ): Promise<{ ok: boolean; message: string }> => {
      if (mode === 'live') {
        if (!isLiveAuthenticated) {
          return {
            ok: false,
            message: 'Entre com sua conta da lanchonete para reenviar notificações.',
          };
        }
        try {
          const res = await adminBackendClient.resendOrderNotification(orderId, notificationId);
          await refreshAll();
          return {
            ok: true,
            message: res.message || 'Notificação reenviada com sucesso ao cliente!',
          };
        } catch (err) {
          return {
            ok: false,
            message:
              err instanceof Error
                ? err.message
                : 'Não foi possível reenviar a notificação agora.',
          };
        }
      }

      const target = demoOrders.find((o) => o.id === orderId);
      const notif = target?.notifications?.find((n) => n.id === notificationId);
      if (!target || !notif) {
        return { ok: false, message: 'Notificação não encontrada.' };
      }
      if (target.status === 'cancelled') {
        return { ok: false, message: 'Não é possível reenviar notificações de pedidos cancelados.' };
      }
      const nowIso = new Date().toISOString();
      const actor = user?.name ?? 'Operador';
      setDemoOrders((prev) =>
        prev.map((o) =>
          o.id !== orderId
            ? o
            : {
                ...o,
                notifications: (o.notifications ?? []).map((n) =>
                  n.id !== notificationId
                    ? n
                    : {
                        ...n,
                        status: 'sent',
                        skipReason: null,
                        lastError: null,
                        sentAt: nowIso,
                        resendCount: n.resendCount + 1,
                        lastResentAt: nowIso,
                        lastResentBy: actor,
                        updatedAt: nowIso,
                      }
                ),
              }
        )
      );
      appendAuditLog({
        category: 'assistant',
        action: 'Reenvio manual de notificação de pedido',
        targetEntity: 'Notificações WhatsApp',
        targetId: `#${target.orderNumber}`,
        beforeValue: notif.eventType,
        afterValue: `Reenviado (#${notif.resendCount + 1})`,
      });
      return { ok: true, message: 'Notificação reenviada com sucesso (modo demonstração)!' };
    },
    [mode, isLiveAuthenticated, refreshAll, demoOrders, user, appendAuditLog]
  );

  const createManualOrder = useCallback(
    (draft: ManualOrderDraft) => {
      if (!draft.customerName.trim() || !draft.customerPhone.trim()) {
        return { ok: false, message: 'Informe nome e telefone do cliente.' };
      }
      if (draft.items.length === 0) {
        return { ok: false, message: 'Adicione pelo menos um item ao pedido.' };
      }
      if (draft.deliveryType === 'delivery' && !draft.deliveryAddress.trim()) {
        return { ok: false, message: 'Endereço é obrigatório para pedidos de entrega.' };
      }

      if (mode === 'live') {
        return runLiveBackend('Registrar Pedido Manual', () =>
          adminBackendClient.createManualOrder(draft)
        );
      }

      const subtotal = roundMoney(
        draft.items.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0)
      );
      const deliveryFee = draft.deliveryType === 'delivery' ? demoStore.deliveryFee : 0;
      const total = roundMoney(subtotal + deliveryFee);
      const changeForNum =
        draft.paymentMethod === 'cash' && draft.changeFor.trim()
          ? Number(draft.changeFor.replace(',', '.'))
          : null;

      if (changeForNum !== null && (Number.isNaN(changeForNum) || changeForNum < total)) {
        return {
          ok: false,
          message: 'O valor do troco deve ser maior ou igual ao total do pedido.',
        };
      }

      const nextNumber = demoOrders.reduce((max, o) => Math.max(max, o.orderNumber), 1042) + 1;
      const nowIso = new Date().toISOString();
      const orderId = `ord-${nextNumber}`;

      const newOrder: AdminOrder = {
        id: orderId,
        orderNumber: nextNumber,
        idempotencyKey: `manual-${Date.now()}`,
        customerName: draft.customerName.trim(),
        customerPhone: draft.customerPhone.replace(/\D/g, ''),
        deliveryType: draft.deliveryType,
        deliveryAddress: draft.deliveryType === 'delivery' ? draft.deliveryAddress.trim() : null,
        addressComplement: draft.addressComplement.trim() || null,
        neighborhood: draft.neighborhood.trim() || null,
        referencePoint: draft.referencePoint.trim() || null,
        paymentMethod: draft.paymentMethod,
        paymentStatus: 'pending',
        changeFor: changeForNum,
        customerNotes: draft.customerNotes.trim() || null,
        subtotal,
        deliveryFee,
        discount: 0,
        total,
        status: 'confirmed',
        channel: 'manual',
        kitchenNotificationStatus: 'sent',
        items: draft.items.map((item, idx) => ({
          id: `oi-${nextNumber}-${idx + 1}`,
          productId: item.productId,
          variantId: item.variantId,
          productName: item.productName,
          variantName: item.variantName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: roundMoney(item.unitPrice * item.quantity),
          itemNotes: item.notes.trim() || null,
          addons: [],
        })),
        history: [
          {
            id: `h-${nextNumber}-1`,
            orderId,
            oldStatus: null,
            newStatus: 'confirmed',
            note: 'Pedido manual criado pelo painel administrativo',
            changedBy: user?.name ?? 'Operador',
            createdAt: nowIso,
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setDemoOrders((prev) => [newOrder, ...prev]);
      if (soundAlertsEnabled) playSoftOrderBeep();
      appendAuditLog({
        category: 'order',
        action: 'Pedido manual registrado',
        targetEntity: 'orders',
        targetId: `#${nextNumber}`,
        afterValue: `Total R$ ${total.toFixed(2)} (${draft.paymentMethod})`,
      });
      return { ok: true, order: newOrder, message: `Pedido #${nextNumber} registrado com sucesso.` };
    },
    [mode, runLiveBackend, demoOrders, demoStore.deliveryFee, user, soundAlertsEnabled, appendAuditLog]
  );

  const simulateIncomingOrder = useCallback(() => {
    if (mode !== 'demo') return;
    const nextNumber = demoOrders.reduce((max, o) => Math.max(max, o.orderNumber), 1042) + 1;
    const nowIso = new Date().toISOString();
    const orderId = `ord-${nextNumber}`;
    const incoming: AdminOrder = {
      id: orderId,
      orderNumber: nextNumber,
      idempotencyKey: `sim-${Date.now()}`,
      customerName: 'Gabriel Martins',
      customerPhone: '5534998449012',
      deliveryType: 'delivery',
      deliveryAddress: 'Rua Paraná, 310',
      addressComplement: null,
      neighborhood: 'Centro',
      referencePoint: 'Perto da farmácia',
      paymentMethod: 'pix',
      paymentStatus: 'pending',
      changeFor: null,
      customerNotes: 'Sem tomate no lanche',
      subtotal: 53,
      deliveryFee: 4,
      discount: 0,
      total: 57,
      status: 'pending_confirmation',
      channel: 'catalog',
      kitchenNotificationStatus: null,
      items: [
        {
          id: `oi-${nextNumber}-1`,
          productId: 'prod-bacon-supreme',
          variantId: null,
          productName: 'Bacon Supreme',
          variantName: null,
          quantity: 1,
          unitPrice: 28,
          lineTotal: 28,
          itemNotes: 'Sem tomate',
          addons: [],
        },
        {
          id: `oi-${nextNumber}-2`,
          productId: 'prod-martins-classico',
          variantId: null,
          productName: 'Martins Clássico',
          variantName: null,
          quantity: 1,
          unitPrice: 25,
          lineTotal: 25,
          itemNotes: null,
          addons: [],
        },
      ],
      history: [
        {
          id: `h-${nextNumber}-1`,
          orderId,
          oldStatus: null,
          newStatus: 'pending_confirmation',
          note: 'Novo pedido recebido pelo Cardápio Online',
          changedBy: 'Cardápio Online',
          createdAt: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setDemoOrders((prev) => [incoming, ...prev]);
    setRealtimeNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title: `Novo Pedido #${nextNumber}`,
        description: `Gabriel Martins — R$ 57,00 (Pix • Entrega)`,
        severity: 'info',
        module: 'orders',
        read: false,
        createdAt: nowIso,
      },
      ...prev,
    ]);
    if (soundAlertsEnabled) playSoftOrderBeep();
  }, [mode, demoOrders, soundAlertsEnabled]);

  // ---------------- WhatsApp ----------------
  const setConversationStatus = useCallback(
    (conversationId: string, status: ConversationStatus) => {
      const friendlyStatus =
        status === 'human_active'
          ? 'Atendimento humano'
          : status === 'bot_active'
            ? 'Atendimento automático'
            : 'Encerrada';

      if (mode === 'live') {
        return runLiveBackend(`Alterar conversa para ${friendlyStatus}`, () =>
          adminBackendClient.controlWhatsApp(conversationId, status)
        );
      }

      const conv = demoConversations.find((c) => c.id === conversationId);
      if (!conv) return { ok: false, message: 'Conversa não encontrada.' };
      const nowIso = new Date().toISOString();
      const actor = user?.name ?? 'Atendente';
      const systemText =
        status === 'human_active'
          ? `Conversa assumida por ${actor}. Assistente automático pausado.`
          : status === 'bot_active'
            ? `Atendimento automático reativado por ${actor}.`
            : `Conversa encerrada por ${actor}.`;

      setDemoConversations((prev) =>
        prev.map((c) => {
          if (c.id !== conversationId) return c;
          return {
            ...c,
            status,
            humanTakenAt: status === 'human_active' ? nowIso : c.humanTakenAt,
            humanTakenBy: status === 'human_active' ? actor : c.humanTakenBy,
            botResumedAt: status === 'bot_active' ? nowIso : c.botResumedAt,
            unreadCount: 0,
            messages: [
              ...c.messages,
              {
                id: `sys-${Date.now()}`,
                conversationId: c.id,
                orderId: null,
                direction: 'outbound',
                actor: 'system',
                messageType: 'system_event',
                body: systemText,
                providerMessageId: null,
                deliveryStatus: 'sent',
                createdAt: nowIso,
              },
            ],
          };
        })
      );

      appendAuditLog({
        category: 'assistant',
        action: `Conversa alterada para ${friendlyStatus}`,
        targetEntity: 'WhatsApp',
        targetId: conv.customerPhone,
        beforeValue: conv.status === 'bot_active' ? 'Automático' : conv.status === 'human_active' ? 'Atendente' : 'Encerrada',
        afterValue: friendlyStatus,
      });

      return { ok: true, message: systemText };
    },
    [mode, runLiveBackend, demoConversations, user, appendAuditLog]
  );

  const sendWhatsAppReply = useCallback(
    (conversationId: string, body: string) => {
      const trimmed = body.trim();
      if (!trimmed) return { ok: false, message: 'Digite uma mensagem antes de enviar.' };

      if (mode === 'live') {
        return runLiveBackend('Enviar mensagem no WhatsApp', () =>
          adminBackendClient.sendWhatsAppMessage(conversationId, trimmed)
        );
      }

      const nowIso = new Date().toISOString();
      const actor = user?.name ?? 'Atendente';
      setDemoConversations((prev) =>
        prev.map((c) => {
          if (c.id !== conversationId) return c;
          const autoPaused = c.status === 'bot_active';
          const newMessages = [
            ...c.messages,
            {
              id: `hum-${Date.now()}`,
              conversationId: c.id,
              orderId: c.activeOrderId,
              direction: 'outbound' as const,
              actor: 'human' as const,
              messageType: 'text',
              body: trimmed,
              providerMessageId: `3EB0SENT${Date.now().toString().slice(-6)}`,
              deliveryStatus: 'sent' as const,
              createdAt: nowIso,
            },
          ];
          if (autoPaused) {
            newMessages.push({
              id: `sys-pause-${Date.now()}`,
              conversationId: c.id,
              orderId: null,
              direction: 'outbound',
              actor: 'system',
              messageType: 'system_event',
              body: `Assistente automático pausado porque ${actor} respondeu diretamente.`,
              providerMessageId: null,
              deliveryStatus: 'sent',
              createdAt: nowIso,
            });
          }
          return {
            ...c,
            status: autoPaused ? 'human_active' : c.status,
            humanTakenAt: autoPaused ? nowIso : c.humanTakenAt,
            humanTakenBy: autoPaused ? actor : c.humanTakenBy,
            lastMessagePreview: trimmed,
            lastMessageAt: nowIso,
            unreadCount: 0,
            messages: newMessages,
          };
        })
      );
      return { ok: true, message: 'Mensagem enviada!' };
    },
    [mode, runLiveBackend, user]
  );

  const markConversationRead = useCallback((conversationId: string) => {
    setDemoConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c))
    );
    setLiveConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c))
    );
  }, []);

  // ---------------- Cardápio ----------------
  const saveCategory = useCallback(
    (cat: Omit<AdminCategory, 'id'> & { id?: string }) => {
      if (!cat.name.trim()) return { ok: false, message: 'Nome da categoria é obrigatório.' };
      if (mode === 'live') {
        return runLiveBackend(`Salvar categoria "${cat.name}"`, () =>
          adminBackendClient.saveCategory(cat)
        );
      }
      if (cat.id) {
        setDemoCategories((prev) =>
          prev.map((c) => (c.id === cat.id ? { ...c, ...cat, id: cat.id } : c))
        );
        return { ok: true, message: `Categoria "${cat.name}" atualizada.` };
      }
      setDemoCategories((prev) => [...prev, { ...cat, id: `cat-${Date.now()}` }]);
      return { ok: true, message: `Categoria "${cat.name}" criada.` };
    },
    [mode, runLiveBackend]
  );

  const deleteCategory = useCallback(
    (categoryId: string) => {
      const prods = mode === 'live' ? liveProducts : demoProducts;
      if (prods.some((p) => p.categoryId === categoryId)) {
        return {
          ok: false,
          message: 'Não é possível excluir uma categoria que ainda possui produtos vinculados.',
        };
      }
      if (mode === 'live') {
        return runLiveBackend('Excluir categoria', () => adminBackendClient.deleteCategory(categoryId));
      }
      setDemoCategories((prev) => prev.filter((c) => c.id !== categoryId));
      return { ok: true, message: 'Categoria excluída.' };
    },
    [mode, liveProducts, demoProducts, runLiveBackend]
  );

  const reorderCategory = useCallback(
    (categoryId: string, direction: 'up' | 'down') => {
      if (mode !== 'demo') return;
      setDemoCategories((prev) => {
        const sorted = [...prev].sort((a, b) => a.displayOrder - b.displayOrder);
        const idx = sorted.findIndex((c) => c.id === categoryId);
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (idx < 0 || targetIdx < 0 || targetIdx >= sorted.length) return prev;
        const copy = [...sorted];
        const tmp = copy[idx];
        copy[idx] = copy[targetIdx];
        copy[targetIdx] = tmp;
        return copy.map((item, i) => ({ ...item, displayOrder: i + 1 }));
      });
    },
    [mode]
  );

  const saveProduct = useCallback(
    (prod: Omit<AdminProduct, 'id'> & { id?: string }) => {
      if (!prod.name.trim()) return { ok: false, message: 'Nome do produto é obrigatório.' };
      if (mode === 'live') {
        return runLiveBackend(`Salvar produto "${prod.name}"`, () =>
          adminBackendClient.saveProduct(prod)
        );
      }

      if (prod.id) {
        const existing = demoProducts.find((p) => p.id === prod.id);
        setDemoProducts((prev) =>
          prev.map((p) => (p.id === prod.id ? { ...p, ...prod, id: prod.id } : p))
        );
        if (existing && existing.basePrice !== prod.basePrice) {
          appendAuditLog({
            category: 'price',
            action: `Alteração de preço — ${prod.name}`,
            targetEntity: 'products',
            targetId: prod.slug,
            beforeValue: existing.basePrice !== null ? `R$ ${existing.basePrice.toFixed(2)}` : 'Variações',
            afterValue: prod.basePrice !== null ? `R$ ${prod.basePrice.toFixed(2)}` : 'Variações',
          });
        }
        return { ok: true, message: `Produto "${prod.name}" atualizado.` };
      }

      setDemoProducts((prev) => [...prev, { ...prod, id: `prod-${Date.now()}` }]);
      return { ok: true, message: `Produto "${prod.name}" adicionado ao cardápio.` };
    },
    [mode, runLiveBackend, demoProducts, appendAuditLog]
  );

  const toggleProductAvailability = useCallback(
    (productId: string) => {
      if (mode === 'live') {
        return runLiveBackend('Alternar disponibilidade do produto', () =>
          adminBackendClient.toggleProductAvailability(productId)
        );
      }
      const prod = demoProducts.find((p) => p.id === productId);
      if (!prod) return { ok: false, message: 'Produto não encontrado.' };
      const nextAvail = !prod.isAvailable;
      setDemoProducts((prev) =>
        prev.map((p) => (p.id === productId ? { ...p, isAvailable: nextAvail } : p))
      );
      return {
        ok: true,
        message: `${prod.name} marcado como ${nextAvail ? 'disponível' : 'indisponível'}.`,
      };
    },
    [mode, runLiveBackend, demoProducts]
  );

  const deleteProduct = useCallback(
    (productId: string) => {
      if (mode === 'live') {
        return runLiveBackend('Desativar produto', () => adminBackendClient.deleteProduct(productId));
      }
      setDemoProducts((prev) => prev.filter((p) => p.id !== productId));
      return { ok: true, message: 'Produto removido do cardápio.' };
    },
    [mode, runLiveBackend]
  );

  // ---------------- Estoque ----------------
  const saveInventoryItem = useCallback(
    async (
      item: Omit<InventoryItem, 'id' | 'updatedAt'> & { id?: string }
    ): Promise<{ ok: boolean; message: string }> => {
      const cleanName = item.name.trim();
      if (!cleanName) return { ok: false, message: 'Nome do insumo é obrigatório.' };
      if (
        !Number.isFinite(item.currentQuantity) ||
        item.currentQuantity < 0 ||
        !Number.isFinite(item.minimumQuantity) ||
        item.minimumQuantity < 0 ||
        !Number.isFinite(item.unitCost) ||
        item.unitCost < 0
      ) {
        return {
          ok: false,
          message: 'Quantidades e custo unitário devem ser valores numéricos maiores ou iguais a zero.',
        };
      }

      const payload: Omit<InventoryItem, 'id' | 'updatedAt'> & { id?: string } = {
        ...item,
        name: cleanName,
        description: item.description.trim(),
        supplier: item.supplier.trim(),
        currentQuantity: roundMoney(item.currentQuantity),
        minimumQuantity: roundMoney(item.minimumQuantity),
        unitCost: roundMoney(item.unitCost),
      };

      if (mode === 'live') {
        if (!isLiveAuthenticated) {
          return {
            ok: false,
            message: 'Entre com sua conta da lanchonete para cadastrar ou editar insumos.',
          };
        }
        try {
          await adminBackendClient.saveInventoryItem(payload);
          await refreshAll();
          return {
            ok: true,
            message: payload.id
              ? `Insumo "${cleanName}" atualizado com sucesso!`
              : `Insumo "${cleanName}" cadastrado com sucesso!`,
          };
        } catch (err) {
          return {
            ok: false,
            message:
              err instanceof Error
                ? err.message
                : payload.id
                  ? 'Não foi possível atualizar o insumo agora.'
                  : 'Não foi possível cadastrar o insumo agora.',
          };
        }
      }

      const nowIso = new Date().toISOString();
      if (payload.id) {
        const existing = demoInvItems.find((i) => i.id === payload.id);
        setDemoInvItems((prev) =>
          prev.map((i) => (i.id === payload.id ? { ...payload, id: payload.id, updatedAt: nowIso } : i))
        );
        setDemoRecipes((prev) =>
          prev.map((rec) => ({
            ...rec,
            ingredients: rec.ingredients.map((ing) =>
              ing.itemId === payload.id
                ? { ...ing, itemName: cleanName, unit: payload.unit }
                : ing
            ),
          }))
        );
        appendAuditLog({
          category: 'inventory',
          action: `Insumo editado — ${cleanName}`,
          targetEntity: 'Estoque',
          targetId: cleanName,
          beforeValue: existing
            ? `${existing.name} • ${existing.currentQuantity} ${existing.unit}`
            : null,
          afterValue: `${cleanName} • ${payload.currentQuantity} ${payload.unit}`,
        });
        return { ok: true, message: `Insumo "${cleanName}" atualizado.` };
      }

      setDemoInvItems((prev) => [{ ...payload, id: `inv-${Date.now()}`, updatedAt: nowIso }, ...prev]);
      appendAuditLog({
        category: 'inventory',
        action: `Insumo cadastrado — ${cleanName}`,
        targetEntity: 'Estoque',
        targetId: cleanName,
        afterValue: `${payload.currentQuantity} ${payload.unit}`,
      });
      return { ok: true, message: `Insumo "${cleanName}" cadastrado.` };
    },
    [mode, isLiveAuthenticated, refreshAll, demoInvItems, appendAuditLog]
  );

  const deleteInventoryItem = useCallback(
    async (itemId: string): Promise<{ ok: boolean; message: string }> => {
      if (mode === 'live') {
        if (!isLiveAuthenticated) {
          return {
            ok: false,
            message: 'Entre com sua conta de Proprietário para excluir insumos.',
          };
        }
        try {
          const target = liveInvItems.find((i) => i.id === itemId);
          await adminBackendClient.deleteInventoryItem(itemId);
          await refreshAll();
          const label = target?.name ? `"${target.name}"` : 'Insumo';
          return { ok: true, message: `Insumo ${label} excluído do estoque.` };
        } catch (err) {
          return {
            ok: false,
            message:
              err instanceof Error ? err.message : 'Não foi possível excluir o insumo agora.',
          };
        }
      }

      const target = demoInvItems.find((i) => i.id === itemId);
      if (!target) return { ok: false, message: 'Insumo não encontrado.' };

      setDemoInvItems((prev) => prev.filter((i) => i.id !== itemId));
      setDemoInvMovements((prev) => prev.filter((m) => m.itemId !== itemId));
      setDemoRecipes((prev) =>
        prev.map((rec) => ({
          ...rec,
          ingredients: rec.ingredients.filter((ing) => ing.itemId !== itemId),
        }))
      );
      appendAuditLog({
        category: 'inventory',
        action: `Insumo excluído — ${target.name}`,
        targetEntity: 'Estoque',
        targetId: target.name,
        beforeValue: `${target.currentQuantity} ${target.unit}`,
        afterValue: 'Excluído',
      });
      return { ok: true, message: `Insumo "${target.name}" excluído do estoque.` };
    },
    [mode, isLiveAuthenticated, liveInvItems, demoInvItems, refreshAll, appendAuditLog]
  );

  const recordStockMovement = useCallback(
    (itemId: string, type: StockMovementType, quantity: number, reason: string) => {
      if (!Number.isFinite(quantity) || quantity <= 0) {
        return { ok: false, message: 'Informe uma quantidade válida maior que zero.' };
      }
      if (mode === 'live') {
        return runLiveBackend('Movimentar estoque', () =>
          adminBackendClient.recordStockMovement(itemId, type, quantity, reason)
        );
      }
      const item = demoInvItems.find((i) => i.id === itemId);
      if (!item) return { ok: false, message: 'Insumo não encontrado.' };
      const delta =
        type === 'entry'
          ? quantity
          : type === 'exit' || type === 'loss' || type === 'waste'
            ? -quantity
            : quantity - item.currentQuantity;
      const nextQty = Math.max(0, roundMoney(item.currentQuantity + delta));
      const nowIso = new Date().toISOString();

      setDemoInvItems((prev) =>
        prev.map((i) => (i.id === itemId ? { ...i, currentQuantity: nextQty, updatedAt: nowIso } : i))
      );
      setDemoInvMovements((prev) => [
        {
          id: `mov-${Date.now()}`,
          itemId,
          itemName: item.name,
          type,
          quantityDelta: roundMoney(delta),
          unit: item.unit,
          reason: reason.trim() || `Movimentação (${type})`,
          performedBy: user?.name ?? 'Operador',
          createdAt: nowIso,
        },
        ...prev,
      ]);
      return { ok: true, message: `Estoque de "${item.name}" atualizado para ${nextQty} ${item.unit}.` };
    },
    [mode, runLiveBackend, demoInvItems, user]
  );

  const saveProductRecipe = useCallback(
    (recipe: ProductRecipe) => {
      if (mode === 'live') {
        return {
          ok: false,
          message: 'Edição de ficha técnica em produção disponível após validar política de baixa.',
        };
      }
      setDemoRecipes((prev) => {
        const exists = prev.some((r) => r.productId === recipe.productId);
        return exists ? prev.map((r) => (r.productId === recipe.productId ? recipe : r)) : [...prev, recipe];
      });
      return { ok: true, message: `Ficha técnica de "${recipe.productName}" salva.` };
    },
    [mode]
  );

  // ---------------- Financeiro ----------------
  const addFinancialTransaction = useCallback(
    (entry: Omit<FinancialTransaction, 'id' | 'createdBy'>) => {
      if (!entry.description.trim() || entry.amount <= 0) {
        return { ok: false, message: 'Informe descrição e valor maior que zero.' };
      }
      if (mode === 'live') {
        return runLiveBackend('Registrar lançamento financeiro', () =>
          adminBackendClient.addFinancialTransaction(entry)
        );
      }
      const created: FinancialTransaction = {
        ...entry,
        id: `fin-${Date.now()}`,
        amount: roundMoney(entry.amount),
        createdBy: user?.name ?? 'Administrador',
      };
      setDemoFinTx((prev) => [created, ...prev]);
      return { ok: true, message: 'Lançamento financeiro registrado.' };
    },
    [mode, runLiveBackend, user]
  );

  const recordDailyClosing = useCallback(
    (closing: Omit<DailyClosing, 'id' | 'closedBy' | 'closedAt'>) => {
      if (mode === 'live') {
        return runLiveBackend(`Fechamento diário (${closing.date})`, () =>
          adminBackendClient.recordDailyClosing(closing)
        );
      }
      setDemoClosings((prev) => [
        {
          ...closing,
          id: `close-${Date.now()}`,
          closedBy: user?.name ?? 'Administrador',
          closedAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      return { ok: true, message: `Fechamento de ${closing.date} salvo com sucesso.` };
    },
    [mode, runLiveBackend, user]
  );

  // ---------------- Equipe / Loja / IA ----------------
  const saveTeamMember = useCallback(
    async (
      member: Omit<
        AdminUser,
        'id' | 'avatarInitials' | 'authMode' | 'lastLoginAt' | 'createdAt'
      > & { id?: string; password?: string }
    ): Promise<{ ok: boolean; message: string }> => {
      if (!member.name.trim() || !member.email.trim()) {
        return { ok: false, message: 'Informe o nome e o e-mail do funcionário.' };
      }
      if (!member.password || member.password.length < 8) {
        return { ok: false, message: 'A senha inicial precisa ter pelo menos 8 caracteres.' };
      }

      if (!isLiveAuthenticated) {
        return {
          ok: false,
          message: 'Entre com sua conta de Proprietário para cadastrar novos funcionários.',
        };
      }

      try {
        await adminBackendClient.saveTeamMember(member);
        await refreshAll();
        return {
          ok: true,
          message: `Acesso de "${member.name.trim()}" criado! O funcionário já pode entrar com o e-mail e a senha cadastrados.`,
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Não foi possível criar o acesso deste funcionário.',
        };
      }
    },
    [isLiveAuthenticated, refreshAll]
  );

  const updateTeamMember = useCallback(
    async (
      memberId: string,
      member: {
        name: string;
        email: string;
        phone: string;
        role: AdminRole;
        active: boolean;
      }
    ): Promise<{ ok: boolean; message: string }> => {
      const cleanName = member.name.trim();
      const cleanEmail = member.email.trim().toLowerCase();
      const cleanPhone = member.phone.trim();

      if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
        return { ok: false, message: 'Informe um nome e um e-mail válidos.' };
      }

      if (mode === 'demo') {
        const target = demoTeam.find((m) => m.id === memberId);
        if (!target) return { ok: false, message: 'Funcionário não encontrado.' };
        const otherActiveOwners = demoTeam.filter(
          (m) => m.id !== memberId && m.role === 'owner' && m.active
        ).length;
        if (target.role === 'owner' && (member.role !== 'owner' || !member.active) && otherActiveOwners < 1) {
          return { ok: false, message: 'Mantenha pelo menos um Proprietário ativo no painel.' };
        }
        const parts = cleanName.split(/\s+/).filter(Boolean);
        const initials =
          parts.length === 1
            ? parts[0].slice(0, 2).toUpperCase()
            : `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
        setDemoTeam((prev) =>
          prev.map((m) =>
            m.id === memberId
              ? {
                  ...m,
                  name: cleanName,
                  email: cleanEmail,
                  phone: cleanPhone,
                  role: member.role,
                  active: member.active,
                  avatarInitials: initials,
                }
              : m
          )
        );
        appendAuditLog({
          category: 'permissions',
          action: `Funcionário atualizado — ${cleanName}`,
          targetEntity: 'Equipe',
          targetId: cleanName,
          beforeValue: `${target.name} (${target.role})`,
          afterValue: `${cleanName} (${member.role})`,
        });
        return { ok: true, message: `Dados de "${cleanName}" atualizados com sucesso!` };
      }

      if (!isLiveAuthenticated) {
        return {
          ok: false,
          message: 'Entre com sua conta de Proprietário para editar funcionários.',
        };
      }

      try {
        const target = liveTeam.find((m) => m.id === memberId);
        const isEditingSelf = Boolean(
          user &&
            target &&
            ((target.authUserId && target.authUserId === user.id) ||
              target.email.toLowerCase() === user.email.toLowerCase())
        );

        await adminBackendClient.updateTeamMember(memberId, {
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          role: member.role,
          active: member.active,
        });

        if (isEditingSelf) {
          const client = getSupabaseClient();
          if (client) {
            await client.auth.refreshSession().catch(() => {});
          }
        }

        await refreshAll();
        return { ok: true, message: `Dados de "${cleanName}" atualizados com sucesso!` };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Não foi possível atualizar os dados deste funcionário.',
        };
      }
    },
    [mode, demoTeam, liveTeam, user, isLiveAuthenticated, refreshAll, appendAuditLog]
  );

  const deleteTeamMember = useCallback(
    async (memberId: string): Promise<{ ok: boolean; message: string }> => {
      if (mode === 'demo') {
        const target = demoTeam.find((m) => m.id === memberId);
        if (!target) return { ok: false, message: 'Funcionário não encontrado.' };
        const isSelf = Boolean(
          user &&
            ((target.authUserId && target.authUserId === user.id) ||
              target.email.toLowerCase() === user.email.toLowerCase())
        );
        if (isSelf) {
          return { ok: false, message: 'Você não pode excluir sua própria conta enquanto está conectado.' };
        }
        const otherActiveOwners = demoTeam.filter(
          (m) => m.id !== memberId && m.role === 'owner' && m.active
        ).length;
        if (target.role === 'owner' && otherActiveOwners < 1) {
          return { ok: false, message: 'Não é possível excluir o único Proprietário ativo do painel.' };
        }
        setDemoTeam((prev) => prev.filter((m) => m.id !== memberId));
        appendAuditLog({
          category: 'permissions',
          action: `Funcionário excluído — ${target.name}`,
          targetEntity: 'Equipe',
          targetId: target.name,
          beforeValue: `${target.email} (${target.role})`,
          afterValue: 'Excluído',
        });
        return { ok: true, message: `Funcionário "${target.name}" excluído com sucesso.` };
      }

      if (!isLiveAuthenticated) {
        return {
          ok: false,
          message: 'Entre com sua conta de Proprietário para excluir funcionários.',
        };
      }

      try {
        const target = liveTeam.find((m) => m.id === memberId);
        await adminBackendClient.deleteTeamMember(memberId);
        const label = target?.name ? `"${target.name}"` : 'Funcionário';
        await refreshAll();
        return { ok: true, message: `Acesso de ${label} removido permanentemente.` };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Não foi possível excluir este funcionário agora.',
        };
      }
    },
    [mode, demoTeam, liveTeam, user, isLiveAuthenticated, refreshAll, appendAuditLog]
  );

  const toggleTeamMemberActive = useCallback(
    (memberId: string) => {
      if (mode === 'live') {
        return runLiveBackend('Situação do membro', () =>
          adminBackendClient.toggleTeamMemberActive(memberId)
        );
      }
      const target = demoTeam.find((m) => m.id === memberId);
      if (!target) return { ok: false, message: 'Membro não encontrado.' };
      const otherActiveOwners = demoTeam.filter(
        (m) => m.id !== memberId && m.role === 'owner' && m.active
      ).length;
      if (target.role === 'owner' && target.active && otherActiveOwners < 1) {
        return { ok: false, message: 'Não é possível desativar o único Proprietário ativo.' };
      }
      setDemoTeam((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, active: !m.active } : m))
      );
      return { ok: true, message: `Status de ${target.name} atualizado.` };
    },
    [mode, runLiveBackend, demoTeam]
  );

  const resetTeamMemberPassword = useCallback(
    async (memberId: string, newPassword: string): Promise<{ ok: boolean; message: string }> => {
      if (newPassword.length < 8) {
        return { ok: false, message: 'A nova senha precisa ter pelo menos 8 caracteres.' };
      }
      if (!isLiveAuthenticated) {
        return { ok: false, message: 'Entre com sua conta de Proprietário para alterar senhas.' };
      }
      try {
        await adminBackendClient.resetTeamMemberPassword(memberId, newPassword);
        return { ok: true, message: 'Nova senha salva com sucesso!' };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error ? err.message : 'Não foi possível atualizar a senha agora.',
        };
      }
    },
    [isLiveAuthenticated]
  );

  const updateStoreSettings = useCallback(
    (patch: Partial<AdminStoreSettings>) => {
      if (mode === 'live') {
        return runLiveBackend('Configurações da loja', () =>
          adminBackendClient.updateStoreSettings(patch)
        );
      }
      setDemoStore((prev) => ({ ...prev, ...patch }));
      return { ok: true, message: 'Configurações da loja salvas com sucesso!' };
    },
    [mode, runLiveBackend]
  );

  const updateCatalogPhone = useCallback(
    async (rawPhone: string): Promise<{ ok: boolean; message: string }> => {
      const digits = rawPhone.replace(/\D/g, '');
      const local =
        digits.startsWith('55') && (digits.length === 12 || digits.length === 13)
          ? digits.slice(2)
          : digits;
      if (local.length !== 10 && local.length !== 11) {
        return {
          ok: false,
          message: 'Informe um número de WhatsApp válido com DDD (10 ou 11 dígitos).',
        };
      }
      const normalized = `55${local}`;
      if (!isLiveAuthenticated) {
        return {
          ok: false,
          message: 'Entre com sua conta da lanchonete para alterar o número do catálogo.',
        };
      }
      try {
        await adminBackendClient.updateStoreSettings({
          whatsappPhone: normalized,
          phone: normalized,
        });
        setLiveStoreSettings((prev) => ({
          ...prev,
          phone: normalized,
          whatsappPhone: normalized,
        }));
        await refreshAll();
        return {
          ok: true,
          message:
            'Número salvo! Todos os links do WhatsApp no cardápio (suporte, checkout e rodapé) já estão atualizados.',
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Não foi possível salvar o número agora. Tente novamente.',
        };
      }
    },
    [isLiveAuthenticated, refreshAll]
  );

  const updateStorePix = useCallback(
    async (pixKeyType: string, pixKey: string): Promise<{ ok: boolean; message: string }> => {
      if (!pixKey.trim()) {
        return { ok: false, message: 'Informe a chave Pix do estabelecimento.' };
      }
      if (!isLiveAuthenticated) {
        return { ok: false, message: 'Entre com sua conta da lanchonete para salvar a chave Pix.' };
      }
      try {
        const res = await adminBackendClient.updateStorePix({ pixKeyType, pixKey: pixKey.trim() });
        setLiveStoreSettings((prev) => ({
          ...prev,
          pixKeyConfigured: res.pixKeyConfigured,
          pixKeyType: res.pixKeyType,
          pixKeyMasked: res.pixKeyMasked,
        }));
        await refreshAll();
        return {
          ok: true,
          message:
            'Chave Pix salva com sucesso! Ela já será enviada automaticamente aos clientes quando confirmarem pedidos via Pix no WhatsApp.',
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Não foi possível salvar a chave Pix agora. Tente novamente.',
        };
      }
    },
    [isLiveAuthenticated, refreshAll]
  );

  const updateAssistantSettings = useCallback(
    async (patch: Partial<AssistantSettings>): Promise<{ ok: boolean; message: string }> => {
      if (mode === 'live') {
        if (!isLiveAuthenticated) {
          return {
            ok: false,
            message: 'Entre com sua conta da lanchonete para salvar as configurações do assistente.',
          };
        }
        try {
          await adminBackendClient.updateAssistantSettings(patch);
          await refreshAll();
          return { ok: true, message: 'Configurações do assistente salvas com sucesso!' };
        } catch (err) {
          return {
            ok: false,
            message:
              err instanceof Error
                ? err.message
                : 'Não foi possível salvar as configurações do assistente.',
          };
        }
      }
      setDemoAssistant((prev) => ({ ...prev, ...patch }));
      return { ok: true, message: 'Configurações do assistente salvas com sucesso!' };
    },
    [mode, isLiveAuthenticated, refreshAll]
  );

  const updateOrderNotificationSettings = useCallback(
    async (settings: OrderNotificationSettings): Promise<{ ok: boolean; message: string }> => {
      const check = validateOrderNotificationSettings(settings);
      if (!check.valid) {
        const firstErr = Object.values(check.errors)[0] || 'Verifique os textos das notificações.';
        return { ok: false, message: firstErr };
      }

      if (mode === 'live') {
        if (!isLiveAuthenticated) {
          return {
            ok: false,
            message: 'Entre com sua conta da lanchonete para salvar as notificações automáticas.',
          };
        }
        try {
          const res = await adminBackendClient.updateOrderNotificationSettings(settings);
          setLiveAssistantSettings((prev) => ({
            ...prev,
            orderStatusNotifications: mergeOrderNotificationSettings(res.settings),
          }));
          await refreshAll();
          return {
            ok: true,
            message: 'Configurações de notificações automáticas salvas no Supabase!',
          };
        } catch (err) {
          return {
            ok: false,
            message:
              err instanceof Error
                ? err.message
                : 'Não foi possível salvar as configurações de notificações.',
          };
        }
      }

      setDemoAssistant((prev) => ({
        ...prev,
        orderStatusNotifications: mergeOrderNotificationSettings(settings),
      }));
      appendAuditLog({
        category: 'assistant',
        action: 'Configurações de notificações automáticas atualizadas',
        targetEntity: 'Notificações WhatsApp',
        targetId: 'Lanchonete Martins',
        beforeValue: null,
        afterValue: settings.enabled ? 'Ativadas' : 'Desativadas',
      });
      return { ok: true, message: 'Configurações de notificações automáticas salvas com sucesso!' };
    },
    [mode, isLiveAuthenticated, refreshAll, appendAuditLog]
  );

  // Separação estrita por modo (ZERO mistura entre real e demo!)
  const orders = mode === 'demo' ? demoOrders : liveOrders;
  const salesSeries90d = mode === 'demo' ? demoSales90d : liveSales90d;
  const categories = mode === 'demo' ? demoCategories : liveCategories;
  const products = mode === 'demo' ? demoProducts : liveProducts;
  const conversations = mode === 'demo' ? demoConversations : liveConversations;
  const inventoryItems = mode === 'demo' ? demoInvItems : liveInvItems;
  const inventoryMovements = mode === 'demo' ? demoInvMovements : liveInvMovements;
  const productRecipes = mode === 'demo' ? demoRecipes : liveRecipes;
  const financialTransactions = mode === 'demo' ? demoFinTx : liveFinTx;
  const dailyClosings = mode === 'demo' ? demoClosings : liveClosings;
  const teamMembers = mode === 'demo' ? demoTeam : liveTeam.length > 0 ? liveTeam : user ? [user] : [];
  const storeSettings = mode === 'demo' ? demoStore : liveStoreSettings;
  const assistantSettings = mode === 'demo' ? demoAssistant : liveAssistantSettings;
  const auditLogs = mode === 'demo' ? demoAuditLogs : liveAuditLogs;

  const notifications = useMemo<AdminNotification[]>(() => {
    const derived: AdminNotification[] = [];

    // 1. Pedidos reais aguardando confirmação
    for (const order of orders) {
      if (order.status === 'pending_confirmation') {
        derived.push({
          id: `live-order-${order.id}`,
          title: `Pedido #${order.orderNumber} aguardando confirmação`,
          description: `${order.customerName} — Total R$ ${order.total.toFixed(2).replace('.', ',')}`,
          severity: 'info',
          module: 'orders',
          read: false,
          createdAt: order.createdAt,
        });
      }
    }

    // 2. Conversas no WhatsApp que estão em atendimento humano
    for (const conv of conversations) {
      if (conv.status === 'human_active') {
        derived.push({
          id: `live-wa-${conv.id}`,
          title: 'Atendimento humano no WhatsApp',
          description: `${conv.customerName || conv.customerPhone} está aguardando resposta humana.`,
          severity: 'warning',
          module: 'whatsapp',
          read: false,
          createdAt: conv.lastMessageAt,
        });
      }
    }

    // 3. Itens reais de estoque zerado ou abaixo do mínimo
    for (const item of inventoryItems) {
      if (item.active && item.currentQuantity <= item.minimumQuantity) {
        const isZero = item.currentQuantity <= 0;
        derived.push({
          id: `live-inv-${item.id}`,
          title: isZero ? `Estoque zerado: ${item.name}` : `Estoque baixo: ${item.name}`,
          description: `Atual: ${item.currentQuantity} ${item.unit} (mínimo: ${item.minimumQuantity} ${item.unit}).`,
          severity: isZero ? 'error' : 'warning',
          module: 'inventory',
          read: false,
          createdAt: item.updatedAt,
        });
      }
    }

    const combined = [...realtimeNotifications, ...derived];
    const seen = new Set<string>();
    return combined
      .filter((n) => {
        if (dismissedNotificationIds.has(n.id) || seen.has(n.id)) return false;
        seen.add(n.id);
        return true;
      })
      .map((n) => ({
        ...n,
        read: n.read || readNotificationIds.has(n.id),
      }))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 20);
  }, [orders, conversations, inventoryItems, realtimeNotifications, readNotificationIds, dismissedNotificationIds]);

  const markAllNotificationsRead = useCallback(() => {
    setReadNotificationIds((prev) => {
      const next = new Set(prev);
      for (const n of notifications) next.add(n.id);
      return next;
    });
    setRealtimeNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, [notifications]);

  const dismissNotification = useCallback((id: string) => {
    setDismissedNotificationIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    setRealtimeNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const customers = useMemo(() => deriveCustomersFromOrders(orders), [orders]);
  const pendingOrdersCount = useMemo(
    () => orders.filter((o) => ['pending_confirmation', 'confirmed', 'preparing'].includes(o.status)).length,
    [orders]
  );
  const unreadWhatsAppCount = useMemo(
    () => conversations.reduce((acc, c) => acc + c.unreadCount, 0),
    [conversations]
  );
  const lowStockCount = useMemo(
    () => inventoryItems.filter((i) => i.active && i.currentQuantity <= i.minimumQuantity).length,
    [inventoryItems]
  );
  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const value = useMemo<AdminStoreContextValue>(
    () => ({
      mode,
      setMode,
      isLiveAuthenticated,
      isLoadingData,
      loadError,
      floatingToasts,
      showFloatingToast,
      dismissFloatingToast,
      lastSyncedAt,
      connection,
      assistantHealth,
      soundAlertsEnabled,
      setSoundAlertsEnabled,
      refreshAll,
      orders,
      salesSeries90d,
      categories,
      products,
      conversations,
      inventoryItems,
      inventoryMovements,
      productRecipes,
      financialTransactions,
      dailyClosings,
      customers,
      teamMembers,
      storeSettings,
      assistantSettings,
      auditLogs,
      notifications: mode === 'demo' || isLiveAuthenticated ? notifications : [],
      pendingOrdersCount,
      unreadWhatsAppCount,
      lowStockCount,
      unreadNotificationsCount: mode === 'demo' || isLiveAuthenticated ? unreadNotificationsCount : 0,
      toggleStoreOpen,
      updateOrderStatus,
      resendOrderNotification,
      createManualOrder,
      simulateIncomingOrder,
      setConversationStatus,
      sendWhatsAppReply,
      markConversationRead,
      saveCategory,
      deleteCategory,
      reorderCategory,
      saveProduct,
      toggleProductAvailability,
      deleteProduct,
      saveInventoryItem,
      deleteInventoryItem,
      recordStockMovement,
      saveProductRecipe,
      addFinancialTransaction,
      recordDailyClosing,
      saveTeamMember,
      updateTeamMember,
      deleteTeamMember,
      toggleTeamMemberActive,
      resetTeamMemberPassword,
      updateStoreSettings,
      updateCatalogPhone,
      updateStorePix,
      updateAssistantSettings,
      updateOrderNotificationSettings,
      markAllNotificationsRead,
      dismissNotification,
      appendAuditLog,
    }),
    [
      mode,
      setMode,
      isLiveAuthenticated,
      isLoadingData,
      loadError,
      floatingToasts,
      showFloatingToast,
      dismissFloatingToast,
      lastSyncedAt,
      connection,
      assistantHealth,
      soundAlertsEnabled,
      refreshAll,
      orders,
      salesSeries90d,
      categories,
      products,
      conversations,
      inventoryItems,
      inventoryMovements,
      productRecipes,
      financialTransactions,
      dailyClosings,
      customers,
      teamMembers,
      storeSettings,
      assistantSettings,
      auditLogs,
      notifications,
      pendingOrdersCount,
      unreadWhatsAppCount,
      lowStockCount,
      unreadNotificationsCount,
      toggleStoreOpen,
      updateOrderStatus,
      resendOrderNotification,
      createManualOrder,
      simulateIncomingOrder,
      setConversationStatus,
      sendWhatsAppReply,
      markConversationRead,
      saveCategory,
      deleteCategory,
      reorderCategory,
      saveProduct,
      toggleProductAvailability,
      deleteProduct,
      saveInventoryItem,
      deleteInventoryItem,
      recordStockMovement,
      saveProductRecipe,
      addFinancialTransaction,
      recordDailyClosing,
      saveTeamMember,
      updateTeamMember,
      deleteTeamMember,
      toggleTeamMemberActive,
      resetTeamMemberPassword,
      updateStoreSettings,
      updateCatalogPhone,
      updateStorePix,
      updateAssistantSettings,
      updateOrderNotificationSettings,
      markAllNotificationsRead,
      dismissNotification,
      appendAuditLog,
    ]
  );

  return <AdminStoreContext.Provider value={value}>{children}</AdminStoreContext.Provider>;
}

export function useAdminStore(): AdminStoreContextValue {
  const ctx = useContext(AdminStoreContext);
  if (!ctx) {
    throw new Error('useAdminStore deve ser utilizado dentro de AdminStoreProvider.');
  }
  return ctx;
}
