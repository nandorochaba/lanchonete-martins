import { Clock, Store, Truck } from 'lucide-react';
import type { BusinessSettings, CartTotals, FulfillmentMode } from '../../types';
import { formatBRL } from '../../utils/currency';

interface CartSummaryProps {
  totals: CartTotals;
  fulfillmentMode: FulfillmentMode;
  settings: BusinessSettings;
  onChangeFulfillmentMode?: (mode: FulfillmentMode) => void;
  showModeToggle?: boolean;
}

export function CartSummary({
  totals,
  fulfillmentMode,
  settings,
  onChangeFulfillmentMode,
  showModeToggle = true,
}: CartSummaryProps) {
  const canToggleMode =
    showModeToggle &&
    settings.acceptsDelivery &&
    settings.acceptsPickup &&
    Boolean(onChangeFulfillmentMode);
  const deliveryLockedBySchedule =
    settings.isOpen && settings.acceptsDelivery && !settings.deliveryOpenNow && settings.pickupOpenNow;
  const deliveryStartLabel = settings.deliveryOpensAt || '18:00';

  return (
    <div className="space-y-3">
      {canToggleMode && onChangeFulfillmentMode && (
        <div className="space-y-2">
          <div
            role="radiogroup"
            aria-label="Modalidade de recebimento"
            className="grid grid-cols-2 gap-2 rounded-xl border border-[#2B2B2B] bg-[#121212] p-1"
          >
            <button
              type="button"
              role="radio"
              disabled={deliveryLockedBySchedule}
              aria-checked={fulfillmentMode === 'delivery'}
              onClick={() => onChangeFulfillmentMode('delivery')}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                deliveryLockedBySchedule
                  ? 'cursor-not-allowed bg-[#181818] text-[#6E6E6E]'
                  : fulfillmentMode === 'delivery'
                    ? 'bg-[#FFC400] text-[#090909]'
                    : 'text-[#B5B5B5] hover:text-white'
              }`}
            >
              {deliveryLockedBySchedule ? (
                <>
                  <Clock className="h-3.5 w-3.5" />
                  Delivery às {deliveryStartLabel}
                </>
              ) : (
                <>
                  <Truck className="h-3.5 w-3.5" />
                  Entrega ({settings.deliveryFee > 0 ? formatBRL(settings.deliveryFee) : 'Grátis'})
                </>
              )}
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={fulfillmentMode === 'pickup'}
              onClick={() => onChangeFulfillmentMode('pickup')}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                fulfillmentMode === 'pickup'
                  ? 'bg-[#FFC400] text-[#090909]'
                  : 'text-[#B5B5B5] hover:text-white'
              }`}
            >
              <Store className="h-3.5 w-3.5" />
              Retirada (Grátis)
            </button>
          </div>

          {deliveryLockedBySchedule && (
            <p className="flex items-center gap-1.5 text-[11px] text-amber-300">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              Delivery a partir das {deliveryStartLabel}. Agora disponível para retirada no balcão.
            </p>
          )}
        </div>
      )}

      <dl className="space-y-2 text-sm">
        <div className="flex items-center justify-between text-[#C4C4C4]">
          <dt>
            Subtotal ({totals.itemsCount} {totals.itemsCount === 1 ? 'item' : 'itens'})
          </dt>
          <dd className="font-semibold tabular-nums text-white">
            {formatBRL(totals.subtotal)}
          </dd>
        </div>

        <div className="flex items-center justify-between text-[#C4C4C4]">
          <dt>
            {fulfillmentMode === 'delivery' ? 'Taxa de entrega' : 'Retirada no balcão'}
          </dt>
          <dd className="font-semibold tabular-nums text-white">
            {fulfillmentMode === 'delivery' && totals.deliveryFee > 0 ? (
              formatBRL(totals.deliveryFee)
            ) : (
              <span className="text-emerald-400">Grátis</span>
            )}
          </dd>
        </div>

        <div className="flex items-center justify-between border-t border-[#2A2A2A] pt-2.5">
          <dt className="font-display text-base font-extrabold text-white">Total estimado</dt>
          <dd className="font-display text-lg font-extrabold tabular-nums text-[#FFC400]">
            {formatBRL(totals.total)}
          </dd>
        </div>
      </dl>
    </div>
  );
}
