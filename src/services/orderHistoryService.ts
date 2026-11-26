import type { Order } from '../types';

const ORDERS_STORAGE_KEY = 'lanchonete_martins_local_orders_v2';
const MAX_STORED_ORDERS = 20;

export function loadLocalOrders(): Order[] {
  try {
    const raw = window.localStorage.getItem(ORDERS_STORAGE_KEY);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (entry): entry is Order =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        typeof (entry as Order).id === 'string' &&
        typeof (entry as Order).whatsappUrl === 'string' &&
        Array.isArray((entry as Order).items) &&
        (entry as Order).items.length > 0
    );
  } catch {
    return [];
  }
}

export function saveLocalOrder(order: Order): Order[] {
  const current = loadLocalOrders();
  const updated = [order, ...current.filter((o) => o.id !== order.id)].slice(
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
