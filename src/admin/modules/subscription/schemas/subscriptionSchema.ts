// ============================================================================
// MÓDULO MEU PLANO — Contratos, Tipos e Validação de Assinatura SaaS
// Arquitetura multi-tenant pronta para integração com Supabase + Gateway
// ============================================================================

export type SubscriptionStatusCode =
  | 'active'
  | 'awaiting_payment'
  | 'payment_pending'
  | 'grace_period'
  | 'suspended'
  | 'canceled'
  | 'expired';

export type BillingCycle = 'monthly' | 'semiannual' | 'annual';

export type SubscriptionPaymentMethodType = 'pix' | 'credit_card' | 'boleto' | 'undefined';

export type InvoiceStatus =
  | 'paid'
  | 'pending'
  | 'overdue'
  | 'failed'
  | 'expired'
  | 'refunded'
  | 'chargeback'
  | 'canceled';

export type UsageResourceType =
  | 'storage_bytes'
  | 'whatsapp_messages'
  | 'ai_requests'
  | 'team_seats'
  | (string & {});

export type UsageAlertLevel = 'normal' | 'attention' | 'warning' | 'critical' | 'limit_reached';

export type WebhookEventType =
  | 'payment.approved'
  | 'payment.pending'
  | 'payment.declined'
  | 'payment.expired'
  | 'payment.refunded'
  | 'payment.chargeback'
  | 'subscription.canceled';

export interface PlanFeatureItem {
  key: string;
  label: string;
  included: boolean;
  description?: string;
}

export interface SubscriptionPlan {
  id: string;
  slug: string;
  name: string;
  description: string;
  price: number;
  billingCycle: BillingCycle;
  features: PlanFeatureItem[];
  limits: Record<string, number>;
  isActive: boolean;
}

export interface PaymentMethodSummary {
  id: string;
  type: SubscriptionPaymentMethodType;
  label: string;
  details?: string | null; // Ex.: "Final 4242" ou "Pix Automático / Cobrança Mensal"
  brand?: string | null;
  expiresAt?: string | null;
  isDefault: boolean;
  canUpdateOnline: boolean;
}

export interface SubscriptionInvoice {
  id: string;
  subscriptionId: string;
  referenceCode: string;
  amount: number;
  dueDate: string; // ISO date
  status: InvoiceStatus;
  paidAt: string | null;
  paymentMethod: SubscriptionPaymentMethodType;
  gatewayReference: string | null;
  checkoutUrl: string | null;
  receiptUrl: string | null;
  failureReason?: string | null;
  createdAt: string;
}

export interface UsageMetricItem {
  id: string;
  tenantId: string;
  resourceType: UsageResourceType;
  label: string;
  unit: 'bytes' | 'count';
  currentUsage: number;
  usageLimit: number;
  measuredAt: string;
  enforcesHardBlock: boolean;
}

export interface SupportChannelConfig {
  providerName: string;
  whatsappPhone: string | null;
  supportUrl: string | null;
  email: string | null;
  serviceHours: string;
}

export interface ImportantNoticeItem {
  id: string;
  tone: 'info' | 'warning' | 'security';
  title: string;
  description: string;
}

export interface SubscriptionRecord {
  id: string;
  tenantId: string;
  tenantName: string;
  planId: string;
  plan: SubscriptionPlan;
  status: SubscriptionStatusCode;
  startedAt: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  nextBillingAt: string | null;
  dueDate: string | null;
  gracePeriodDays: number;
  canceledAt: string | null;
  suspendedAt: string | null;
  paymentMethod: PaymentMethodSummary;
  billingPortalUrl: string | null;
  gatewayProvider: string | null;
  gatewayConnected: boolean;
  support: SupportChannelConfig;
  notices: ImportantNoticeItem[];
  updatedAt: string;
  /** Identifica explicitamente quando os dados vêm do fallback isolado de desenvolvimento */
  isDemoData: boolean;
}

export interface CheckoutSessionResult {
  ok: boolean;
  checkoutUrl: string | null;
  gatewayReference: string | null;
  message: string;
  pendingIntegration?: boolean;
}

export interface BillingOperationResult {
  ok: boolean;
  message: string;
  pendingIntegration?: boolean;
}

export interface SubscriptionValidationResult {
  valid: boolean;
  errors: string[];
}

const VALID_STATUSES: ReadonlySet<string> = new Set<SubscriptionStatusCode>([
  'active',
  'awaiting_payment',
  'payment_pending',
  'grace_period',
  'suspended',
  'canceled',
  'expired',
]);

/** Validação estrutural de payloads de assinatura recebidos do backend */
export function validateSubscriptionRecord(input: unknown): SubscriptionValidationResult {
  const errors: string[] = [];
  if (!input || typeof input !== 'object') {
    return { valid: false, errors: ['Payload de assinatura ausente ou inválido.'] };
  }
  const rec = input as Partial<SubscriptionRecord>;
  if (!rec.id || typeof rec.id !== 'string') errors.push('ID da assinatura inválido.');
  if (!rec.tenantId || typeof rec.tenantId !== 'string') errors.push('tenant_id ausente.');
  if (!rec.status || !VALID_STATUSES.has(rec.status)) errors.push('Status da assinatura inválido.');
  if (!rec.plan || typeof rec.plan.name !== 'string' || !rec.plan.name.trim()) {
    errors.push('Dados do plano contratado incompletos.');
  }
  if (!rec.startedAt || Number.isNaN(Date.parse(rec.startedAt))) {
    errors.push('Data de início da assinatura inválida.');
  }
  return { valid: errors.length === 0, errors };
}

/** Verifica se uma assinatura pertence ao tenant esperado (proteção anti-IDOR/cross-tenant) */
export function assertSubscriptionTenantOwnership(
  subscription: SubscriptionRecord,
  expectedTenantId: string
): boolean {
  if (!expectedTenantId || !subscription.tenantId) return false;
  return subscription.tenantId === expectedTenantId;
}
