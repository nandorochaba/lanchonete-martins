import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  createEmptyCart,
  loadCartFromStorage,
  saveCartToStorage,
} from '../services/cartStorage';
import {
  clearLocalOrders,
  loadLocalOrders,
  saveLocalOrder,
} from '../services/orderHistoryService';
import type {
  Cart,
  CartItem,
  CartTotals,
  FulfillmentMode,
  Order,
  Product,
  ProductAddon,
  ProductOption,
} from '../types';
import { roundMoney } from '../utils/currency';
import {
  buildCartItemId,
  calculateCartTotals,
  calculateUnitPrice,
  getAvailableAddonGroups,
  getAvailableOptions,
} from '../utils/pricing';
import { useCatalog } from './CatalogContext';

export interface AddToCartPayload {
  product: Product;
  categoryName: string;
  selectedOption: ProductOption | null;
  selectedAddons: Array<ProductAddon & { quantity: number }>;
  quantity: number;
  notes: string;
  replacingCartItemId?: string;
}

interface CartContextValue {
  cart: Cart;
  totals: CartTotals;
  isCartOpen: boolean;
  editingCartItem: CartItem | null;
  badgePulseKey: number;
  localOrders: Order[];
  openCart: () => void;
  closeCart: () => void;
  startEditingItem: (item: CartItem) => void;
  clearEditingItem: () => void;
  addItem: (payload: AddToCartPayload) => void;
  updateQuantity: (cartItemId: string, nextQuantity: number) => void;
  removeItem: (cartItemId: string) => void;
  clearCart: () => void;
  setFulfillmentMode: (mode: FulfillmentMode) => void;
  recordRegisteredOrder: (order: Order) => void;
  clearOrderHistory: () => void;
  reorderFromHistory: (order: Order) => number;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
  const { settings, products, hasLoaded, getCategoryById } = useCatalog();
  const [cart, setCart] = useState<Cart>(() => loadCartFromStorage());
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [editingCartItem, setEditingCartItem] = useState<CartItem | null>(null);
  const [badgePulseKey, setBadgePulseKey] = useState(0);
  const [localOrders, setLocalOrders] = useState<Order[]>(() => loadLocalOrders());

  useEffect(() => {
    saveCartToStorage(cart);
  }, [cart]);

  // Reconcilia itens do carrinho com os dados ao vivo do Supabase (preços, disponibilidade e modalidade)
  useEffect(() => {
    if (!hasLoaded || products.length === 0) return;

    setCart((prev) => {
      const canDeliverNow = settings.acceptsDelivery && settings.deliveryOpenNow;
      let nextMode: FulfillmentMode = prev.fulfillmentMode;
      if (nextMode === 'delivery' && !canDeliverNow && settings.acceptsPickup) {
        nextMode = 'pickup';
      } else if (nextMode === 'pickup' && !settings.acceptsPickup && canDeliverNow) {
        nextMode = 'delivery';
      }

      if (prev.items.length === 0) {
        if (nextMode === prev.fulfillmentMode) return prev;
        return { ...prev, fulfillmentMode: nextMode, updatedAt: new Date().toISOString() };
      }

      const productById = new Map(products.map((p) => [p.id, p]));
      const reconciledItems: CartItem[] = [];

      for (const item of prev.items) {
        const liveProduct = productById.get(item.productId);
        if (!liveProduct || !liveProduct.available) continue;

        const liveOptions = getAvailableOptions(liveProduct);
        let liveOption: ProductOption | null = null;

        if (liveProduct.requiresOptionSelection) {
          liveOption =
            liveOptions.find((opt) => opt.id === item.selectedOption?.id) ?? null;
          if (!liveOption) continue;
        }

        const liveGroups = getAvailableAddonGroups(liveProduct);
        const liveAddonMap = new Map(
          liveGroups
            .flatMap((g) => g.addons)
            .map((addon) => [addon.id, addon])
        );
        const groupLimitById = new Map(
          liveGroups.map((g) => [g.id, g.maxSelection])
        );
        const groupCounts = new Map<string, number>();

        const liveAddons = item.selectedAddons
          .map((savedAddon) => {
            const match = liveAddonMap.get(savedAddon.id);
            if (!match) return null;
            const limit = groupLimitById.get(match.groupId) ?? null;
            const currentCount = groupCounts.get(match.groupId) ?? 0;
            if (limit !== null && currentCount >= limit) return null;
            groupCounts.set(match.groupId, currentCount + 1);
            return { ...match, quantity: Math.max(1, savedAddon.quantity || 1) };
          })
          .filter((a): a is ProductAddon & { quantity: number } => a !== null);

        const safeQty = Math.min(30, Math.max(1, Math.floor(item.quantity)));
        const unitPrice = calculateUnitPrice(liveProduct, liveOption, liveAddons);
        reconciledItems.push({
          ...item,
          productName: liveProduct.name,
          productSlug: liveProduct.slug,
          productImage: liveProduct.image,
          categoryName: getCategoryById(liveProduct.categoryId)?.name ?? item.categoryName,
          basePrice: liveOption ? liveOption.price : liveProduct.price,
          selectedOption: liveOption,
          selectedAddons: liveAddons,
          quantity: safeQty,
          unitPrice,
          subtotal: roundMoney(unitPrice * safeQty),
        });
      }

      return {
        ...prev,
        items: reconciledItems,
        fulfillmentMode: nextMode,
        updatedAt: new Date().toISOString(),
      };
    });
  }, [hasLoaded, products, settings.acceptsDelivery, settings.acceptsPickup, getCategoryById]);

  const openCart = useCallback(() => setIsCartOpen(true), []);
  const closeCart = useCallback(() => setIsCartOpen(false), []);
  const startEditingItem = useCallback((item: CartItem) => {
    setEditingCartItem(item);
    setIsCartOpen(false);
  }, []);
  const clearEditingItem = useCallback(() => setEditingCartItem(null), []);

  const addItem = useCallback((payload: AddToCartPayload) => {
    const {
      product,
      categoryName,
      selectedOption,
      selectedAddons,
      quantity,
      notes,
      replacingCartItemId,
    } = payload;

    if (!product.available) return;
    if (product.requiresOptionSelection && !selectedOption) return;

    const safeQuantity = Math.min(30, Math.max(1, Math.floor(quantity)));
    const normalizedAddons = selectedAddons
      .map((addon) => ({ ...addon, quantity: Math.max(1, addon.quantity || 1) }))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const unitPrice = calculateUnitPrice(product, selectedOption, normalizedAddons);
    const trimmedNotes = notes.trim();
    const newCartItemId = buildCartItemId(
      product.id,
      selectedOption?.id ?? null,
      normalizedAddons,
      trimmedNotes
    );

    setCart((prev) => {
      const baseItems = replacingCartItemId
        ? prev.items.filter((item) => item.cartItemId !== replacingCartItemId)
        : prev.items;

      const existingIndex = baseItems.findIndex(
        (item) => item.cartItemId === newCartItemId
      );

      let nextItems: CartItem[];

      if (existingIndex >= 0) {
        nextItems = baseItems.map((item, idx) => {
          if (idx !== existingIndex) return item;
          const nextQty = Math.min(30, item.quantity + safeQuantity);
          return {
            ...item,
            quantity: nextQty,
            subtotal: roundMoney(item.unitPrice * nextQty),
          };
        });
      } else {
        const createdItem: CartItem = {
          cartItemId: newCartItemId,
          productId: product.id,
          productName: product.name,
          productSlug: product.slug,
          productImage: product.image,
          categoryName,
          basePrice: selectedOption ? selectedOption.price : product.price,
          selectedOption,
          selectedAddons: normalizedAddons,
          notes: trimmedNotes,
          quantity: safeQuantity,
          unitPrice,
          subtotal: roundMoney(unitPrice * safeQuantity),
        };
        nextItems = [...baseItems, createdItem];
      }

      return {
        ...prev,
        items: nextItems,
        updatedAt: new Date().toISOString(),
      };
    });

    setBadgePulseKey((prev) => prev + 1);
  }, []);

  const updateQuantity = useCallback((cartItemId: string, nextQuantity: number) => {
    setCart((prev) => {
      if (nextQuantity <= 0) {
        return {
          ...prev,
          items: prev.items.filter((item) => item.cartItemId !== cartItemId),
          updatedAt: new Date().toISOString(),
        };
      }

      const safeQty = Math.min(30, Math.floor(nextQuantity));
      return {
        ...prev,
        items: prev.items.map((item) =>
          item.cartItemId === cartItemId
            ? {
                ...item,
                quantity: safeQty,
                subtotal: roundMoney(item.unitPrice * safeQty),
              }
            : item
        ),
        updatedAt: new Date().toISOString(),
      };
    });
    setBadgePulseKey((prev) => prev + 1);
  }, []);

  const removeItem = useCallback((cartItemId: string) => {
    setCart((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.cartItemId !== cartItemId),
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const clearCart = useCallback(() => {
    setCart((prev) => ({
      ...createEmptyCart(),
      fulfillmentMode: prev.fulfillmentMode,
    }));
  }, []);

  const setFulfillmentMode = useCallback(
    (mode: FulfillmentMode) => {
      if (mode === 'pickup' && !settings.acceptsPickup) return;
      if (mode === 'delivery' && (!settings.acceptsDelivery || (hasLoaded && !settings.deliveryOpenNow))) {
        return;
      }
      setCart((prev) => ({
        ...prev,
        fulfillmentMode: mode,
        updatedAt: new Date().toISOString(),
      }));
    },
    [settings.acceptsPickup, settings.acceptsDelivery, settings.deliveryOpenNow, hasLoaded]
  );

  const recordRegisteredOrder = useCallback((order: Order) => {
    const updated = saveLocalOrder(order);
    setLocalOrders(updated);
  }, []);

  const clearOrderHistory = useCallback(() => {
    clearLocalOrders();
    setLocalOrders([]);
  }, []);

  const reorderFromHistory = useCallback(
    (order: Order) => {
      const availableMap = new Map(
        products.filter((p) => p.available).map((p) => [p.id, p])
      );
      const validItems = order.items
        .filter((item) => availableMap.has(item.productId))
        .map((item) => ({
          ...item,
          subtotal: roundMoney(item.unitPrice * item.quantity),
        }));

      if (validItems.length === 0) return 0;

      setCart((prev) => ({
        ...prev,
        items: validItems,
        fulfillmentMode: order.fulfillmentMode,
        updatedAt: new Date().toISOString(),
      }));
      setBadgePulseKey((prev) => prev + 1);
      setIsCartOpen(true);
      return validItems.length;
    },
    [products]
  );

  const totals = useMemo(
    () => calculateCartTotals(cart.items, cart.fulfillmentMode, settings),
    [cart.items, cart.fulfillmentMode, settings]
  );

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      totals,
      isCartOpen,
      editingCartItem,
      badgePulseKey,
      localOrders,
      openCart,
      closeCart,
      startEditingItem,
      clearEditingItem,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      setFulfillmentMode,
      recordRegisteredOrder,
      clearOrderHistory,
      reorderFromHistory,
    }),
    [
      cart,
      totals,
      isCartOpen,
      editingCartItem,
      badgePulseKey,
      localOrders,
      openCart,
      closeCart,
      startEditingItem,
      clearEditingItem,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      setFulfillmentMode,
      recordRegisteredOrder,
      clearOrderHistory,
      reorderFromHistory,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart deve ser utilizado dentro de CartProvider.');
  }
  return ctx;
}
