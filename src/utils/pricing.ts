import type {
  AddonGroup,
  BusinessSettings,
  CartItem,
  CartTotals,
  FulfillmentMode,
  Product,
  ProductAddon,
  ProductOption,
} from '../types';
import { roundMoney } from './currency';

export function getAvailableOptions(product: Product): ProductOption[] {
  if (!product.options?.length) return [];
  return product.options.filter((opt) => opt.available).sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getAvailableAddonGroups(product: Product): AddonGroup[] {
  if (!product.addonGroups?.length) return [];
  return product.addonGroups
    .map((group) => ({
      ...group,
      addons: group.addons.filter((addon) => addon.available).sort((a, b) => a.sortOrder - b.sortOrder),
    }))
    .filter((group) => group.addons.length > 0)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getProductStartingPrice(product: Product): number {
  const options = getAvailableOptions(product);
  if (options.length > 0) {
    return Math.min(...options.map((opt) => opt.price));
  }
  return product.price;
}

export function calculateUnitPrice(
  product: Product,
  selectedOption: ProductOption | null,
  selectedAddons: Array<ProductAddon & { quantity?: number }>
): number {
  const base = selectedOption ? selectedOption.price : product.price;
  const addonsSum = selectedAddons.reduce(
    (sum, addon) => sum + addon.price * Math.max(1, addon.quantity ?? 1),
    0
  );
  return roundMoney(base + addonsSum);
}

export function validateAddonGroupSelections(
  groups: AddonGroup[],
  selectedAddonIds: string[]
): { valid: boolean; missingGroups: AddonGroup[] } {
  const selectedSet = new Set(selectedAddonIds);
  const missingGroups: AddonGroup[] = [];

  for (const group of groups) {
    const countInGroup = group.addons.filter((addon) => selectedSet.has(addon.id)).length;
    const minRequired = group.isRequired ? Math.max(1, group.minSelection) : group.minSelection;
    if (countInGroup < minRequired) {
      missingGroups.push(group);
    }
  }

  return {
    valid: missingGroups.length === 0,
    missingGroups,
  };
}

export function buildCartItemId(
  productId: string,
  selectedOptionId: string | null,
  selectedAddons: Array<{ id: string; quantity?: number }>,
  notes: string
): string {
  const sortedAddons = [...selectedAddons]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((a) => `${a.id}:${a.quantity ?? 1}`)
    .join(',');
  const normalizedNotes = notes.trim().toLowerCase().replace(/\s+/g, ' ');
  return `${productId}::${selectedOptionId ?? 'fixed'}::${sortedAddons}::${normalizedNotes}`;
}

/**
 * Cálculo visual local do subtotal, entrega e total no carrinho.
 * Na confirmação do pedido, o backend (POST /orders) realiza o cálculo definitivo
 * consultando os preços diretamente no banco de dados.
 */
export function calculateCartTotals(
  items: CartItem[],
  fulfillmentMode: FulfillmentMode,
  settings: BusinessSettings | null
): CartTotals {
  const itemsCount = items.reduce((acc, item) => acc + Math.max(0, item.quantity), 0);
  const subtotal = roundMoney(
    items.reduce((acc, item) => acc + roundMoney(item.unitPrice * Math.max(0, item.quantity)), 0)
  );

  const shouldChargeDelivery = itemsCount > 0 && fulfillmentMode === 'delivery';
  const deliveryFee = shouldChargeDelivery ? roundMoney(settings?.deliveryFee ?? 0) : 0;
  const total = roundMoney(subtotal + deliveryFee);

  return {
    itemsCount,
    subtotal,
    deliveryFee,
    total,
  };
}
