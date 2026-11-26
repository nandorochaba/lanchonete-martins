import type { CatalogSnapshot, CreateOrderPayload, CreatedOrderResult } from '../types';
import { mapApiCatalogResponse } from './catalogMapper';
import {
  fetchApiCatalog,
  fetchApiHealth,
  invalidateCatalogCache,
  submitOrderToApi,
} from './martinsApi';

/**
 * Repositório oficial conectado à Edge Function `martins-api` no Supabase.
 * Toda a fonte de verdade (loja, horários, categorias, produtos, variações,
 * adicionais, disponibilidade e cálculo definitivo de pedidos) vem do backend.
 */
export const catalogRepository = {
  async checkHealth() {
    return fetchApiHealth();
  },

  async getCatalog(options?: { forceRefresh?: boolean }): Promise<CatalogSnapshot> {
    const raw = await fetchApiCatalog(options);
    return mapApiCatalogResponse(raw);
  },

  async createOrder(payload: CreateOrderPayload): Promise<CreatedOrderResult> {
    return submitOrderToApi(payload);
  },

  invalidateCache() {
    invalidateCatalogCache();
  },
};
