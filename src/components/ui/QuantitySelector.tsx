import { Minus, Plus, Trash2 } from 'lucide-react';

interface QuantitySelectorProps {
  quantity: number;
  min?: number;
  max?: number;
  size?: 'sm' | 'md';
  showTrashOnMin?: boolean;
  onChange: (nextQuantity: number) => void;
  ariaLabelPrefix?: string;
}

export function QuantitySelector({
  quantity,
  min = 1,
  max = 30,
  size = 'md',
  showTrashOnMin = false,
  onChange,
  ariaLabelPrefix = 'Quantidade',
}: QuantitySelectorProps) {
  const isAtMin = quantity <= min;
  const buttonSize = size === 'sm' ? 'h-8 w-8' : 'h-10 w-10';
  const iconSize = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';
  const textSize = size === 'sm' ? 'min-w-7 text-sm' : 'min-w-9 text-base';

  function handleDecrease() {
    if (showTrashOnMin && quantity <= 1) {
      onChange(0);
      return;
    }
    if (quantity > min) {
      onChange(quantity - 1);
    }
  }

  function handleIncrease() {
    if (quantity < max) {
      onChange(quantity + 1);
    }
  }

  return (
    <div
      className="inline-flex items-center rounded-xl border border-[#303030] bg-[#141414] p-0.5"
      role="group"
      aria-label={ariaLabelPrefix}
    >
      <button
        type="button"
        onClick={handleDecrease}
        disabled={!showTrashOnMin && isAtMin}
        aria-label={
          showTrashOnMin && quantity <= 1
            ? `Remover ${ariaLabelPrefix}`
            : `Diminuir ${ariaLabelPrefix}`
        }
        className={`${buttonSize} flex items-center justify-center rounded-lg text-white transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 ${
          showTrashOnMin && quantity <= 1
            ? 'hover:bg-red-500/15 hover:text-red-400'
            : 'hover:bg-[#252525] hover:text-[#FFC400]'
        }`}
      >
        {showTrashOnMin && quantity <= 1 ? (
          <Trash2 className={iconSize} />
        ) : (
          <Minus className={iconSize} />
        )}
      </button>

      <span
        className={`${textSize} select-none text-center font-semibold tabular-nums text-white`}
        aria-live="polite"
      >
        {quantity}
      </span>

      <button
        type="button"
        onClick={handleIncrease}
        disabled={quantity >= max}
        aria-label={`Aumentar ${ariaLabelPrefix}`}
        className={`${buttonSize} flex items-center justify-center rounded-lg text-white transition hover:bg-[#252525] hover:text-[#FFC400] active:scale-95 disabled:cursor-not-allowed disabled:opacity-35`}
      >
        <Plus className={iconSize} />
      </button>
    </div>
  );
}
