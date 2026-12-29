import type {
  AdminOrder,
  OrderCustomerNotification,
  OrderDeliveryType,
  OrderNotificationEventType,
  OrderNotificationSettings,
  OrderNotificationTemplateKey,
  OrderNotificationTemplates,
  OrderStatus,
} from '../types';

export const ALLOWED_NOTIFICATION_VARIABLES = [
  'primeiro_nome',
  'nome_cliente',
  'numero_pedido',
  'nome_estabelecimento',
  'endereco_estabelecimento',
  'modalidade',
  'status_pedido',
] as const;

export type NotificationTemplateVariable = (typeof ALLOWED_NOTIFICATION_VARIABLES)[number];

export const NOTIFICATION_VARIABLE_CATALOG: Array<{
  key: NotificationTemplateVariable;
  token: string;
  label: string;
  example: string;
}> = [
  { key: 'primeiro_nome', token: '{primeiro_nome}', label: 'Primeiro nome', example: 'Mariana' },
  { key: 'nome_cliente', token: '{nome_cliente}', label: 'Nome completo', example: 'Mariana Oliveira' },
  { key: 'numero_pedido', token: '{numero_pedido}', label: 'Número do pedido', example: '1042' },
  { key: 'nome_estabelecimento', token: '{nome_estabelecimento}', label: 'Nome da loja', example: 'Lanchonete Martins' },
  {
    key: 'endereco_estabelecimento',
    token: '{endereco_estabelecimento}',
    label: 'Endereço da loja',
    example: 'Rua Eliaquim Tero, N 300 — Lagoa Formosa/MG',
  },
  { key: 'modalidade', token: '{modalidade}', label: 'Modalidade', example: 'Delivery' },
  { key: 'status_pedido', token: '{status_pedido}', label: 'Status do pedido', example: 'Saiu para entrega' },
];

export const DEFAULT_ORDER_NOTIFICATION_TEMPLATES: OrderNotificationTemplates = {
  order_received: [
    'Olá, {primeiro_nome}! 😊',
    '',
    'Recebemos seu pedido *#{numero_pedido}* com sucesso! 📋',
    '',
    'Ele já está na fila da nossa cozinha e em breve começaremos o preparo.',
    '',
    'Vamos te avisar por aqui a cada atualização. 💛',
    '',
    '*{nome_estabelecimento}*',
  ].join('\n'),
  order_preparing: [
    '👨‍🍳 *Seu pedido já está sendo preparado!*',
    '',
    '{primeiro_nome}, nossa equipe já começou a preparar o seu pedido *#{numero_pedido}* com todo carinho. 😋',
    '',
    'Assim que estiver pronto, vamos te avisar por aqui!',
    '',
    '*{nome_estabelecimento}* 💛',
  ].join('\n'),
  order_dispatched: [
    '🛵 *Seu pedido saiu para entrega!*',
    '',
    '{primeiro_nome}, seu pedido *#{numero_pedido}* já está a caminho do seu endereço! 📍',
    '',
    'Fique de olho no celular e aguarde a chegada do entregador. 😊',
    '',
    'Bom apetite! 💛',
    '',
    '*{nome_estabelecimento}*',
  ].join('\n'),
  order_ready_for_pickup: [
    '✅ *Seu pedido está pronto para retirada!*',
    '',
    '{primeiro_nome}, seu pedido *#{numero_pedido}* já está prontinho, esperando por você! 😋',
    '',
    'Pode vir retirar no nosso balcão.',
    '',
    '📍 {endereco_estabelecimento}',
    '',
    'Estamos te esperando! 💛',
    '',
    '*{nome_estabelecimento}*',
  ].join('\n'),
  order_completed_delivery: [
    '💛 *Pedido entregue!*',
    '',
    '{primeiro_nome}, esperamos que você aproveite cada mordida do seu pedido *#{numero_pedido}*! 😋',
    '',
    'Muito obrigado pela preferência e pela confiança.',
    '',
    'Será um prazer atender você novamente! 🥰',
    '',
    '*{nome_estabelecimento}*',
  ].join('\n'),
  order_completed_pickup: [
    '💛 *Pedido retirado com sucesso!*',
    '',
    '{primeiro_nome}, muito obrigado por escolher a gente!',
    '',
    'Esperamos que você aproveite seu pedido *#{numero_pedido}*. 😋',
    '',
    'Volte sempre! 🥰',
    '',
    '*{nome_estabelecimento}*',
  ].join('\n'),
};

export function createDefaultOrderNotificationSettings(): OrderNotificationSettings {
  return {
    enabled: true,
    events: {
      order_received: true,
      order_preparing: true,
      order_dispatched: true,
      order_ready_for_pickup: true,
      order_completed: true,
    },
    templates: { ...DEFAULT_ORDER_NOTIFICATION_TEMPLATES },
  };
}

export function mergeOrderNotificationSettings(
  raw?: Partial<OrderNotificationSettings> | null
): OrderNotificationSettings {
  const defaults = createDefaultOrderNotificationSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : defaults.enabled,
    events: {
      order_received:
        typeof raw.events?.order_received === 'boolean'
          ? raw.events.order_received
          : defaults.events.order_received,
      order_preparing:
        typeof raw.events?.order_preparing === 'boolean'
          ? raw.events.order_preparing
          : defaults.events.order_preparing,
      order_dispatched:
        typeof raw.events?.order_dispatched === 'boolean'
          ? raw.events.order_dispatched
          : defaults.events.order_dispatched,
      order_ready_for_pickup:
        typeof raw.events?.order_ready_for_pickup === 'boolean'
          ? raw.events.order_ready_for_pickup
          : defaults.events.order_ready_for_pickup,
      order_completed:
        typeof raw.events?.order_completed === 'boolean'
          ? raw.events.order_completed
          : defaults.events.order_completed,
    },
    templates: {
      order_received:
        typeof raw.templates?.order_received === 'string' && raw.templates.order_received.trim()
          ? raw.templates.order_received
          : defaults.templates.order_received,
      order_preparing:
        typeof raw.templates?.order_preparing === 'string' && raw.templates.order_preparing.trim()
          ? raw.templates.order_preparing
          : defaults.templates.order_preparing,
      order_dispatched:
        typeof raw.templates?.order_dispatched === 'string' && raw.templates.order_dispatched.trim()
          ? raw.templates.order_dispatched
          : defaults.templates.order_dispatched,
      order_ready_for_pickup:
        typeof raw.templates?.order_ready_for_pickup === 'string' &&
        raw.templates.order_ready_for_pickup.trim()
          ? raw.templates.order_ready_for_pickup
          : defaults.templates.order_ready_for_pickup,
      order_completed_delivery:
        typeof raw.templates?.order_completed_delivery === 'string' &&
        raw.templates.order_completed_delivery.trim()
          ? raw.templates.order_completed_delivery
          : defaults.templates.order_completed_delivery,
      order_completed_pickup:
        typeof raw.templates?.order_completed_pickup === 'string' &&
        raw.templates.order_completed_pickup.trim()
          ? raw.templates.order_completed_pickup
          : defaults.templates.order_completed_pickup,
    },
  };
}

export const ORDER_NOTIFICATION_EVENT_RANK: Record<OrderNotificationEventType, number> = {
  order_received: 1,
  order_preparing: 2,
  order_dispatched: 3,
  order_ready_for_pickup: 3,
  order_completed: 4,
};

export const ORDER_STATUS_STAGE_RANK: Record<OrderStatus, number> = {
  pending_confirmation: 0,
  confirmed: 1,
  preparing: 2,
  ready: 3,
  out_for_delivery: 3,
  delivered: 4,
  cancelled: 99,
};

export const RETRY_BACKOFF_SECONDS = [30, 120, 300, 900] as const;

export function calculateNextRetryDelaySeconds(attemptCount: number): number {
  const idx = Math.max(0, Math.min(attemptCount - 1, RETRY_BACKOFF_SECONDS.length - 1));
  return RETRY_BACKOFF_SECONDS[idx];
}

export function extractFirstName(fullName: string | null | undefined): string {
  const cleaned = String(fullName ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[*_~`]/g, '')
    .trim();
  if (!cleaned) return 'Cliente';
  const first = cleaned.split(/\s+/)[0] || 'Cliente';
  return first.slice(0, 40);
}

export function normalizeBrCustomerPhone(raw: string | null | undefined): string | null {
  const s = String(raw ?? '').trim();
  if (!s || s.toLowerCase().includes('@g.us')) return null;
  const beforeAt = s.split('@')[0].split(':')[0];
  const digits = beforeAt.replace(/\D/g, '');
  if (!digits) return null;

  let normalized = digits;
  let local = digits;
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    local = digits.slice(2);
  } else if (digits.length === 10 || digits.length === 11) {
    normalized = `55${digits}`;
    local = digits;
  } else {
    return null;
  }

  if (/^(\d)\1+$/.test(local)) return null;
  const ddd = Number(local.slice(0, 2));
  if (!Number.isInteger(ddd) || ddd < 11 || ddd > 99) return null;

  return normalized;
}

export function resolveEventTypeForStatus(
  status: OrderStatus,
  deliveryType: OrderDeliveryType
): OrderNotificationEventType | null {
  if (status === 'confirmed') return 'order_received';
  if (status === 'preparing') return 'order_preparing';
  if (status === 'ready' && deliveryType === 'delivery') return 'order_dispatched';
  if (status === 'out_for_delivery' && deliveryType === 'delivery') return 'order_dispatched';
  if (status === 'ready' && deliveryType === 'pickup') return 'order_ready_for_pickup';
  if (status === 'delivered') return 'order_completed';
  return null;
}

export function resolveTemplateKey(
  eventType: OrderNotificationEventType,
  deliveryType: OrderDeliveryType
): OrderNotificationTemplateKey {
  if (eventType === 'order_completed') {
    return deliveryType === 'pickup' ? 'order_completed_pickup' : 'order_completed_delivery';
  }
  return eventType;
}

export interface TemplateValidationResult {
  valid: boolean;
  invalidVariables: string[];
  error: string | null;
}

const ALLOWED_VAR_SET = new Set<string>(ALLOWED_NOTIFICATION_VARIABLES);

export function validateNotificationTemplate(template: string): TemplateValidationResult {
  const trimmed = String(template ?? '').trim();
  if (!trimmed) {
    return { valid: false, invalidVariables: [], error: 'O texto da mensagem não pode ficar vazio.' };
  }
  if (trimmed.length > 1500) {
    return {
      valid: false,
      invalidVariables: [],
      error: 'A mensagem não pode ultrapassar 1.500 caracteres.',
    };
  }
  const invalid: string[] = [];
  const regex = /\{([^{}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(trimmed)) !== null) {
    const varName = match[1].trim();
    if (!ALLOWED_VAR_SET.has(varName)) {
      invalid.push(`{${varName}}`);
    }
  }
  if (invalid.length > 0) {
    const unique = Array.from(new Set(invalid));
    return {
      valid: false,
      invalidVariables: unique,
      error: `Variável não permitida: ${unique.join(', ')}.`,
    };
  }
  return { valid: true, invalidVariables: [], error: null };
}

export function validateOrderNotificationSettings(
  settings: OrderNotificationSettings
): { valid: boolean; errors: Partial<Record<OrderNotificationTemplateKey, string>> } {
  const errors: Partial<Record<OrderNotificationTemplateKey, string>> = {};
  const keys = Object.keys(DEFAULT_ORDER_NOTIFICATION_TEMPLATES) as OrderNotificationTemplateKey[];
  for (const key of keys) {
    const res = validateNotificationTemplate(settings.templates[key]);
    if (!res.valid && res.error) {
      errors[key] = res.error;
    }
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export interface RenderNotificationContext {
  customerName: string;
  orderNumber: number | string;
  deliveryType: OrderDeliveryType;
  statusLabel: string;
  storeName: string;
  storeAddress?: string | null;
}

export function renderOrderNotificationTemplate(
  template: string,
  ctx: RenderNotificationContext
): string {
  const cleanName = String(ctx.customerName ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim() || 'Cliente';
  const firstName = extractFirstName(cleanName);
  const storeName = String(ctx.storeName ?? '').trim() || 'Lanchonete Martins';
  const storeAddress = String(ctx.storeAddress ?? '').trim();
  const modalityLabel = ctx.deliveryType === 'pickup' ? 'Retirada no balcão' : 'Delivery';

  const replacements: Record<NotificationTemplateVariable, string> = {
    primeiro_nome: firstName,
    nome_cliente: cleanName,
    numero_pedido: String(ctx.orderNumber),
    nome_estabelecimento: storeName,
    endereco_estabelecimento: storeAddress,
    modalidade: modalityLabel,
    status_pedido: ctx.statusLabel,
  };

  // Se o endereço do estabelecimento estiver vazio, remove qualquer linha contendo {endereco_estabelecimento}
  const lines = String(template ?? '').replace(/\r\n/g, '\n').split('\n');
  const processedLines: string[] = [];

  for (const line of lines) {
    if (!storeAddress && line.includes('{endereco_estabelecimento}')) {
      continue;
    }
    const replaced = line.replace(/\{([a-z_]+)\}/g, (full, key: string) => {
      if (key in replacements) {
        return replacements[key as NotificationTemplateVariable];
      }
      return full;
    });
    processedLines.push(replaced);
  }

  return processedLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function evaluateNotificationEligibility(params: {
  eventType: OrderNotificationEventType;
  orderStatus: OrderStatus;
  orderDeliveryType: OrderDeliveryType;
  notificationCreatedAtMs: number;
  nowMs?: number;
}): { eligible: boolean; skipReason: string | null } {
  const nowMs = params.nowMs ?? Date.now();

  if (params.orderStatus === 'cancelled') {
    return { eligible: false, skipReason: 'order_cancelled' };
  }
  if (params.orderDeliveryType === 'delivery' && params.eventType === 'order_ready_for_pickup') {
    return { eligible: false, skipReason: 'modality_mismatch' };
  }
  if (params.orderDeliveryType === 'pickup' && params.eventType === 'order_dispatched') {
    return { eligible: false, skipReason: 'modality_mismatch' };
  }
  if (params.eventType === 'order_completed' && params.orderStatus !== 'delivered') {
    return { eligible: false, skipReason: 'order_not_delivered' };
  }
  if (
    ORDER_STATUS_STAGE_RANK[params.orderStatus] > ORDER_NOTIFICATION_EVENT_RANK[params.eventType]
  ) {
    return { eligible: false, skipReason: 'superseded_by_newer_status' };
  }

  const maxAgeMs =
    params.eventType === 'order_completed' ? 6 * 60 * 60 * 1000 : 2 * 60 * 60 * 1000;
  if (nowMs - params.notificationCreatedAtMs > maxAgeMs) {
    return { eligible: false, skipReason: 'expired_stale_notification' };
  }

  return { eligible: true, skipReason: null };
}

export function getStatusLabelForEvent(
  eventType: OrderNotificationEventType,
  deliveryType: OrderDeliveryType
): string {
  switch (eventType) {
    case 'order_received':
      return 'Pedido recebido';
    case 'order_preparing':
      return 'Em preparação';
    case 'order_dispatched':
      return 'Saiu para entrega';
    case 'order_ready_for_pickup':
      return 'Pronto para retirada';
    case 'order_completed':
      return deliveryType === 'pickup' ? 'Pedido retirado' : 'Pedido entregue';
  }
}

export function getSkipReasonLabel(skipReason: string | null | undefined): string {
  switch (skipReason) {
    case 'disabled_by_settings':
      return 'Desativado nas configurações';
    case 'missing_phone':
      return 'Pedido sem telefone cadastrado';
    case 'invalid_phone':
      return 'Telefone WhatsApp inválido';
    case 'order_cancelled':
      return 'Pedido cancelado';
    case 'superseded_by_newer_status':
      return 'Pedido avançou para etapa seguinte';
    case 'expired_stale_notification':
      return 'Notificação expirada (evitou aviso atrasado)';
    case 'assistant_already_confirmed':
      return 'Confirmado pelo assistente';
    case 'kitchen_phone_blocked':
      return 'Telefone bloqueado (número da cozinha)';
    case 'modality_mismatch':
      return 'Etapa não aplicável à modalidade';
    default:
      return 'Ignorado pelo sistema';
  }
}

export interface OrderNotificationTimelineStep {
  eventType: OrderNotificationEventType;
  label: string;
  notification: OrderCustomerNotification | null;
}

export function getOrderNotificationTimeline(order: AdminOrder): OrderNotificationTimelineStep[] {
  const existingByType = new Map<OrderNotificationEventType, OrderCustomerNotification>();
  for (const n of order.notifications ?? []) {
    existingByType.set(n.eventType, n);
  }

  const events: OrderNotificationEventType[] =
    order.deliveryType === 'pickup'
      ? ['order_received', 'order_preparing', 'order_ready_for_pickup', 'order_completed']
      : ['order_received', 'order_preparing', 'order_dispatched', 'order_completed'];

  return events.map((eventType) => ({
    eventType,
    label: getStatusLabelForEvent(eventType, order.deliveryType),
    notification: existingByType.get(eventType) ?? null,
  }));
}
