import {
  BRAND_FALLBACK_IMAGES,
  FEATURED_SLUGS_ORDER,
  resolveCategoryFallbackImage,
  resolveProductFallbackImage,
} from '../data/fallbackImages';
import type {
  AddonGroup,
  BusinessHour,
  BusinessSettings,
  CatalogSnapshot,
  Category,
  PaymentMethodConfig,
  Product,
  ProductAddon,
  ProductOption,
} from '../types';
import { formatPhoneInput } from '../utils/search';
import type {
  ApiAddonGroup,
  ApiBusinessHour,
  ApiCatalogResponse,
  ApiCategory,
  ApiProduct,
  ApiRestaurant,
} from './martinsApi';

const WEEKDAY_NAMES: Record<number, string> = {
  0: 'Domingo',
  1: 'Segunda-feira',
  2: 'Terça-feira',
  3: 'Quarta-feira',
  4: 'Quinta-feira',
  5: 'Sexta-feira',
  6: 'Sábado',
};

const PAYMENT_METHOD_METADATA: Record<
  string,
  { label: string; description: string }
> = {
  pix: {
    label: 'Pix',
    description: 'Pagamento instantâneo via Pix',
  },
  cash: {
    label: 'Dinheiro',
    description: 'Pagamento em espécie na entrega ou retirada',
  },
  card: {
    label: 'Cartão',
    description: 'Débito ou crédito',
  },
  card_on_delivery: {
    label: 'Cartão na entrega',
    description: 'Débito ou crédito na maquininha',
  },
};

function normalizePaymentMethods(methods: string[] | null): PaymentMethodConfig[] {
  if (!Array.isArray(methods)) return [];
  const seen = new Set<string>();
  const result: PaymentMethodConfig[] = [];

  for (const rawMethod of methods) {
    const id = String(rawMethod).trim().toLowerCase();
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const meta = PAYMENT_METHOD_METADATA[id] ?? {
      label: id.charAt(0).toUpperCase() + id.slice(1),
      description: 'Forma de pagamento aceita pela lanchonete',
    };

    result.push({
      id,
      label: meta.label,
      description: meta.description,
      enabled: true,
    });
  }

  return result;
}

function formatDisplayPhone(raw: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  const local = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
  return formatPhoneInput(local);
}

function normalizeWhatsappNumber(raw: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  return digits.startsWith('55') ? digits : `55${digits}`;
}

function mapBusinessHours(hours: ApiBusinessHour[]): BusinessHour[] {
  return [...hours]
    .sort((a, b) => a.weekday - b.weekday)
    .map((entry) => ({
      weekday: entry.weekday,
      dayName: WEEKDAY_NAMES[entry.weekday] ?? `Dia ${entry.weekday}`,
      opensAt: entry.opens_at,
      closesAt: entry.closes_at,
      deliveryOpensAt: entry.delivery_opens_at,
      deliveryClosesAt: entry.delivery_closes_at,
      isClosed: Boolean(entry.is_closed),
      notes: entry.notes,
    }));
}

function mapRestaurant(
  restaurant: ApiRestaurant,
  hours: ApiBusinessHour[]
): BusinessSettings {
  const cityState =
    restaurant.city && restaurant.state
      ? `${restaurant.city}/${restaurant.state}`
      : restaurant.city || restaurant.state || null;

  const rawWhatsapp = restaurant.whatsapp_phone || restaurant.phone;

  return {
    name: restaurant.name || 'Lanchonete Martins',
    slogan: restaurant.slogan,
    phone: restaurant.phone,
    whatsappNumber: normalizeWhatsappNumber(rawWhatsapp),
    whatsappDisplay: formatDisplayPhone(rawWhatsapp),
    directGroupDispatch: Boolean(restaurant.direct_group_dispatch),
    address: restaurant.address,
    city: restaurant.city,
    state: restaurant.state,
    cityState,
    deliveryFee: Number(restaurant.delivery_fee ?? 0),
    minimumOrder: Number(restaurant.minimum_order ?? 0),
    isOpen: Boolean(restaurant.is_open),
    deliveryOpenNow:
      typeof restaurant.delivery_open_now === 'boolean'
        ? restaurant.delivery_open_now
        : Boolean(restaurant.is_open) && Boolean(restaurant.accepts_delivery),
    pickupOpenNow:
      typeof restaurant.pickup_open_now === 'boolean'
        ? restaurant.pickup_open_now
        : Boolean(restaurant.is_open) && Boolean(restaurant.accepts_pickup),
    deliveryOpensAt: restaurant.delivery_opens_at ?? null,
    deliveryClosesAt: restaurant.delivery_closes_at ?? null,
    pickupOpensAt: restaurant.pickup_opens_at ?? null,
    pickupClosesAt: restaurant.pickup_closes_at ?? null,
    acceptsPickup: Boolean(restaurant.accepts_pickup),
    acceptsDelivery: Boolean(restaurant.accepts_delivery),
    paymentMethods: normalizePaymentMethods(restaurant.payment_methods),
    estimatedDeliveryMinutes: restaurant.estimated_delivery_minutes,
    deliveryEtaMin: restaurant.delivery_eta_min,
    deliveryEtaMax: restaurant.delivery_eta_max,
    pickupEtaMin: restaurant.pickup_eta_min,
    deliveryNeighborhoods: Array.isArray(restaurant.delivery_neighborhoods)
      ? restaurant.delivery_neighborhoods.filter(Boolean)
      : [],
    deliveryInstructions: restaurant.delivery_instructions,
    instagramUrl: restaurant.instagram_url,
    logoUrl: restaurant.logo_url || BRAND_FALLBACK_IMAGES.logo,
    coverImageUrl: restaurant.cover_image_url || BRAND_FALLBACK_IMAGES.heroCover,
    timezone: restaurant.timezone || 'America/Sao_Paulo',
    businessHours: mapBusinessHours(hours),
  };
}

function inferSubcategory(categorySlug: string, productSlug: string): string | undefined {
  if (categorySlug === 'caldos-vitaminas-sucos') {
    if (productSlug.startsWith('caldo-')) return 'Caldos';
    if (productSlug.startsWith('vitamina-')) return 'Vitaminas';
    if (productSlug.startsWith('suco-')) return 'Sucos Naturais';
    return undefined;
  }

  if (categorySlug === 'salgados') {
    if (productSlug.startsWith('pastel')) return 'Pastéis Fritos na Hora';
    if (productSlug.startsWith('coxinha-')) return 'Coxinhas';
    if (productSlug.startsWith('enroladinho-')) return 'Enroladinho';
    if (productSlug.startsWith('espetinho-')) return 'Espetinho';
    return undefined;
  }

  return undefined;
}

function mapAddonGroups(groups: ApiAddonGroup[]): AddonGroup[] {
  return [...(groups ?? [])]
    .sort((a, b) => a.display_order - b.display_order)
    .map((group) => {
      const addons: ProductAddon[] = [...(group.addons ?? [])]
        .filter((addon) => addon.is_available && typeof addon.price === 'number')
        .sort((a, b) => a.display_order - b.display_order)
        .map((addon) => ({
          id: addon.id,
          name: addon.name,
          description: addon.description,
          price: Number(addon.price),
          image: addon.image_url,
          available: Boolean(addon.is_available),
          sortOrder: addon.display_order,
          groupId: group.id,
          groupName: group.name,
        }));

      const minSelection = Math.max(0, Number(group.min_selection ?? 0));
      const isRequired = Boolean(group.is_required) || minSelection > 0;

      return {
        id: group.id,
        name: group.name,
        minSelection: isRequired && minSelection === 0 ? 1 : minSelection,
        maxSelection:
          typeof group.max_selection === 'number' && group.max_selection > 0
            ? group.max_selection
            : null,
        isRequired,
        sortOrder: group.display_order,
        addons,
      };
    })
    .filter((group) => group.addons.length > 0);
}

function mapProduct(
  raw: ApiProduct,
  categorySlugById: Map<string, string>
): Product {
  const categorySlug = categorySlugById.get(raw.category_id) ?? '';

  const options: ProductOption[] = [...(raw.variants ?? [])]
    .sort((a, b) => a.display_order - b.display_order)
    .map((variant) => ({
      id: variant.id,
      label: variant.name,
      price: Number(variant.price),
      available: Boolean(variant.is_available),
      sortOrder: variant.display_order,
    }));

  const availableOptions = options.filter((opt) => opt.available);
  const requiresOptionSelection = options.length > 0;
  const addonGroups = mapAddonGroups(raw.addon_groups ?? []);

  const startingPrice =
    availableOptions.length > 0
      ? Math.min(...availableOptions.map((opt) => opt.price))
      : Number(raw.base_price ?? 0);

  const featuredIndex = FEATURED_SLUGS_ORDER.indexOf(
    raw.slug as (typeof FEATURED_SLUGS_ORDER)[number]
  );

  // Prioriza SEMPRE `image_url` retornado pelo Supabase Storage; recorre ao fallback local apenas se nulo
  const hasBackendImage = Boolean(raw.image_url && raw.image_url.trim());
  const image = hasBackendImage
    ? raw.image_url!.trim()
    : resolveProductFallbackImage(raw.slug, categorySlug);

  // Se o produto exige variação mas nenhuma variação está disponível, trata como indisponível
  const isEffectivelyAvailable =
    Boolean(raw.is_available) &&
    (!requiresOptionSelection || availableOptions.length > 0);

  return {
    id: raw.id,
    name: raw.name,
    slug: raw.slug,
    description: raw.description?.trim() ?? '',
    categoryId: raw.category_id,
    subcategory: inferSubcategory(categorySlug, raw.slug),
    price: startingPrice,
    basePrice: raw.base_price !== null ? Number(raw.base_price) : null,
    image,
    imageFromBackend: hasBackendImage,
    available: isEffectivelyAvailable,
    featured: featuredIndex >= 0,
    featuredOrder: featuredIndex >= 0 ? featuredIndex + 1 : undefined,
    preparationTimeMinutes: raw.preparation_time_minutes,
    requiresOptionSelection,
    optionsGroupLabel:
      raw.slug === 'acai' || categorySlug === 'acai'
        ? '1. Escolha o tamanho'
        : 'Escolha o tamanho / opção',
    options,
    addonGroups,
    sortOrder: raw.display_order,
  };
}

function mapCategories(
  rawCategories: ApiCategory[],
  products: Product[]
): Category[] {
  const categoryIdsWithProducts = new Set(products.map((p) => p.categoryId));

  return [...rawCategories]
    .filter((cat) => categoryIdsWithProducts.has(cat.id))
    .sort((a, b) => a.display_order - b.display_order)
    .map((cat) => {
      const hasBackendImage = Boolean(cat.image_url && cat.image_url.trim());
      return {
        id: cat.id,
        name: cat.name,
        fullName: cat.name,
        slug: cat.slug,
        description: cat.description,
        image: hasBackendImage
          ? cat.image_url!.trim()
          : resolveCategoryFallbackImage(cat.slug),
        imageFromBackend: hasBackendImage,
        sortOrder: cat.display_order,
      };
    });
}

export function mapApiCatalogResponse(raw: ApiCatalogResponse): CatalogSnapshot {
  const categorySlugById = new Map(raw.categories.map((c) => [c.id, c.slug]));

  const products = raw.products
    .map((prod) => mapProduct(prod, categorySlugById))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const categories = mapCategories(raw.categories, products);
  const settings = mapRestaurant(raw.restaurant, raw.business_hours ?? []);

  return {
    settings,
    categories,
    products,
    generatedAt: raw.generated_at ?? null,
  };
}
