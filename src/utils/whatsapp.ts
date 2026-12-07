import type {
  BusinessSettings,
  CartItem,
  CreateOrderPayload,
  Customer,
  DeliveryAddress,
  FulfillmentMode,
} from '../types';
import { sanitizeWhatsAppUrl } from './urlSecurity';

export function formatDeliveryAddress(address: DeliveryAddress): string {
  const parts: string[] = [];
  const streetAndNumber = [
    address.street.trim(),
    address.number.trim() ? `nº ${address.number.trim()}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  if (streetAndNumber) parts.push(streetAndNumber);
  if (address.complement.trim()) parts.push(address.complement.trim());
  if (address.neighborhood.trim()) parts.push(`Bairro ${address.neighborhood.trim()}`);
  if (address.cep.trim()) parts.push(`CEP ${address.cep.trim()}`);

  return parts.join(' - ');
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `lm-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

export interface BuildOrderPayloadParams {
  customer: Customer;
  fulfillmentMode: FulfillmentMode;
  address: DeliveryAddress | null;
  paymentMethod: string;
  customerNotes: string;
  idempotencyKey: string;
  items: CartItem[];
}

/**
 * Constrói o payload transacional exato esperado por POST /orders.
 * IMPORTANTE: Nenhum preço é enviado ao backend — o servidor consulta todos
 * os preços diretamente no PostgreSQL e retorna os totais definitivos.
 */
export function buildCreateOrderPayload(params: BuildOrderPayloadParams): CreateOrderPayload {
  const {
    customer,
    fulfillmentMode,
    address,
    paymentMethod,
    customerNotes,
    idempotencyKey,
    items,
  } = params;

  if (items.length === 0) {
    throw new Error('Não é possível enviar um pedido com o carrinho vazio.');
  }

  const isDelivery = fulfillmentMode === 'delivery' && Boolean(address);
  const deliveryAddressLine =
    isDelivery && address
      ? [
          address.street.trim(),
          address.number.trim(),
          address.cep.trim() ? `CEP ${address.cep.trim()}` : '',
        ]
          .filter(Boolean)
          .join(', ')
      : '';

  return {
    customer_name: customer.fullName.trim(),
    customer_phone: customer.phone.replace(/\D/g, ''),
    delivery_type: fulfillmentMode,
    delivery_address: deliveryAddressLine,
    address_complement: isDelivery && address ? address.complement.trim() : '',
    neighborhood: isDelivery && address ? address.neighborhood.trim() : '',
    reference_point: isDelivery && address ? address.reference.trim() : '',
    payment_method: paymentMethod,
    customer_notes: customerNotes.trim(),
    idempotency_key: idempotencyKey,
    items: items.map((item) => {
      const baseItem = {
        product_id: item.productId,
        quantity: item.quantity,
        notes: item.notes.trim(),
        addons: item.selectedAddons.map((addon) => ({
          addon_id: addon.id,
          quantity: Math.max(1, addon.quantity || 1),
        })),
      };

      if (item.selectedOption) {
        return {
          ...baseItem,
          variant_id: item.selectedOption.id,
        };
      }

      return baseItem;
    }),
  };
}

/**
 * URL oficial de suporte no WhatsApp — gerada apenas se a API retornar o telefone comercial.
 */
export function buildWhatsAppSupportUrl(settings: BusinessSettings | null): string | null {
  if (!settings?.whatsappNumber) return null;
  const cleanPhone = settings.whatsappNumber.replace(/\D/g, '');
  if (!cleanPhone) return null;
  const message = `Olá, ${settings.name}! Vim pelo cardápio online e gostaria de tirar uma dúvida.`;
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}

/**
 * Garante que o link de "Reabrir no WhatsApp" de pedidos salvos no dispositivo
 * sempre aponte para o número atual do catálogo (caso o proprietário tenha alterado no painel).
 */
export function resolveOrderWhatsAppUrl(
  order: { whatsappUrl?: string; whatsappMessage?: string },
  settings: BusinessSettings | null
): string {
  const cleanPhone = settings?.whatsappNumber?.replace(/\D/g, '') ?? '';
  if (cleanPhone && order.whatsappMessage) {
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(order.whatsappMessage)}`;
  }
  if (cleanPhone && order.whatsappUrl) {
    const replaced = order.whatsappUrl.replace(/^(https:\/\/wa\.me\/)\d+/i, `$1${cleanPhone}`);
    if (replaced !== order.whatsappUrl) return replaced;
  }
  return sanitizeWhatsAppUrl(order.whatsappUrl) ?? '';
}
