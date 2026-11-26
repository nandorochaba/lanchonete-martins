import { Check } from 'lucide-react';
import type { AddonGroup, ProductOption } from '../../types';
import { formatBRL } from '../../utils/currency';

interface ProductCustomizationProps {
  optionsGroupLabel?: string;
  options: ProductOption[];
  requiresOptionSelection?: boolean;
  selectedOption: ProductOption | null;
  onSelectOption: (option: ProductOption) => void;
  addonGroups: AddonGroup[];
  selectedAddonIds: string[];
  onToggleAddon: (addonId: string, group: AddonGroup) => void;
}

export function ProductCustomization({
  optionsGroupLabel = 'Escolha o tamanho / opção',
  options,
  requiresOptionSelection = false,
  selectedOption,
  onSelectOption,
  addonGroups,
  selectedAddonIds,
  onToggleAddon,
}: ProductCustomizationProps) {
  return (
    <div className="space-y-6">
      {/* Seleção de Variações / Tamanhos */}
      {options.length > 0 && (
        <fieldset className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <legend className="font-display text-sm font-bold text-white sm:text-base">
              {optionsGroupLabel}
            </legend>

            {requiresOptionSelection && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                  selectedOption
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-[#FFC400]/15 text-[#FFC400]'
                }`}
              >
                {selectedOption ? 'Selecionado' : 'Obrigatório'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {options.map((option) => {
              const isSelected = selectedOption?.id === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={!option.available}
                  onClick={() => onSelectOption(option)}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-3 text-left transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 ${
                    isSelected
                      ? 'border-[#FFC400] bg-[#FFC400]/10 text-white'
                      : 'border-[#2E2E2E] bg-[#181818] text-[#D8D8D8] hover:border-[#4A4A4A]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition ${
                        isSelected
                          ? 'border-[#FFC400] bg-[#FFC400]'
                          : 'border-[#5A5A5A] bg-transparent'
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3 stroke-[3] text-[#090909]" />}
                    </span>
                    <span className="text-sm font-semibold">{option.label}</span>
                  </div>

                  <span className="font-display text-sm font-extrabold tabular-nums text-[#FFC400]">
                    {formatBRL(option.price)}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {/* Grupos de Adicionais vindos dos relacionamentos do banco */}
      {addonGroups.map((group) => {
        const selectedInGroup = group.addons.filter((addon) =>
          selectedAddonIds.includes(addon.id)
        ).length;
        const reachedMax =
          group.maxSelection !== null && selectedInGroup >= group.maxSelection;
        const minReq = group.isRequired ? Math.max(1, group.minSelection) : group.minSelection;
        const satisfiedRequired = !group.isRequired || selectedInGroup >= minReq;

        return (
          <fieldset key={group.id} className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <legend className="font-display text-sm font-bold text-white sm:text-base">
                  {group.name}
                </legend>
                {group.maxSelection !== null && (
                  <p className="text-[11px] text-[#8E8E8E]">
                    {minReq > 0
                      ? `Escolha de ${minReq} até ${group.maxSelection} opções`
                      : `Escolha até ${group.maxSelection} opções`}
                  </p>
                )}
              </div>

              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  group.isRequired && !satisfiedRequired
                    ? 'bg-[#FFC400]/15 text-[#FFC400]'
                    : selectedInGroup > 0
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-[#242424] text-[#B5B5B5]'
                }`}
              >
                {group.isRequired && !satisfiedRequired
                  ? `Obrigatório (${selectedInGroup}/${minReq})`
                  : group.maxSelection !== null
                    ? `${selectedInGroup}/${group.maxSelection} selecionado${selectedInGroup === 1 ? '' : 's'}`
                    : selectedInGroup > 0
                      ? `${selectedInGroup} selecionado${selectedInGroup > 1 ? 's' : ''}`
                      : 'Opcional'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {group.addons.map((addon) => {
                const isChecked = selectedAddonIds.includes(addon.id);
                const isDisabled = !addon.available || (!isChecked && reachedMax);

                return (
                  <button
                    key={addon.id}
                    type="button"
                    role="checkbox"
                    aria-checked={isChecked}
                    disabled={isDisabled}
                    onClick={() => onToggleAddon(addon.id, group)}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 ${
                      isChecked
                        ? 'border-[#FFC400] bg-[#FFC400]/10 text-white'
                        : 'border-[#2B2B2B] bg-[#181818] text-[#D8D8D8] hover:border-[#4A4A4A]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition ${
                          isChecked
                            ? 'border-[#FFC400] bg-[#FFC400]'
                            : 'border-[#5A5A5A] bg-transparent'
                        }`}
                      >
                        {isChecked && <Check className="h-3.5 w-3.5 stroke-[3] text-[#090909]" />}
                      </span>
                      <div className="min-w-0">
                        <span className="block truncate text-sm font-medium">
                          {addon.name}
                        </span>
                        {addon.description && (
                          <span className="block truncate text-[11px] text-[#8E8E8E]">
                            {addon.description}
                          </span>
                        )}
                      </div>
                    </div>

                    <span className="shrink-0 text-xs font-bold tabular-nums text-[#FFC400]">
                      + {formatBRL(addon.price)}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
