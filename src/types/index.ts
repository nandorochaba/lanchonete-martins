export interface ProductOption {
  id: string;
  label: string;
  description?: string;
  price: number;
  available: boolean;
  sortOrder: number;
}

export interface ProductAddon {
  id: string;
  name: string;
  description?: string | null;
  price: number;
  image?: string | null;
  available: boolean;
  sortOrder: number;
  groupId: string;
  groupName: string;
}

export interface AddonGroup {
  id: string;
  name: string;
  minSelection: number;
  maxSelection: number | null;
  isRequired: boolean;
  sortOrder: number;
  addons: ProductAddon[];
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string;
  categoryId: string;
  subcategory?: string;
  /** Preço base fixo, ou menor preço de variação quando base_price é null */
  price: number;
  basePrice: number | null;
  image: string;
  imageFromBackend: boolean;
  available: boolean;
  featured: boolean;
  featuredOrder?: number;
  preparationTimeMinutes?: number | null;
  requiresOptionSelection: boolean;
  optionsGroupLabel: string;
  options: ProductOption[];
  addonGroups: AddonGroup[];
  sortOrder: number;
}

export interface Category {
  id: string;
  name: string;
  fullName: string;
  slug: string;
  description: string | null;
  image: string;
  imageFromBackend: boolean;
  sortOrder: number;
}

export interface CartItem {
  /** Chave determinística combinando productId + variantId + addons + observação */
  cartItemId: string;
  productId: string;
  productName: string;
  productSlug: string;
  productImage: string;
  categoryName: string;
  basePrice: number;
  selectedOption: ProductOption | null;
  selectedAddons: Array<ProductAddon & { quantity: number }>;
  notes: string;
  quantity: number;
  /** Estimativa visual de 1 unidade (o cálculo definitivo é feito pelo backend em POST /orders) */
  unitPrice: number;
  /** Estimativa visual unitPrice * quantity */
  subtotal: number;
}

export type FulfillmentMode = 'delivery' | 'pickup';

export interface CartTotals {
  itemsCount: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
}

export interface Cart {
  version: number;
  items: CartItem[];
  fulfillmentMode: FulfillmentMode;
  updatedAt: string;
}

export interface Customer {
  fullName: string;
  phone: string;
}

export interface DeliveryAddress {
  cep: string;
  street: string;
  number: string;
  neighborhood: string;
  complement: string;
  reference: string;
}

export type PaymentMethodId = 'pix' | 'cash' | string;

export interface PaymentMethodConfig {
  id: PaymentMethodId;
  label: string;
  description: string;
  enabled: boolean;
}

export interface BusinessHour {
  weekday: number;
  dayName: string;
  opensAt: string | null;
  closesAt: string | null;
  deliveryOpensAt: string | null;
  deliveryClosesAt: string | null;
  isClosed: boolean;
  notes: string | null;
}

export interface BusinessSettings {
  name: string;
  slogan: string | null;
  phone: string | null;
  whatsappNumber: string | null;
  whatsappDisplay: string | null;
  directGroupDispatch?: boolean;
  address: string | null;
  city: string | null;
  state: string | null;
  cityState: string | null;
  deliveryFee: number;
  minimumOrder: number;
  isOpen: boolean;
  deliveryOpenNow: boolean;
  pickupOpenNow: boolean;
  deliveryOpensAt: string | null;
  deliveryClosesAt: string | null;
  pickupOpensAt: string | null;
  pickupClosesAt: string | null;
  acceptsPickup: boolean;
  acceptsDelivery: boolean;
  paymentMethods: PaymentMethodConfig[];
  estimatedDeliveryMinutes: number | null;
  deliveryEtaMin: number | null;
  deliveryEtaMax: number | null;
  pickupEtaMin: number | null;
  deliveryNeighborhoods: string[];
  deliveryInstructions: string | null;
  instagramUrl: string | null;
  logoUrl: string;
  coverImageUrl: string;
  timezone: string;
  businessHours: BusinessHour[];
}

export interface CatalogSnapshot {
  settings: BusinessSettings;
  categories: Category[];
  products: Product[];
  generatedAt: string | null;
}

export interface CreateOrderItemPayload {
  product_id: string;
  variant_id?: string;
  quantity: number;
  notes: string;
  addons: Array<{
    addon_id: string;
    quantity: number;
  }>;
}

export interface CreateOrderPayload {
  customer_name: string;
  customer_phone: string;
  delivery_type: FulfillmentMode;
  delivery_address: string;
  address_complement: string;
  neighborhood: string;
  reference_point: string;
  payment_method: string;
  customer_notes: string;
  idempotency_key: string;
  items: CreateOrderItemPayload[];
}

export interface CreatedOrderResult {
  orderId: string;
  orderNumber: string | null;
  subtotal: number;
  deliveryFee: number;
  total: number;
  whatsappMessage: string;
  whatsappUrl: string;
  status: string;
  createdAt: string;
  dispatchMode?: 'group_direct' | 'whatsapp_redirect';
  kitchenDispatched?: boolean;
  kitchenGroupName?: string | null;
  dispatchWarning?: string | null;
  pixKey?: string | null;
  pixKeyType?: string | null;
}

export interface Order {
  id: string;
  orderNumber: string | null;
  createdAt: string;
  customer: Customer;
  fulfillmentMode: FulfillmentMode;
  address: DeliveryAddress | null;
  customerNotes: string;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  paymentMethodLabel: string | null;
  whatsappMessage: string;
  whatsappUrl: string;
  status: 'confirmed' | 'registered_pending_whatsapp';
}
