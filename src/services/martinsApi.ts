import type { CreateOrderPayload, CreatedOrderResult } from '../types';
import { assertEdgeFunctionUrl, resolveEdgeFunctionUrl } from '../utils/supabaseUrls';

export const API_BASE_URL = resolveEdgeFunctionUrl(
  import.meta.env.VITE_API_BASE_URL as string | undefined,
  'martins-api'
);

// ============================================================================
// DTOs brutos retornados pela Edge Function `martins-api` (Supabase)
// ============================================================================

export interface ApiRestaurant {
  name: string;
  slogan: string | null;
  phone: string | null;
  whatsapp_phone: string | null;
  direct_group_dispatch?: boolean;
  address: string | null;
  city: string | null;
  state: string | null;
  delivery_fee: number | null;
  minimum_order: number | null;
  is_open: boolean;
  manual_is_open?: boolean;
  within_business_hours?: boolean;
  within_delivery_hours?: boolean;
  within_pickup_hours?: boolean;
  delivery_open_now?: boolean;
  pickup_open_now?: boolean;
  delivery_opens_at?: string | null;
  delivery_closes_at?: string | null;
  pickup_opens_at?: string | null;
  pickup_closes_at?: string | null;
  accepts_pickup: boolean;
  accepts_delivery: boolean;
  payment_methods: string[] | null;
  estimated_delivery_minutes: number | null;
  logo_path: string | null;
  cover_image_path: string | null;
  instagram_url: string | null;
  delivery_neighborhoods: string[] | null;
  delivery_eta_min: number | null;
  delivery_eta_max: number | null;
  pickup_eta_min: number | null;
  timezone: string | null;
  delivery_instructions: string | null;
  logo_url: string | null;
  cover_image_url: string | null;
}

export interface ApiBusinessHour {
  weekday: number;
  opens_at: string | null;
  closes_at: string | null;
  delivery_opens_at: string | null;
  delivery_closes_at: string | null;
  is_closed: boolean;
  notes: string | null;
}

export interface ApiCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image_path: string | null;
  display_order: number;
  image_url: string | null;
}

export interface ApiVariant {
  id: string;
  product_id: string;
  name: string;
  price: number;
  is_available: boolean;
  display_order: number;
}

export interface ApiAddon {
  id: string;
  name: string;
  description: string | null;
  price: number;
  image_path: string | null;
  is_available: boolean;
  display_order: number;
  image_url: string | null;
}

export interface ApiAddonGroup {
  id: string;
  product_id: string;
  name: string;
  min_selection: number | null;
  max_selection: number | null;
  is_required: boolean | null;
  display_order: number;
  addons: ApiAddon[];
}

export interface ApiProduct {
  id: string;
  category_id: string;
  name: string;
  slug: string;
  description: string | null;
  base_price: number | null;
  image_path: string | null;
  is_available: boolean;
  display_order: number;
  preparation_time_minutes: number | null;
  image_url: string | null;
  variants: ApiVariant[];
  addon_groups: ApiAddonGroup[];
}

export interface ApiCatalogResponse {
  restaurant: ApiRestaurant;
  business_hours: ApiBusinessHour[];
  categories: ApiCategory[];
  products: ApiProduct[];
  generated_at?: string;
}

export interface ApiHealthResponse {
  ok: boolean;
  service: string;
}

export class MartinsApiError extends Error {
  readonly status: number;
  readonly isStoreClosed: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'MartinsApiError';
    this.status = status;
    this.isStoreClosed = status === 409 || /fechada/i.test(message);
  }
}

// ============================================================================
// Cache leve + deduplicação de requisições em andamento ao /catalog
// ============================================================================

const CATALOG_CACHE_TTL_MS = 60_000;
let cachedCatalog: { data: ApiCatalogResponse; fetchedAt: number } | null = null;
let inflightCatalogPromise: Promise<ApiCatalogResponse> | null = null;

async function parseErrorResponse(response: Response): Promise<MartinsApiError> {
  let message = `Erro na comunicação com o servidor (HTTP ${response.status}).`;

  try {
    const body = (await response.json()) as Record<string, unknown>;
    if (typeof body.error === 'string' && body.error.trim()) {
      message = body.error.trim();
    } else if (typeof body.message === 'string' && body.message.trim()) {
      message = body.message.trim();
    }
  } catch {
    // Corpo não-JSON
  }

  return new MartinsApiError(message, response.status);
}

async function requestJson<T>(
  endpoint: string,
  init: RequestInit = {},
  timeoutMs = 15_000
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const baseUrl = assertEdgeFunctionUrl(API_BASE_URL, 'VITE_API_BASE_URL');
    const response = await fetch(`${baseUrl}${endpoint}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw await parseErrorResponse(response);
    }

    return (await response.json()) as T;
  } catch (err) {
    if (err instanceof MartinsApiError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new MartinsApiError(
        'Tempo limite excedido ao conectar com o servidor. Verifique sua conexão e tente novamente.',
        408
      );
    }
    throw new MartinsApiError(
      'Não foi possível conectar ao servidor da Lanchonete Martins. Verifique sua internet e tente novamente.',
      0
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function fetchApiHealth(): Promise<ApiHealthResponse> {
  return requestJson<ApiHealthResponse>('/health', { method: 'GET' }, 8_000);
}

export async function fetchApiCatalog(options?: {
  forceRefresh?: boolean;
}): Promise<ApiCatalogResponse> {
  const forceRefresh = Boolean(options?.forceRefresh);
  const now = Date.now();

  if (
    !forceRefresh &&
    cachedCatalog &&
    now - cachedCatalog.fetchedAt < CATALOG_CACHE_TTL_MS
  ) {
    return cachedCatalog.data;
  }

  if (!forceRefresh && inflightCatalogPromise) {
    return inflightCatalogPromise;
  }

  const promise = requestJson<ApiCatalogResponse>('/catalog', { method: 'GET' })
    .then((data) => {
      cachedCatalog = { data, fetchedAt: Date.now() };
      return data;
    })
    .finally(() => {
      if (inflightCatalogPromise === promise) {
        inflightCatalogPromise = null;
      }
    });

  inflightCatalogPromise = promise;
  return promise;
}

export function invalidateCatalogCache(): void {
  cachedCatalog = null;
}

function readNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && !Number.isNaN(Number(value))) {
    return Number(value);
  }
  return fallback;
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/**
 * Envia o pedido ao backend transacional (`POST /orders`).
 * O backend valida estoque/disponibilidade, consulta os preços oficiais no PostgreSQL,
 * persiste o pedido e retorna o resumo definitivo + `whatsapp_url`.
 */
export async function submitOrderToApi(
  payload: CreateOrderPayload
): Promise<CreatedOrderResult> {
  const raw = await requestJson<Record<string, unknown>>('/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  const nestedOrder =
    raw.order && typeof raw.order === 'object'
      ? (raw.order as Record<string, unknown>)
      : raw;

  const orderId =
    readString(nestedOrder.id) ??
    readString(raw.order_id) ??
    readString(raw.id) ??
    `LM-${Date.now().toString(36).toUpperCase()}`;

  const orderNumber =
    readString(nestedOrder.order_number) ??
    readString(nestedOrder.code) ??
    readString(raw.order_number) ??
    readString(raw.code) ??
    (typeof nestedOrder.order_number === 'number'
      ? String(nestedOrder.order_number)
      : null);

  const subtotal = readNumber(
    nestedOrder.subtotal ?? raw.subtotal ?? nestedOrder.items_subtotal,
    0
  );
  const deliveryFee = readNumber(
    nestedOrder.delivery_fee ?? raw.delivery_fee,
    0
  );
  const total = readNumber(
    nestedOrder.total ?? raw.total ?? nestedOrder.total_amount,
    subtotal + deliveryFee
  );

  const whatsappUrl =
    readString(raw.whatsapp_url) ?? readString(nestedOrder.whatsapp_url) ?? '';

  const whatsappMessage =
    readString(raw.whatsapp_message) ??
    readString(nestedOrder.whatsapp_message) ??
    readString(raw.message) ??
    '';

  const status =
    readString(nestedOrder.status) ?? readString(raw.status) ?? 'pending';

  const createdAt =
    readString(nestedOrder.created_at) ??
    readString(raw.created_at) ??
    new Date().toISOString();

  const dispatchModeRaw = readString(raw.dispatch_mode);
  const dispatchMode: 'group_direct' | 'whatsapp_redirect' =
    dispatchModeRaw === 'group_direct' ? 'group_direct' : 'whatsapp_redirect';

  const kitchenDispatched =
    typeof raw.kitchen_dispatched === 'boolean' ? raw.kitchen_dispatched : undefined;
  const kitchenGroupName = readString(raw.kitchen_group_name);
  const dispatchWarning = readString(raw.dispatch_warning);
  const pixKey = readString(raw.pix_key);
  const pixKeyType = readString(raw.pix_key_type);

  if (!whatsappUrl && dispatchMode !== 'group_direct') {
    throw new MartinsApiError(
      'O pedido foi processado, mas o link do WhatsApp não foi retornado pelo servidor.',
      502
    );
  }

  return {
    orderId,
    orderNumber,
    subtotal,
    deliveryFee,
    total,
    whatsappMessage,
    whatsappUrl,
    status,
    createdAt,
    dispatchMode,
    kitchenDispatched,
    kitchenGroupName,
    dispatchWarning,
    pixKey,
    pixKeyType,
  };
}
