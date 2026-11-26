import { formatBRL } from '../../../utils/currency';

export interface BarDatum {
  label: string;
  value: number;
  secondary?: string;
  color?: string;
}

export function HorizontalBarList({
  items,
  formatAsCurrency = true,
}: {
  items: BarDatum[];
  formatAsCurrency?: boolean;
}) {
  const max = Math.max(...items.map((i) => i.value), 1);

  if (items.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-[#8E8E8E]">
        Nenhum dado disponível para exibição.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct = Math.max(4, Math.round((item.value / max) * 100));
        return (
          <div key={item.label} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-[#E5E5E5]">{item.label}</span>
              <span className="shrink-0 font-bold tabular-nums text-white">
                {formatAsCurrency ? formatBRL(item.value) : item.value}
                {item.secondary && (
                  <span className="ml-1.5 font-normal text-[#8E8E8E]">({item.secondary})</span>
                )}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#242424]">
              <div
                style={{
                  width: `${pct}%`,
                  backgroundColor: item.color ?? '#FFC800',
                }}
                className="h-full rounded-full transition-all duration-500"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
