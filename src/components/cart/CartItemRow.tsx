import { Pencil, Trash2 } from 'lucide-react';
import type { CartItem } from '../../types';
import { formatBRL } from '../../utils/currency';
import { QuantitySelector } from '../ui/QuantitySelector';
import { SmartImage } from '../ui/SmartImage';

interface CartItemRowProps {
  item: CartItem;
  onUpdateQuantity: (cartItemId: string, quantity: number) => void;
  onRemove: (cartItemId: string) => void;
  onEdit: (item: CartItem) => void;
}

export function CartItemRow({
  item,
  onUpdateQuantity,
  onRemove,
  onEdit,
}: CartItemRowProps) {
  return (
    <div className="flex gap-3 rounded-2xl border border-[#272727] bg-[#161616] p-3">
      {/* Miniatura */}
      <SmartImage
        src={item.productImage}
        alt={item.productName}
        containerClassName="h-20 w-20 shrink-0 rounded-xl border border-[#2A2A2A]"
        className="h-full w-full object-cover"
      />

      {/* Detalhes do item */}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h4 className="font-display truncate text-sm font-bold text-white">
              {item.productName}
            </h4>
            {item.selectedOption && (
              <p className="mt-0.5 text-xs font-semibold text-[#FFC400]">
                {item.selectedOption.label}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => onRemove(item.cartItemId)}
            aria-label={`Remover ${item.productName} do carrinho`}
            className="rounded-lg p-1 text-[#8A8A8A] transition hover:bg-red-500/15 hover:text-red-400"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>

        {/* Adicionais */}
        {item.selectedAddons.length > 0 && (
          <ul className="mt-1.5 space-y-0.5 text-[11px] text-[#B5B5B5]">
            {item.selectedAddons.map((addon) => {
              const qty = Math.max(1, addon.quantity || 1);
              return (
                <li key={addon.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">
                    + {qty > 1 ? `${qty}x ` : ''}
                    {addon.name}
                  </span>
                  <span className="shrink-0 tabular-nums text-[#D4D4D4]">
                    {formatBRL(addon.price * qty)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {/* Observação */}
        {item.notes && (
          <p className="mt-1.5 rounded-lg bg-[#202020] px-2 py-1 text-[11px] italic text-[#C5C5C5]">
            Obs.: {item.notes}
          </p>
        )}

        {/* Valor unitário, editar, quantidade e subtotal */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-display text-sm font-extrabold tabular-nums text-[#FFC400]">
              {formatBRL(item.subtotal)}
            </p>
            {item.quantity > 1 && (
              <p className="text-[11px] tabular-nums text-[#8E8E8E]">
                {formatBRL(item.unitPrice)} cada
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onEdit(item)}
              aria-label={`Editar personalização de ${item.productName}`}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#303030] bg-[#1F1F1F] px-2.5 text-[11px] font-semibold text-[#D4D4D4] transition hover:border-[#FFC400]/50 hover:text-[#FFC400]"
            >
              <Pencil className="h-3 w-3" />
              Editar
            </button>

            <QuantitySelector
              size="sm"
              quantity={item.quantity}
              min={1}
              showTrashOnMin
              onChange={(qty) => onUpdateQuantity(item.cartItemId, qty)}
              ariaLabelPrefix={item.productName}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
