import { isSafeEmail, sanitizeExternalUrl } from '../../../../utils/urlSecurity';
import type {
  InvoiceStatus,
  SubscriptionRecord,
  SubscriptionStatusCode,
  SupportChannelConfig,
  UsageAlertLevel,
  UsageMetricItem,
} from '../schemas/subscriptionSchema';

export const DEFAULT_GRACE_PERIOD_DAYS = 10;

export interface StatusPresentation {
  code: SubscriptionStatusCode;
  badgeLabel: string;
  shortLabel: string;
  description: string;
  tone: 'positive' | 'info' | 'warning' | 'danger' | 'neutral';
  allowsPlatformAccess: boolean;
  requiresPaymentAction: boolean;
}

export const SUBSCRIPTION_STATUS_META: Record<SubscriptionStatusCode, StatusPresentation> = {
  active: {
    code: 'active',
    badgeLabel: 'Plano Ativo',
    shortLabel: 'Ativa',
    description: 'Sua assinatura está em dia e todos os módulos contratados estão liberados.',
    tone: 'positive',
    allowsPlatformAccess: true,
    requiresPaymentAction: false,
  },
  awaiting_payment: {
    code: 'awaiting_payment',
    badgeLabel: 'Aguardando Pagamento',
    shortLabel: 'Aguardando pagamento',
    description: 'Fatura gerada e aguardando confirmação do pagamento pelo gateway.',
    tone: 'info',
    allowsPlatformAccess: true,
    requiresPaymentAction: true,
  },
  payment_pending: {
    code: 'payment_pending',
    badgeLabel: 'Pagamento Pendente',
    shortLabel: 'Pagamento pendente',
    description: 'Identificamos uma cobrança pendente. Regularize para manter tudo ativo sem interrupções.',
    tone: 'warning',
    allowsPlatformAccess: true,
    requiresPaymentAction: true,
  },
  grace_period: {
    code: 'grace_period',
    badgeLabel: 'Período de Tolerância',
    shortLabel: 'Em tolerância',
    description: 'Sua assinatura está vencida, mas segue ativa durante o período de tolerância de 10 dias.',
    tone: 'warning',
    allowsPlatformAccess: true,
    requiresPaymentAction: true,
  },
  suspended: {
    code: 'suspended',
    badgeLabel: 'Conta Suspensa',
    shortLabel: 'Suspensa por inadimplência',
    description: 'O período de tolerância expirou. Regularize o pagamento para reativar imediatamente a plataforma.',
    tone: 'danger',
    allowsPlatformAccess: false,
    requiresPaymentAction: true,
  },
  canceled: {
    code: 'canceled',
    badgeLabel: 'Assinatura Cancelada',
    shortLabel: 'Cancelada',
    description: 'Esta assinatura foi cancelada. Entre em contato com o suporte para reativar.',
    tone: 'neutral',
    allowsPlatformAccess: false,
    requiresPaymentAction: false,
  },
  expired: {
    code: 'expired',
    badgeLabel: 'Assinatura Expirada',
    shortLabel: 'Expirada',
    description: 'O ciclo contratado foi encerrado. Renove sua assinatura para continuar operando.',
    tone: 'danger',
    allowsPlatformAccess: false,
    requiresPaymentAction: true,
  },
};

export const INVOICE_STATUS_META: Record<
  InvoiceStatus,
  { label: string; tone: 'positive' | 'warning' | 'danger' | 'info' | 'neutral' }
> = {
  paid: { label: 'Pago', tone: 'positive' },
  pending: { label: 'Pendente', tone: 'warning' },
  overdue: { label: 'Vencida', tone: 'danger' },
  failed: { label: 'Recusado', tone: 'danger' },
  expired: { label: 'Expirada', tone: 'neutral' },
  refunded: { label: 'Estornado', tone: 'info' },
  chargeback: { label: 'Contestada', tone: 'danger' },
  canceled: { label: 'Cancelada', tone: 'neutral' },
};

export interface DelinquencyEvaluation {
  effectiveStatus: SubscriptionStatusCode;
  daysOverdue: number;
  daysUntilDue: number | null;
  graceDaysTotal: number;
  graceDaysRemaining: number;
  isNearDue: boolean;
  isOverdue: boolean;
  isSuspended: boolean;
  alertTitle: string | null;
  alertMessage: string | null;
  alertSeverity: 'info' | 'warning' | 'danger' | null;
}

/**
 * Calcula dias inteiros corridos entre duas datas no calendário de São Paulo (UTC-3),
 * garantindo consistência visual com o cálculo oficial do backend.
 * IMPORTANTE: a regra definitiva de bloqueio SEMPRE é executada no backend.
 */
function toSaoPauloDayStamp(iso: string | Date): number {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = Number(parts.find((p) => p.type === 'year')?.value ?? 1970);
  const m = Number(parts.find((p) => p.type === 'month')?.value ?? 1);
  const d = Number(parts.find((p) => p.type === 'day')?.value ?? 1);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

/**
 * Avalia o estado de cobrança e gera as mensagens exatas da régua de inadimplência:
 * - Antes do vencimento (até 3 dias): lembrete preventivo
 * - 1 dia de atraso: aviso inicial
 * - 2 a 8 dias de atraso: contagem de atraso + dias restantes de tolerância
 * - 9 dias de atraso: último aviso (falta 1 dia)
 * - 10º dia de tolerância: último dia antes da suspensão
 * - > 10 dias (ou status === 'suspended'): conta suspensa por inadimplência
 */
export function evaluateDelinquency(
  subscription: Pick<SubscriptionRecord, 'status' | 'dueDate' | 'nextBillingAt' | 'gracePeriodDays'>,
  referenceDate: Date = new Date()
): DelinquencyEvaluation {
  const graceDaysTotal = Math.max(1, subscription.gracePeriodDays || DEFAULT_GRACE_PERIOD_DAYS);
  const targetDueIso = subscription.dueDate ?? subscription.nextBillingAt;

  if (subscription.status === 'canceled' || subscription.status === 'expired') {
    return {
      effectiveStatus: subscription.status,
      daysOverdue: 0,
      daysUntilDue: null,
      graceDaysTotal,
      graceDaysRemaining: 0,
      isNearDue: false,
      isOverdue: false,
      isSuspended: false,
      alertTitle:
        subscription.status === 'canceled' ? 'Assinatura cancelada' : 'Assinatura expirada',
      alertMessage: SUBSCRIPTION_STATUS_META[subscription.status].description,
      alertSeverity: subscription.status === 'expired' ? 'danger' : 'info',
    };
  }

  let diffDays = 0;
  if (targetDueIso && !Number.isNaN(Date.parse(targetDueIso))) {
    diffDays = toSaoPauloDayStamp(referenceDate) - toSaoPauloDayStamp(targetDueIso);
  }

  // Status explicitamente suspenso pelo backend prevalece sempre
  if (subscription.status === 'suspended' || (subscription.status !== 'active' && diffDays > graceDaysTotal)) {
    const overdue = Math.max(graceDaysTotal + 1, diffDays);
    return {
      effectiveStatus: 'suspended',
      daysOverdue: overdue,
      daysUntilDue: null,
      graceDaysTotal,
      graceDaysRemaining: 0,
      isNearDue: false,
      isOverdue: true,
      isSuspended: true,
      alertTitle: 'Assinatura suspensa por inadimplência',
      alertMessage:
        'O período de tolerância de 10 dias foi encerrado. Regularize o pagamento para reativar imediatamente o acesso à plataforma. Nenhum dado da sua lanchonete foi perdido.',
      alertSeverity: 'danger',
    };
  }

  // Assinatura ativa: verifica apenas lembrete preventivo antes do vencimento (<= 3 dias)
  if (subscription.status === 'active') {
    const daysUntilDue = targetDueIso ? Math.max(0, -diffDays) : null;
    const isNearDue = daysUntilDue !== null && daysUntilDue >= 0 && daysUntilDue <= 3;
    return {
      effectiveStatus: 'active',
      daysOverdue: 0,
      daysUntilDue,
      graceDaysTotal,
      graceDaysRemaining: graceDaysTotal,
      isNearDue,
      isOverdue: false,
      isSuspended: false,
      alertTitle: isNearDue ? 'Renovação próxima' : null,
      alertMessage: isNearDue
        ? daysUntilDue === 0
          ? 'Sua assinatura vence hoje. Confira a forma de pagamento para manter a renovação em dia.'
          : `Sua assinatura renova em ${daysUntilDue} ${daysUntilDue === 1 ? 'dia' : 'dias'} (${formatDateBR(targetDueIso!)}).`
        : null,
      alertSeverity: isNearDue ? 'info' : null,
    };
  }

  // Estados de cobrança pendente / aguardando / tolerância
  const daysOverdue = Math.max(0, diffDays);
  const graceDaysRemaining = Math.max(0, graceDaysTotal - daysOverdue);

  if (daysOverdue === 0) {
    return {
      effectiveStatus: subscription.status,
      daysOverdue: 0,
      daysUntilDue: 0,
      graceDaysTotal,
      graceDaysRemaining: graceDaysTotal,
      isNearDue: true,
      isOverdue: false,
      isSuspended: false,
      alertTitle: 'Pagamento aguardando confirmação',
      alertMessage:
        'Sua fatura vence hoje e está aguardando pagamento. Regularize para manter todos os serviços ativos.',
      alertSeverity: 'warning',
    };
  }

  if (daysOverdue === 1) {
    return {
      effectiveStatus: 'grace_period',
      daysOverdue: 1,
      daysUntilDue: null,
      graceDaysTotal,
      graceDaysRemaining,
      isNearDue: false,
      isOverdue: true,
      isSuspended: false,
      alertTitle: 'Pagamento em aberto (1 dia de atraso)',
      alertMessage:
        'Identificamos que sua assinatura está aguardando pagamento. Regularize para manter todos os serviços ativos.',
      alertSeverity: 'warning',
    };
  }

  if (daysOverdue === graceDaysTotal - 1) {
    return {
      effectiveStatus: 'grace_period',
      daysOverdue,
      daysUntilDue: null,
      graceDaysTotal,
      graceDaysRemaining: 1,
      isNearDue: false,
      isOverdue: true,
      isSuspended: false,
      alertTitle: 'Último aviso antes da suspensão',
      alertMessage:
        'Último aviso: falta 1 dia para o término do período de tolerância da sua assinatura.',
      alertSeverity: 'danger',
    };
  }

  if (daysOverdue === graceDaysTotal) {
    return {
      effectiveStatus: 'grace_period',
      daysOverdue,
      daysUntilDue: null,
      graceDaysTotal,
      graceDaysRemaining: 0,
      isNearDue: false,
      isOverdue: true,
      isSuspended: false,
      alertTitle: 'Último dia de tolerância',
      alertMessage:
        'Hoje é o 10º e último dia do período de tolerância. Regularize agora para evitar a suspensão da plataforma amanhã.',
      alertSeverity: 'danger',
    };
  }

  return {
    effectiveStatus: 'grace_period',
    daysOverdue,
    daysUntilDue: null,
    graceDaysTotal,
    graceDaysRemaining,
    isNearDue: false,
    isOverdue: true,
    isSuspended: false,
    alertTitle: `Assinatura com ${daysOverdue} dias de atraso`,
    alertMessage: `Sua assinatura está com ${daysOverdue} dias de atraso. Regularize o pagamento para evitar a suspensão da plataforma (restam ${graceDaysRemaining} ${graceDaysRemaining === 1 ? 'dia' : 'dias'} de tolerância).`,
    alertSeverity: daysOverdue >= 7 ? 'danger' : 'warning',
  };
}

/** Calcula percentual de consumo (0..100) e nível de alerta (70% / 85% / 95% / 100%) */
export function evaluateUsageMetric(metric: Pick<UsageMetricItem, 'currentUsage' | 'usageLimit'>): {
  percent: number;
  clampedPercent: number;
  level: UsageAlertLevel;
  alertLabel: string | null;
} {
  if (!metric.usageLimit || metric.usageLimit <= 0) {
    return { percent: 0, clampedPercent: 0, level: 'normal', alertLabel: null };
  }
  const raw = (metric.currentUsage / metric.usageLimit) * 100;
  const percent = Math.round(raw);
  const clampedPercent = Math.min(100, Math.max(0, raw));

  if (raw >= 100) {
    return { percent, clampedPercent: 100, level: 'limit_reached', alertLabel: 'Limite atingido' };
  }
  if (raw >= 95) {
    return { percent, clampedPercent, level: 'critical', alertLabel: 'Uso crítico' };
  }
  if (raw >= 85) {
    return { percent, clampedPercent, level: 'warning', alertLabel: 'Alerta de consumo' };
  }
  if (raw >= 70) {
    return { percent, clampedPercent, level: 'attention', alertLabel: 'Atenção ao limite' };
  }
  return { percent, clampedPercent, level: 'normal', alertLabel: null };
}

export function formatBytesBR(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const kb = 1024;
  const mb = kb * 1024;
  const gb = mb * 1024;

  if (bytes >= gb) {
    const val = bytes / gb;
    return `${val % 1 === 0 ? val.toFixed(0) : val.toFixed(1).replace('.', ',')} GB`;
  }
  if (bytes >= mb) {
    const val = bytes / mb;
    return `${val.toFixed(1).replace('.', ',')} MB`;
  }
  if (bytes >= kb) {
    const val = bytes / kb;
    return `${val.toFixed(1).replace('.', ',')} KB`;
  }
  return `${Math.round(bytes)} B`;
}

export function formatCountBR(value: number): string {
  return new Intl.NumberFormat('pt-BR').format(Math.max(0, Math.round(value)));
}

export function formatUsageSummary(metric: UsageMetricItem): string {
  if (metric.unit === 'bytes') {
    return `${formatBytesBR(metric.currentUsage)} / ${formatBytesBR(metric.usageLimit)}`;
  }
  return `${formatCountBR(metric.currentUsage)} / ${formatCountBR(metric.usageLimit)}`;
}

export function formatDateBR(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatCurrencyBR(amount: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(amount) ? amount : 0);
}

/**
 * Monta o link seguro de suporte oficial da Sanyr Tecnologia.
 * Nunca inventa números de telefone: só gera URL quando o backend fornece
 * `supportUrl` ou `whatsappPhone`.
 */
export function buildSupportChannelUrl(
  support: SupportChannelConfig,
  context: { tenantName: string; planName: string; statusLabel: string }
): string | null {
  const safeSupportUrl = sanitizeExternalUrl(support.supportUrl);
  if (safeSupportUrl) {
    return safeSupportUrl;
  }
  const digits = (support.whatsappPhone ?? '').replace(/\D/g, '');
  if (digits.length >= 10) {
    const normalized = digits.startsWith('55') ? digits : `55${digits}`;
    const msg = `Olá, equipe ${support.providerName}! Preciso de suporte sobre a assinatura da conta "${context.tenantName}" (${context.planName} — status: ${context.statusLabel}).`;
    return `https://wa.me/${normalized}?text=${encodeURIComponent(msg)}`;
  }
  if (isSafeEmail(support.email)) {
    const subject = `Suporte de Assinatura — ${context.tenantName}`;
    return `mailto:${support.email!.trim()}?subject=${encodeURIComponent(subject)}`;
  }
  return null;
}

/** Separa "Plano Profissional" em { prefix: "Plano", highlight: "Profissional" } preservando nomes dinâmicos */
export function splitPlanDisplayName(name: string): { prefix: string; highlight: string } {
  const trimmed = name.trim();
  const match = /^(Plano)\s+(.+)$/i.exec(trimmed);
  if (match) {
    return { prefix: match[1], highlight: match[2] };
  }
  return { prefix: '', highlight: trimmed };
}
