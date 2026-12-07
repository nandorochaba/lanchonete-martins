import type { Order } from '../types';
import { sanitizeWhatsAppUrl } from '../utils/urlSecurity';

const ORDERS_STORAGE_KEY = 'lanchonete_martins_local_orders_v2';
const SAVE_PREF_KEY = 'lanchonete_martins_save_history_pref_v1';
const MAX_STORED_ORDERS = 20;
/** Retenção local reduzida (7 dias) para minimizar exposição de dados em aparelhos compartilhados */
export const ORDER_HISTORY_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function isLocalOrderHistoryEnabled(): boolean {
  try {
    return window.localStorage.getItem(SAVE_PREF_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setLocalOrderHistoryEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SAVE_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // Ignora
  }
}

export function maskPhoneForStorage(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '';
  const tail = digits.slice(-4);
  return `(**) *****-${tail}`;
}

function buildPrivacySafeWhatsAppSummary(order: Order): string {
  const firstName = order.customer.fullName.trim().split(/\s+/)[0] || 'Cliente';
  const lines = [
    `*Pedido #${order.orderNumber ?? order.id.slice(0, 8)} | Lanchonete Martins*`,
    `Cliente: ${firstName}`,
    `Entrega: ${order.fulfillmentMode === 'delivery' ? 'Delivery' : 'Retirada no balcão'}`,
    '',
    '*Itens:*',
    ...order.items.map(
      (item) =>
        `${item.quantity}x ${item.productName}${
          item.selectedOption ? ` (${item.selectedOption.label})` : ''
        }`
    ),
    '',
    `Total: R$ ${order.total.toFixed(2).replace('.', ',')}`,
  ];
  return lines.join('\n');
}

function sanitizeOrderForStorage(order: Order): Order {
  const safeMessage =
    order.status === 'confirmed'
      ? `Olá! Gostaria de falar sobre o Pedido #${order.orderNumber ?? order.id.slice(0, 8)}.`
      : buildPrivacySafeWhatsAppSummary(order);
  const waBaseMatch = /^(https:\/\/wa\.me\/\d+)/i.exec(order.whatsappUrl);
  const safeWaUrl = waBaseMatch
    ? `${waBaseMatch[1]}?text=${encodeURIComponent(safeMessage)}`
    : sanitizeWhatsAppUrl(order.whatsappUrl.split('?')[0]) ?? '';

  return {
    ...order,
    items: order.items.map((item) => ({ ...item, notes: '' })),
    customer: {
      fullName: order.customer.fullName.trim().split(/\s+/)[0] || 'Cliente',
      phone: maskPhoneForStorage(order.customer.phone),
    },
    address: order.address
      ? {
          cep: '',
          street: '',
          number: '',
          neighborhood: order.address.neighborhood.trim(),
          complement: '',
          reference: '',
        }
      : null,
    customerNotes: '',
    whatsappMessage: safeMessage,
    whatsappUrl: safeWaUrl,
  };
}

function isOrderFresh(order: Order, nowMs: number): boolean {
  const ts = Date.parse(order.createdAt);
  if (!Number.isFinite(ts)) return false;
  return nowMs - ts <= ORDER_HISTORY_TTL_MS;
}

export function loadLocalOrders(): Order[] {
  try {
    const raw = window.localStorage.getItem(ORDERS_STORAGE_KEY);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const nowMs = Date.now();
    const valid = parsed.filter(
      (entry): entry is Order =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        typeof (entry as Order).id === 'string' &&
        typeof (entry as Order).whatsappUrl === 'string' &&
        Array.isArray((entry as Order).items) &&
        (entry as Order).items.length > 0 &&
        isOrderFresh(entry as Order, nowMs)
    );

    if (valid.length !== parsed.length) {
      if (valid.length === 0) {
        window.localStorage.removeItem(ORDERS_STORAGE_KEY);
      } else {
        window.localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(valid));
      }
    }

    return valid;
  } catch {
    return [];
  }
}

export function saveLocalOrder(order: Order): Order[] {
  const current = loadLocalOrders();
  const sanitized = sanitizeOrderForStorage(order);
  const updated = [sanitized, ...current.filter((o) => o.id !== order.id)].slice(
    0,
    MAX_STORED_ORDERS
  );
  try {
    window.localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignora
  }
  return updated;
}

export function clearLocalOrders(): void {
  try {
    window.localStorage.removeItem(ORDERS_STORAGE_KEY);
  } catch {
    // Ignora
  }
}
