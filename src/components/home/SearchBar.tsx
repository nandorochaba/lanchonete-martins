import { Search, X } from 'lucide-react';
import { useId } from 'react';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  resultsCount?: number;
  className?: string;
}

export function SearchBar({
  value,
  onChange,
  placeholder = 'O que você deseja pedir?',
  resultsCount,
  className = '',
}: SearchBarProps) {
  const inputId = useId();
  const hasQuery = value.trim().length > 0;

  return (
    <div className={`relative ${className}`}>
      <label htmlFor={inputId} className="sr-only">
        Pesquisar produtos no cardápio
      </label>

      <div className="group relative flex items-center">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-4 h-5 w-5 text-[#A5A5A5] transition group-focus-within:text-[#FFC400]"
        />

        <input
          id={inputId}
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          className="h-12 w-full rounded-2xl border border-[#303030] bg-[#151515] pl-12 pr-24 text-sm text-white placeholder-[#9B9B9B] shadow-inner shadow-black/30 transition focus:border-[#FFC400] focus:bg-[#191919] focus:outline-none sm:h-[52px] sm:text-base"
        />

        {hasQuery && (
          <div className="absolute right-2.5 flex items-center gap-1.5">
            {typeof resultsCount === 'number' && (
              <span className="hidden rounded-full bg-[#242424] px-2.5 py-0.5 text-[11px] font-semibold text-[#CFCFCF] sm:inline-block">
                {resultsCount} {resultsCount === 1 ? 'item' : 'itens'}
              </span>
            )}
            <button
              type="button"
              onClick={() => onChange('')}
              aria-label="Limpar pesquisa"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#252525] text-[#D4D4D4] transition hover:bg-[#333333] hover:text-white active:scale-95"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
