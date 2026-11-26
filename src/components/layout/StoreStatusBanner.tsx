import { AlertCircle, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useCatalog } from '../../contexts/CatalogContext';

export function StoreStatusBanner() {
  const { isLoading, error, refreshCatalog } = useCatalog();
  const [refreshing, setRefreshing] = useState(false);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await refreshCatalog();
    } finally {
      setRefreshing(false);
    }
  }

  // Estado de erro ao carregar o catálogo
  if (error) {
    return (
      <div
        role="alert"
        className="border-b border-red-500/30 bg-red-950/60 px-4 py-3 text-red-100"
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 sm:px-2 lg:px-4">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm">
            <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-red-400" />
            <div>
              <p className="font-bold text-white">
                Não foi possível carregar o cardápio
              </p>
              <p className="text-red-200/90">{error}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || isLoading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-500 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-red-600 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  return null;
}
