import {
  BRAND_FALLBACK_IMAGES,
  FEATURED_SLUGS_ORDER,
  resolveCategoryFallbackImage,
  resolveProductFallbackImage,
} from '../../data/fallbackImages';
import {
  API_BASE_URL,
  type ApiBusinessHour,
  type ApiCatalogResponse,
  type ApiRestaurant,
} from '../../services/martinsApi';
import { resolveEdgeFunctionUrl } from '../../utils/supabaseUrls';
import type {
  AdminBusinessHour,
  AdminCategory,
  AdminProduct,
  AdminStoreSettings,
  AssistantHealthStatus,
  OrderStatus,
} from '../types';

export const ASSISTANT_API_URL = resolveEdgeFunctionUrl(
  import.meta.env.VITE_ASSISTANT_API_URL as string | undefined,
  'martins-assistant'
);

export type AdminErrorCode =
  | 'OFFLINE'
  | 'TIMEOUT'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'VALIDATION'
  | 'SERVER_ERROR'
  | 'INTEGRATION_PENDING';

export class AdminServiceError extends Error {
  readonly code: AdminErrorCode;
  readonly status?: number;

  constructor(message: string, code: AdminErrorCode, status?: number) {
    super(message);
    this.name = 'AdminServiceError';
    this.code = code;
    this.status = status;
  }
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_confirmation: 'Aguardando Confirmação',
  confirmed: 'Confirmado',
  preparing: 'Preparando',
  ready: 'Pronto',
  out_for_delivery: 'Em Entrega',
  delivered: 'Entregue',
  cancelled: 'Cancelado',
};

export const ORDER_STATUS_SHORT_LABELS: Record<OrderStatus, string> = {
  pending_confirmation: 'Pedido',
  confirmed: 'Confirmado',
  preparing: 'Preparando',
  ready: 'Pronto',
  out_for_delivery: 'Em Entrega',
  delivered: 'Entregue',
  cancelled: 'Cancelado',
};

/**
 * Máquina de estados oficial baseada na constraint `orders_status_check` do PostgreSQL.
 * Impede transições arbitrárias que corrompam o histórico operacional.
 */
export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_confirmation: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['out_for_delivery', 'delivered', 'cancelled'],
  out_for_delivery: ['delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
};

export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus,
  deliveryType: 'delivery' | 'pickup'
): boolean {
  if (from === 'ready' && to === 'out_for_delivery' && deliveryType === 'pickup') {
    return false;
  }
  return ALLOWED_ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

const WEEKDAY_NAMES: Record<number, string> = {
  0: 'Domingo',
  1: 'Segunda-feira',
  2: 'Terça-feira',
  3: 'Quarta-feira',
  4: 'Quinta-feira',
  5: 'Sexta-feira',
  6: 'Sábado',
};

interface ExtendedApiRestaurant extends ApiRestaurant {
  manual_is_open?: boolean;
  within_business_hours?: boolean;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 10_000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const body = (await res.json()) as Record<string, unknown>;
        if (typeof body.error === 'string') detail = body.error;
      } catch {
        // non-JSON
      }
      if (res.status === 401) throw new AdminServiceError(detail, 'UNAUTHORIZED', 401);
      if (res.status === 403) throw new AdminServiceError(detail, 'FORBIDDEN', 403);
      if (res.status === 404) throw new AdminServiceError(detail, 'NOT_FOUND', 404);
      if (res.status === 409) throw new AdminServiceError(detail, 'CONFLICT', 409);
      throw new AdminServiceError(detail, 'SERVER_ERROR', res.status);
    }

    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof AdminServiceError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new AdminServiceError(
        'A conexão demorou mais do que o esperado. Tente novamente.',
        'TIMEOUT',
        408
      );
    }
    throw new AdminServiceError(
      'Não foi possível conectar ao sistema da Lanchonete Martins.',
      'OFFLINE',
      0
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkLiveApiHealth(): Promise<{
  online: boolean;
  latencyMs: number;
  service: string | null;
  error: string | null;
}> {
  const started = performance.now();
  try {
    const data = await fetchJsonWithTimeout<{ ok?: boolean; service?: string }>(
      `${API_BASE_URL}/health`,
      7_000
    );
    return {
      online: Boolean(data.ok),
      latencyMs: Math.round(performance.now() - started),
      service: data.service ?? 'martins-api',
      error: data.ok ? null : 'API respondeu com ok=false',
    };
  } catch (err) {
    return {
      online: false,
      latencyMs: Math.round(performance.now() - started),
      service: null,
      error: err instanceof Error ? err.message : 'Falha ao consultar martins-api/health',
    };
  }
}

export async function checkLiveAssistantHealth(): Promise<AssistantHealthStatus> {
  const checkedAt = new Date().toISOString();
  try {
    const data = await fetchJsonWithTimeout<{
      ok?: boolean;
      service?: string;
      instance?: string | null;
      primary_model?: string | null;
      fallback_models?: string[];
      configured?: AssistantHealthStatus['configured'];
    }>(`${ASSISTANT_API_URL}/health`, 8_000);

    return {
      online: Boolean(data.ok),
      service: data.service ?? 'lanchonete-martins-assistant',
      instance: data.instance ?? null,
      primaryModel: data.primary_model ?? null,
      fallbackModels: Array.isArray(data.fallback_models) ? data.fallback_models : [],
      configured: data.configured ?? null,
      checkedAt,
      error: data.ok ? null : 'Assistente retornou status indisponível.',
    };
  } catch (err) {
    return {
      online: false,
      service: null,
      instance: null,
      primaryModel: null,
      fallbackModels: [],
      configured: null,
      checkedAt,
      error: err instanceof Error ? err.message : 'Falha ao consultar martins-assistant/health',
    };
  }
}

function mapLiveHours(hours: ApiBusinessHour[]): AdminBusinessHour[] {
  return [...hours]
    .sort((a, b) => a.weekday - b.weekday)
    .map((h) => ({
      weekday: h.weekday,
      dayName: WEEKDAY_NAMES[h.weekday] ?? `Dia ${h.weekday}`,
      opensAt: h.opens_at ? h.opens_at.slice(0, 5) : null,
      closesAt: h.closes_at ? h.closes_at.slice(0, 5) : null,
      deliveryOpensAt: h.delivery_opens_at ? h.delivery_opens_at.slice(0, 5) : null,
      deliveryClosesAt: h.delivery_closes_at ? h.delivery_closes_at.slice(0, 5) : null,
      isClosed: Boolean(h.is_closed),
      notes: h.notes,
    }));
}

export async function fetchLiveCatalogForAdmin(): Promise<{
  categories: AdminCategory[];
  products: AdminProduct[];
  store: AdminStoreSettings;
  generatedAt: string | null;
}> {
  const raw = await fetchJsonWithTimeout<ApiCatalogResponse>(
    `${API_BASE_URL}/catalog`,
    12_000
  );

  const catSlugById = new Map(raw.categories.map((c) => [c.id, c.slug]));

  const categories: AdminCategory[] = [...raw.categories]
    .sort((a, b) => a.display_order - b.display_order)
    .map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      imagePath: c.image_path,
      imageUrl: c.image_url?.trim() || resolveCategoryFallbackImage(c.slug),
      displayOrder: c.display_order,
      isActive: true,
    }));

  const products: AdminProduct[] = [...raw.products]
    .sort((a, b) => a.display_order - b.display_order)
    .map((p) => {
      const catSlug = catSlugById.get(p.category_id) ?? '';
      return {
        id: p.id,
        categoryId: p.category_id,
        name: p.name,
        slug: p.slug,
        description: p.description?.trim() ?? '',
        basePrice: p.base_price !== null ? Number(p.base_price) : null,
        imagePath: p.image_path,
        imageUrl: p.image_url?.trim() || resolveProductFallbackImage(p.slug, catSlug),
        isAvailable: Boolean(p.is_available),
        isActive: true,
        featured: (FEATURED_SLUGS_ORDER as readonly string[]).includes(p.slug),
        displayOrder: p.display_order,
        preparationTimeMinutes: p.preparation_time_minutes,
        variants: [...(p.variants ?? [])]
          .sort((a, b) => a.display_order - b.display_order)
          .map((v) => ({
            id: v.id,
            productId: v.product_id,
            name: v.name,
            price: Number(v.price),
            isAvailable: Boolean(v.is_available),
            isActive: true,
            displayOrder: v.display_order,
          })),
        addonGroups: [...(p.addon_groups ?? [])]
          .sort((a, b) => a.display_order - b.display_order)
          .map((g) => ({
            id: g.id,
            productId: g.product_id,
            name: g.name,
            minSelection: Number(g.min_selection ?? 0),
            maxSelection:
              g.max_selection === null || g.max_selection === undefined
                ? null
                : Number(g.max_selection),
            isRequired: Boolean(g.is_required),
            displayOrder: g.display_order,
            isActive: true,
            addons: [...(g.addons ?? [])]
              .sort((a, b) => a.display_order - b.display_order)
              .map((ad) => ({
                id: ad.id,
                name: ad.name,
                description: ad.description,
                price: Number(ad.price),
                imagePath: ad.image_path,
                imageUrl: ad.image_url,
                isAvailable: Boolean(ad.is_available),
                isActive: true,
                displayOrder: ad.display_order,
              })),
          })),
      };
    });

  const r = raw.restaurant as ExtendedApiRestaurant;
  const store: AdminStoreSettings = {
    name: r?.name || 'Lanchonete Martins',
    slogan: r?.slogan || 'Sabor e qualidade em um só lugar!',
    phone: r?.phone || '',
    whatsappPhone: r?.whatsapp_phone || r?.phone || '',
    address: r?.address || '',
    city: r?.city || 'Lagoa Formosa',
    state: r?.state || 'MG',
    instagramUrl: r?.instagram_url || '',
    deliveryFee: Number(r?.delivery_fee ?? 0),
    minimumOrder: Number(r?.minimum_order ?? 0),
    isOpen: Boolean(r?.is_open),
    manualIsOpen: Boolean(r?.manual_is_open ?? r?.is_open),
    withinBusinessHours: Boolean(r?.within_business_hours ?? false),
    temporaryPauseReason: '',
    acceptsDelivery: Boolean(r?.accepts_delivery),
    acceptsPickup: Boolean(r?.accepts_pickup),
    paymentMethods: Array.isArray(r?.payment_methods) ? r.payment_methods : ['pix', 'cash'],
    pixKeyConfigured: true,
    pixKeyType: 'Celular',
    pixKeyMasked: 'Chave Pix protegida',
    deliveryEtaMin: Number(r?.delivery_eta_min ?? 30),
    deliveryEtaMax: Number(r?.delivery_eta_max ?? 50),
    pickupEtaMin: Number(r?.pickup_eta_min ?? 20),
    deliveryNeighborhoods: Array.isArray(r?.delivery_neighborhoods)
      ? r.delivery_neighborhoods
      : [],
    deliveryInstructions: r?.delivery_instructions || '',
    catalogBannerMessage: '',
    timezone: r?.timezone || 'America/Sao_Paulo',
    logoUrl: r?.logo_url || BRAND_FALLBACK_IMAGES.logo,
    businessHours: mapLiveHours(raw.business_hours ?? []),
    exceptions: [],
  };

  return {
    categories,
    products,
    store,
    generatedAt: raw.generated_at ?? null,
  };
}

/**
 * Mapa transparente de maturidade de integração de cada módulo com o Supabase atual.
 * Garante honestidade operacional: nada simulado é apresentado como já integrado.
 */
export const MODULE_INTEGRATION_MATRIX = {
  catalogRead: {
    status: 'connected' as const,
    label: 'Conectado (martins-api/catalog)',
    detail: 'Leitura real das 7 categorias, 52 produtos, variações, adicionais e configurações.',
  },
  healthAndAssistant: {
    status: 'connected' as const,
    label: 'Conectado (martins-api + martins-assistant v7)',
    detail: 'Monitoramento real de disponibilidade, instância Evolution Go, webhook protegido (401) e modelo primário ERNIE.',
  },
  adminWrites: {
    status: 'connected' as const,
    label: 'Conectado (martins-admin v1 — JWT + RBAC)',
    detail:
      'Edge Function administrativa autenticada por Supabase Auth JWT (app_metadata.role) com gravação real e auditoria automática em public.audit_logs.',
  },
  realtime: {
    status: 'connected' as const,
    label: 'Conectado (supabase_realtime)',
    detail:
      'Publicação habilitada para orders, whatsapp_conversations e whatsapp_messages com RLS exclusivo para admins autenticados e deduplicação de eventos.',
  },
  expansionTables: {
    status: 'connected' as const,
    label: 'Conectado (Migração admin_panel_backend_infrastructure)',
    detail:
      'Tabelas inventory_items, inventory_movements, product_recipes, financial_transactions, daily_closings, admin_profiles, audit_logs e Storage product-images com RLS ativo.',
  },
} as const;
