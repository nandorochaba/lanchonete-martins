import { Check } from 'lucide-react';
import type { Category } from '../../types';
import { SmartImage } from '../ui/SmartImage';

interface CategoryCardProps {
  category: Category;
  itemCount: number;
  selected?: boolean;
  onSelect: (category: Category) => void;
}

export function CategoryCard({
  category,
  itemCount,
  selected = false,
  onSelect,
}: CategoryCardProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect(category)}
      aria-pressed={selected}
      className={`group relative flex flex-col overflow-hidden rounded-2xl border text-left transition duration-200 active:scale-[0.98] ${
        selected
          ? 'border-[#FFC400] bg-[#1D1B12] shadow-lg shadow-[#FFC400]/10 ring-1 ring-[#FFC400]/50'
          : 'border-[#2B2B2B] bg-[#151515] hover:-translate-y-0.5 hover:border-[#FFC400]/55 hover:bg-[#1A1A1A]'
      }`}
    >
      {/* Indicador de seleção acessível (ícone + cor) */}
      {selected && (
        <span
          aria-label="Categoria selecionada"
          className="absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-[#FFC400] text-[#090909] shadow"
        >
          <Check className="h-3.5 w-3.5 stroke-[3]" />
        </span>
      )}

      {/* Fotografia da categoria */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#121212]">
        <SmartImage
          src={category.image}
          alt={category.fullName}
          containerClassName="h-full w-full"
          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#151515] to-transparent" />
      </div>

      {/* Nome e contador */}
      <div className="flex flex-1 flex-col items-center justify-center px-2.5 pb-3 pt-1.5 text-center sm:px-3 sm:pb-3.5">
        <span
          className={`font-display line-clamp-2 text-[13px] font-bold leading-snug transition sm:text-sm ${
            selected ? 'text-[#FFC400]' : 'text-white group-hover:text-[#FFC400]'
          }`}
        >
          {category.name}
        </span>

        <span className="mt-0.5 text-[11px] text-[#8E8E8E]">
          {category.slug === 'acai'
            ? 'Monte do seu jeito'
            : `${itemCount} ${itemCount === 1 ? 'opção' : 'opções'}`}
        </span>

        {/* Linha amarela de assinatura da referência */}
        <span
          aria-hidden="true"
          className={`mt-2 h-[2.5px] rounded-full transition-all duration-200 ${
            selected
              ? 'w-10 bg-[#FFC400]'
              : 'w-6 bg-[#FFC400]/55 group-hover:w-10 group-hover:bg-[#FFC400]'
          }`}
        />
      </div>
    </button>
  );
}
