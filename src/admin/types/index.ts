// ============================================================================
// LANCHONETE MARTINS — Contratos e Tipos do Painel Administrativo
// Alinhados estritamente ao schema real do PostgreSQL (Supabase) + expansões
// ============================================================================

export type DataSourceMode = 'live' | 'demo';

// ----------------------------------------------------------------------------
// RBAC & Equipe (Seção 14)
// ----------------------------------------------------------------------------
export type AdminRole = 'owner' | 'manager' | 'attendant' | 'kitchen';

export type AdminModuleId =
  | 'dashboard'
  | 'orders'
  | 'kitchen'
  | 'whatsapp'
  | 'catalog'
  | 'inventory'
  | 'finance'
  | 'customers'
  | 'reports'
  | 'team'
  | 'store'
  | 'assistant'
  | 'settings'
  | 'subscription';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'approve'
  | 'admin';

export interface AdminUser {
  id: string;
  authUserId?: string | null;
  name: string;
  email: string;
  phone: string;
  role: AdminRole;
  active: boolean;
  avatarInitials: string;
  authMode: 'supabase' | 'demo';
  lastLoginAt: string | null;
  createdAt: string;
}

export interface RolePermissionOverride {
  role: AdminRole;
  module: AdminModuleId;
  actions: PermissionAction[];
}

// ----------------------------------------------------------------------------
// Pedidos & Cozinha (Alinhado a `public.orders`, `order_items`, `order_status_history`)
// ----------------------------------------------------------------------------
export type OrderStatus =
  | 'pending_confirmation'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type OrderPaymentMethod = 'pix' | 'cash';
export type OrderPaymentStatus = 'pending' | 'paid' | 'refunded';
export type OrderDeliveryType = 'delivery' | 'pickup';
export type OrderChannel = 'catalog' | 'whatsapp' | 'manual';

export interface AdminOrderItemAddon {
  id: string;
  addonId: string | null;
  addonName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface AdminOrderItem {
  id: string;
  productId: string | null;
  variantId: string | null;
  productName: string;
  variantName: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  itemNotes: string | null;
  addons: AdminOrderItemAddon[];
}

export interface AdminOrderHistoryEntry {
  id: string;
  orderId: string;
  oldStatus: OrderStatus | null;
  newStatus: OrderStatus;
  note: string | null;
  changedBy: string;
  createdAt: string;
}

export type OrderNotificationEventType =
  | 'order_received'
  | 'order_preparing'
  | 'order_dispatched'
  | 'order_ready_for_pickup'
  | 'order_completed';

export type OrderNotificationTemplateKey =
  | 'order_received'
  | 'order_preparing'
  | 'order_dispatched'
  | 'order_ready_for_pickup'
  | 'order_completed_delivery'
  | 'order_completed_pickup';

export type OrderNotificationStatus =
  | 'pending'
  | 'processing'
  | 'sent'
  | 'failed'
  | 'skipped';

export type OrderNotificationProviderStatus = 'sent' | 'delivered' | 'read' | null;

export interface OrderCustomerNotification {
  id: string;
  orderId: string;
  orderNumber: number;
  eventType: OrderNotificationEventType;
  deliveryType: OrderDeliveryType;
  targetStatus: OrderStatus;
  status: OrderNotificationStatus;
  skipReason: string | null;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAt: string | null;
  providerMessageId: string | null;
  providerDeliveryStatus: OrderNotificationProviderStatus;
  lastError: string | null;
  triggeredBy: string;
  resendCount: number;
  lastResentAt: string | null;
  lastResentBy: string | null;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderNotificationTemplates {
  order_received: string;
  order_preparing: string;
  order_dispatched: string;
  order_ready_for_pickup: string;
  order_completed_delivery: string;
  order_completed_pickup: string;
}

export interface OrderNotificationSettings {
  enabled: boolean;
  events: Record<OrderNotificationEventType, boolean>;
  templates: OrderNotificationTemplates;
}

export interface OrderStatusTransitionOptions {
  autoConfirm?: boolean;
  autoDispatchDelivery?: boolean;
}

export interface AdminOrder {
  id: string;
  orderNumber: number;
  idempotencyKey: string | null;
  customerName: string;
  customerPhone: string;
  deliveryType: OrderDeliveryType;
  deliveryAddress: string | null;
  addressComplement: string | null;
  neighborhood: string | null;
  referencePoint: string | null;
  paymentMethod: OrderPaymentMethod;
  paymentStatus: OrderPaymentStatus;
  changeFor: number | null;
  customerNotes: string | null;
  subtotal: number;
  deliveryFee: number;
  discount: number;
  total: number;
  status: OrderStatus;
  channel: OrderChannel;
  kitchenNotificationStatus?: 'pending' | 'sending' | 'sent' | 'failed' | null;
  notifications?: OrderCustomerNotification[];
  items: AdminOrderItem[];
  history: AdminOrderHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface ManualOrderDraft {
  customerName: string;
  customerPhone: string;
  deliveryType: OrderDeliveryType;
  deliveryAddress: string;
  addressComplement: string;
  neighborhood: string;
  referencePoint: string;
  paymentMethod: OrderPaymentMethod;
  changeFor: string;
  customerNotes: string;
  items: Array<{
    productId: string;
    variantId: string | null;
    productName: string;
    variantName: string | null;
    quantity: number;
    unitPrice: number;
    notes: string;
  }>;
}

// ----------------------------------------------------------------------------
// WhatsApp & Assistente IA (Alinhado a `whatsapp_conversations`, `whatsapp_messages`)
// ----------------------------------------------------------------------------
export type ConversationStatus = 'bot_active' | 'human_active' | 'closed';
export type MessageDirection = 'inbound' | 'outbound';
export type MessageActor = 'customer' | 'assistant' | 'human' | 'system';
export type MessageDeliveryStatus =
  | 'received'
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed';

export interface WhatsAppMessage {
  id: string;
  conversationId: string;
  orderId: string | null;
  direction: MessageDirection;
  actor: MessageActor;
  messageType: string;
  body: string;
  providerMessageId: string | null;
  deliveryStatus: MessageDeliveryStatus;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface WhatsAppConversation {
  id: string;
  customerPhone: string;
  customerName: string | null;
  status: ConversationStatus;
  activeOrderId: string | null;
  activeOrderNumber: number | null;
  unreadCount: number;
  lastMessagePreview: string;
  lastMessageAt: string;
  humanTakenAt: string | null;
  humanTakenBy: string | null;
  botResumedAt: string | null;
  totalCustomerOrders: number;
  totalCustomerSpent: number;
  messages: WhatsAppMessage[];
}

export type WhatsAppChannelKey = 'attendance' | 'kitchen';

export type KitchenDispatchMode = 'group' | 'dual_whatsapp';

export interface WhatsAppGroupItem {
  jid: string;
  name: string;
  participantsCount: number;
}

export interface KitchenDispatchConfig {
  mode: KitchenDispatchMode;
  groupJid: string | null;
  groupName: string | null;
  inviteUrl?: string | null;
  kitchenPhone: string | null;
}

export interface WhatsAppInstanceStatus {
  channel: WhatsAppChannelKey;
  instanceName: string;
  instanceId: string | null;
  connected: boolean;
  loggedIn: boolean;
  connectedPhone: string | null;
  tokenConfigured: boolean;
  webhookProtected: boolean;
  aiIsolated: boolean;
  checkedAt: string;
  error: string | null;
}

export interface WhatsAppQrPayload {
  ok: boolean;
  channel: WhatsAppChannelKey;
  connected: boolean;
  loggedIn: boolean;
  qrBase64: string | null;
  qrCode: string | null;
  pairingCode: string | null;
  message?: string;
  error?: string | null;
}

export interface AssistantHealthStatus {
  online: boolean;
  service: string | null;
  instance: string | null;
  primaryModel: string | null;
  fallbackModels: string[];
  configured: {
    openrouter_api_key: boolean;
    evolution_api_url: boolean;
    evolution_instance_token: boolean;
    webhook_secret: boolean;
    admin_token: boolean;
    kitchen_phone: boolean;
    catalog_url: boolean;
    pix_key: boolean;
  } | null;
  checkedAt: string;
  error: string | null;
}

export interface AssistantFaqItem {
  id: string;
  question: string;
  answer: string;
  active: boolean;
}

export interface AssistantBehaviorRules {
  // Como o assistente deve atender
  bePoliteAndCordial: boolean;
  useShortMessages: boolean;
  avoidLongReplies: boolean;
  useNaturalLanguage: boolean;
  beObjectiveAndHelpful: boolean;
  // Sobre os pedidos
  checkAvailableProducts: boolean;
  informPricesCorrectly: boolean;
  explainOptionsAndAddons: boolean;
  guideToCatalogCheckout: boolean;
  neverInventItemsOrPrices: boolean;
  // Quando não souber responder
  politelyAdmitUncertainty: boolean;
  escalateUnknownToHuman: boolean;
  // Quando chamar um atendente humano
  handoffOnCustomerRequest: boolean;
  handoffOnUnresolvedDoubt: boolean;
  handoffOnOrderProblem: boolean;
  handoffOnComplaint: boolean;
  handoffOutsideRules: boolean;
}

export interface AssistantSettings {
  enabled: boolean;
  assistantName: string;
  personality: string;
  communicationStyle: 'curto' | 'equilibrado' | 'detalhado';
  mainGoal: string;
  instructions: string;
  welcomeMessage: string;
  autoReplyEnabled: boolean;
  allowHumanHandoff: boolean;
  autoPauseOnHumanReply: boolean;
  allowAutoResume: boolean;
  handoffKeywords: string[];
  resumeCommand: string;
  closeCommand: string;
  primaryModel: string;
  fallbackModels: string[];
  rules: AssistantBehaviorRules;
  faqs: AssistantFaqItem[];
  orderStatusNotifications?: OrderNotificationSettings;
}

// ----------------------------------------------------------------------------
// Cardápio (Alinhado a `categories`, `products`, `product_variants`, `addons`, `product_addon_groups`)
// ----------------------------------------------------------------------------
export interface AdminCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imagePath: string | null;
  imageUrl: string;
  displayOrder: number;
  isActive: boolean;
}

export interface AdminProductVariant {
  id: string;
  productId: string;
  name: string;
  price: number;
  isAvailable: boolean;
  isActive: boolean;
  displayOrder: number;
}

export interface AdminAddon {
  id: string;
  name: string;
  description: string | null;
  price: number;
  imagePath: string | null;
  imageUrl: string | null;
  isAvailable: boolean;
  isActive: boolean;
  displayOrder: number;
}

export interface AdminAddonGroup {
  id: string;
  productId: string;
  name: string;
  minSelection: number;
  maxSelection: number | null;
  isRequired: boolean;
  displayOrder: number;
  isActive: boolean;
  addons: AdminAddon[];
}

export interface AdminProduct {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  description: string;
  basePrice: number | null;
  imagePath: string | null;
  imageUrl: string;
  isAvailable: boolean;
  isActive: boolean;
  featured: boolean;
  displayOrder: number;
  preparationTimeMinutes: number | null;
  variants: AdminProductVariant[];
  addonGroups: AdminAddonGroup[];
}

// ----------------------------------------------------------------------------
// Estoque (Preparado para futura migração — Seção 10)
// ----------------------------------------------------------------------------
export type StockUnit = 'un' | 'kg' | 'g' | 'L' | 'ml' | 'cx' | 'pct';
export type StockMovementType =
  | 'entry'
  | 'exit'
  | 'adjustment'
  | 'loss'
  | 'waste'
  | 'inventory';

export interface InventoryItem {
  id: string;
  name: string;
  description: string;
  unit: StockUnit;
  currentQuantity: number;
  minimumQuantity: number;
  unitCost: number;
  supplier: string;
  active: boolean;
  updatedAt: string;
}

export interface InventoryMovement {
  id: string;
  itemId: string;
  itemName: string;
  type: StockMovementType;
  quantityDelta: number;
  unit: StockUnit;
  reason: string;
  orderNumber?: number | null;
  performedBy: string;
  createdAt: string;
}

export interface ProductRecipeIngredient {
  itemId: string;
  itemName: string;
  quantity: number;
  unit: StockUnit;
}

export interface ProductRecipe {
  productId: string;
  productName: string;
  autoDeductPolicy: 'manual_review' | 'on_confirm_pending_backend';
  ingredients: ProductRecipeIngredient[];
}

// ----------------------------------------------------------------------------
// Financeiro (Preparado para futura migração — Seção 11)
// ----------------------------------------------------------------------------
export type ExpenseCategory =
  | 'Aluguel'
  | 'Energia'
  | 'Água'
  | 'Internet'
  | 'Mercadorias'
  | 'Embalagens'
  | 'Funcionários'
  | 'Manutenção'
  | 'Marketing'
  | 'Outros';

export type FinancialEntryType = 'income' | 'expense';
export type FinancialEntryStatus = 'paid' | 'pending' | 'cancelled';

export interface FinancialTransaction {
  id: string;
  type: FinancialEntryType;
  date: string;
  category: ExpenseCategory | 'Vendas Delivery' | 'Vendas Retirada' | 'Outros Recebimentos';
  description: string;
  amount: number;
  paymentMethod: 'pix' | 'cash' | 'transfer' | 'card';
  status: FinancialEntryStatus;
  orderId?: string | null;
  createdBy: string;
}

export interface DailyClosing {
  id: string;
  date: string;
  totalOrders: number;
  cancelledOrders: number;
  grossSales: number;
  discounts: number;
  netRevenue: number;
  receivedCash: number;
  receivedPix: number;
  expenses: number;
  divergence: number;
  notes: string;
  closedBy: string;
  closedAt: string;
}

// ----------------------------------------------------------------------------
// Clientes (Derivável de pedidos + cadastro futuro — Seção 12)
// ----------------------------------------------------------------------------
export interface AdminCustomer {
  id: string;
  name: string;
  phone: string;
  address: string | null;
  neighborhood: string | null;
  firstOrderAt: string;
  lastOrderAt: string;
  ordersCount: number;
  totalSpent: number;
  averageTicket: number;
  favoriteItems: string[];
  tags: Array<'recorrente' | 'novo' | 'inativo' | 'vip'>;
}

// ----------------------------------------------------------------------------
// Minha Loja (Alinhado a `restaurant_public_settings` + `business_hours`)
// ----------------------------------------------------------------------------
export interface AdminBusinessHour {
  weekday: number;
  dayName: string;
  opensAt: string | null;
  closesAt: string | null;
  deliveryOpensAt: string | null;
  deliveryClosesAt: string | null;
  isClosed: boolean;
  notes: string | null;
}

export interface StoreException {
  id: string;
  date: string;
  label: string;
  isClosed: boolean;
  opensAt: string | null;
  closesAt: string | null;
}

export interface AdminStoreSettings {
  name: string;
  slogan: string;
  phone: string;
  whatsappPhone: string;
  address: string;
  city: string;
  state: string;
  instagramUrl: string;
  deliveryFee: number;
  minimumOrder: number;
  isOpen: boolean;
  manualIsOpen: boolean;
  withinBusinessHours: boolean;
  withinDeliveryHours?: boolean;
  deliveryOpenNow?: boolean;
  temporaryPauseReason: string;
  acceptsDelivery: boolean;
  acceptsPickup: boolean;
  paymentMethods: string[];
  pixKeyConfigured: boolean;
  pixKeyType: string;
  pixKeyMasked: string;
  deliveryEtaMin: number;
  deliveryEtaMax: number;
  pickupEtaMin: number;
  deliveryNeighborhoods: string[];
  deliveryInstructions: string;
  catalogBannerMessage: string;
  timezone: string;
  logoUrl: string;
  businessHours: AdminBusinessHour[];
  exceptions: StoreException[];
}

// ----------------------------------------------------------------------------
// Auditoria & Notificações (Seção 17 & 22)
// ----------------------------------------------------------------------------
export type AuditCategory =
  | 'price'
  | 'order'
  | 'cancellation'
  | 'inventory'
  | 'finance'
  | 'store_status'
  | 'permissions'
  | 'assistant'
  | 'settings';

export interface AuditLogEntry {
  id: string;
  actorName: string;
  actorRole: AdminRole;
  category: AuditCategory;
  action: string;
  targetEntity: string;
  targetId: string;
  beforeValue: string | null;
  afterValue: string | null;
  createdAt: string;
}

export interface AdminNotification {
  id: string;
  title: string;
  description: string;
  severity: 'info' | 'warning' | 'success' | 'error';
  module: AdminModuleId;
  read: boolean;
  createdAt: string;
}

export interface SystemConnectionState {
  apiOnline: boolean;
  assistantOnline: boolean;
  supabaseConfigured: boolean;
  realtimeConnected: boolean;
  realtimePublished: boolean;
  lastCheckedAt: string | null;
  latencyMs: number | null;
  error: string | null;
}

export interface SalesSeriesPoint {
  dateKey: string;
  label: string;
  sublabel: string;
  revenue: number;
  orders: number;
}
