import type { Cart, CartItem, FulfillmentMode } from '../types';
import { roundMoney } from '../utils/currency';

const CART_STORAGE_KEY = 'lanchonete_martins_cart';
/** Versão 2: compatível com UUIDs reais do banco Supabase e quantidades de adicionais */
export const CURRENT_CART_VERSION = 2;

export function createEmptyCart(): Cart {
  return {
    version: CURRENT_CART_VERSION,
    items: [],
    fulfillmentMode: 'delivery',
    updatedAt: new Date().toISOString(),
  };
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidCartItem(item: unknown): item is CartItem {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.cartItemId === 'string' &&
    typeof candidate.productId === 'string' &&
    UUID_REGEX.test(candidate.productId) &&
    typeof candidate.productName === 'string' &&
    typeof candidate.productSlug === 'string' &&
    typeof candidate.productImage === 'string' &&
    typeof candidate.quantity === 'number' &&
    Number.isInteger(candidate.quantity) &&
    candidate.quantity > 0 &&
    typeof candidate.unitPrice === 'number' &&
    Number.isFinite(candidate.unitPrice) &&
    candidate.unitPrice >= 0 &&
    Array.isArray(candidate.selectedAddons)
  );
}

export function loadCartFromStorage(): Cart {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return createEmptyCart();

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return createEmptyCart();
    }

    const candidate = parsed as Record<string, unknown>;
    if (candidate.version !== CURRENT_CART_VERSION || !Array.isArray(candidate.items)) {
      window.localStorage.removeItem(CART_STORAGE_KEY);
      return createEmptyCart();
    }

    const sanitizedItems: CartItem[] = candidate.items
      .filter(isValidCartItem)
      .map((item) => ({
        ...item,
        notes: typeof item.notes === 'string' ? item.notes : '',
        categoryName: typeof item.categoryName === 'string' ? item.categoryName : '',
        selectedAddons: item.selectedAddons.map((addon) => ({
          ...addon,
          quantity: Math.max(1, Number(addon.quantity ?? 1)),
        })),
        subtotal: roundMoney(item.unitPrice * item.quantity),
      }));

    const mode: FulfillmentMode =
      candidate.fulfillmentMode === 'pickup' ? 'pickup' : 'delivery';

    return {
      version: CURRENT_CART_VERSION,
      items: sanitizedItems,
      fulfillmentMode: mode,
      updatedAt:
        typeof candidate.updatedAt === 'string'
          ? candidate.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    try {
      window.localStorage.removeItem(CART_STORAGE_KEY);
    } catch {
      // Storage indisponível
    }
    return createEmptyCart();
  }
}

export function saveCartToStorage(cart: Cart): void {
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  } catch {
    // Falha silenciosa se storage estiver indisponível
  }
}
