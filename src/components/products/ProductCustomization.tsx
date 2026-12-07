import { Check, Minus, Plus, Sparkles } from 'lucide-react';
import type { AddonGroup, ProductOption } from '../../types';
import { formatBRL } from '../../utils/currency';

const MAX_QTY_PER_ADDON = 10;

interface ProductCustomizationProps {
  optionsGroupLabel?: string;
  options: ProductOption[];
  requiresOptionSelection?: boolean;
  selectedOption: ProductOption | null;
  onSelectOption: (option: ProductOption) => void;
  addonGroups: AddonGroup[];
  addonQuantities: Record<string, number>;
  onChangeAddonQuantity: (addonId: string, nextQty: number, group: AddonGroup) => void;
  showNumberedSteps?: boolean;
}

export function ProductCustomization({
  optionsGroupLabel = 'Escolha o tamanho / opção',
  options,
  requiresOptionSelection = false,
  selectedOption,
  onSelectOption,
  addonGroups,
  addonQuantities,
  onChangeAddonQuantity,
  showNumberedSteps = false,
}: ProductCustomizationProps) {
  const totalSelectedAddonsCount = addonGroups.reduce(
    (acc, group) =>
      acc +
      group.addons.reduce((sum, addon) => sum + Math.max(0, addonQuantities[addon.id] ?? 0), 0),
    0
  );

  const allGroupsUnlimited =
    addonGroups.length > 0 && addonGroups.every((group) => group.maxSelection === null);

  return (
    <div className="space-y-6">
      {/* Seleção de Variações / Tamanhos */}
      {options.length > 0 && (
        <fieldset className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <legend className="font-display text-sm font-extrabold text-white sm:text-base">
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
                      ? 'border-[#FFC400] bg-[#FFC400]/12 text-white shadow-sm shadow-[#FFC400]/10'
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
                    <span className="text-sm font-bold">{option.label}</span>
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

      {/* Cabeçalho da Etapa 2 quando em formato comanda ("Monte seu Açaí") */}
      {addonGroups.length > 0 && showNumberedSteps && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#242424] pt-5">
          <div>
            <h3 className="font-display text-sm font-extrabold text-white sm:text-base">
              2. Escolha seus adicionais
            </h3>
            <p className="mt-0.5 text-xs text-[#9E9E9E]">
              Escolha quantos complementos quiser — todos com preço transparente.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {allGroupsUnlimited && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFC400]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#FFC400]">
                <Sparkles className="h-3 w-3" />
                Sem limite
              </span>
            )}
            {totalSelectedAddonsCount > 0 && (
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                {totalSelectedAddonsCount}{' '}
                {totalSelectedAddonsCount === 1 ? 'adicional' : 'adicionais'}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Grupos de Adicionais vindos dos relacionamentos do banco */}
      {addonGroups.map((group) => {
        const distinctSelectedInGroup = group.addons.filter(
          (addon) => (addonQuantities[addon.id] ?? 0) > 0
        ).length;
        const totalQtyInGroup = group.addons.reduce(
          (sum, addon) => sum + Math.max(0, addonQuantities[addon.id] ?? 0),
          0
        );
        const isUnlimited = group.maxSelection === null;
        const reachedMax =
          !isUnlimited &&
          group.maxSelection !== null &&
          distinctSelectedInGroup >= group.maxSelection;
        const minReq = group.isRequired ? Math.max(1, group.minSelection) : group.minSelection;
        const satisfiedRequired = !group.isRequired || distinctSelectedInGroup >= minReq;

        return (
          <fieldset key={group.id} className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <legend
                  className={
                    showNumberedSteps
                      ? 'font-display text-xs font-extrabold uppercase tracking-wider text-[#FFC400] sm:text-[13px]'
                      : 'font-display text-sm font-bold text-white sm:text-base'
                  }
                >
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
                    : totalQtyInGroup > 0
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-[#242424] text-[#B5B5B5]'
                }`}
              >
                {group.isRequired && !satisfiedRequired
                  ? `Obrigatório (${distinctSelectedInGroup}/${minReq})`
                  : group.maxSelection !== null
                    ? `${distinctSelectedInGroup}/${group.maxSelection} selecionado${distinctSelectedInGroup === 1 ? '' : 's'}`
                    : totalQtyInGroup > 0
                      ? `${totalQtyInGroup} selecionado${totalQtyInGroup > 1 ? 's' : ''}`
                      : 'Opcional'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {group.addons.map((addon) => {
                const qty = Math.max(0, addonQuantities[addon.id] ?? 0);
                const isChecked = qty > 0;
                const isDisabled = !addon.available || (!isChecked && reachedMax);

                return (
                  <div
                    key={addon.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition ${
                      isDisabled
                        ? 'cursor-not-allowed border-[#242424] bg-[#141414] opacity-45'
                        : isChecked
                          ? 'border-[#FFC400] bg-[#FFC400]/10 text-white'
                          : 'border-[#2B2B2B] bg-[#181818] text-[#D8D8D8] hover:border-[#4A4A4A]'
                    }`}
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isChecked}
                      disabled={isDisabled}
                      onClick={() =>
                        onChangeAddonQuantity(addon.id, isChecked ? 0 : 1, group)
                      }
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left focus-visible:outline-none"
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition ${
                          isChecked
                            ? 'border-[#FFC400] bg-[#FFC400]'
                            : 'border-[#5A5A5A] bg-transparent'
                        }`}
                      >
                        {isChecked && (
                          <Check className="h-3.5 w-3.5 stroke-[3] text-[#090909]" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <span className="block truncate text-sm font-medium leading-tight">
                          {addon.name}
                        </span>
                        <span className="mt-0.5 block text-[11px] font-bold tabular-nums text-[#FFC400]">
                          + {formatBRL(addon.price)}
                          {qty > 1 && (
                            <span className="ml-1 font-semibold text-[#D4D4D4]">
                              ({qty}x = {formatBRL(addon.price * qty)})
                            </span>
                          )}
                        </span>
                        {addon.description && (
                          <span className="block truncate text-[11px] text-[#8E8E8E]">
                            {addon.description}
                          </span>
                        )}
                      </div>
                    </button>

                    {isChecked && isUnlimited && addon.available && (
                      <div className="flex shrink-0 items-center gap-1 rounded-lg border border-[#FFC400]/35 bg-[#111111] p-0.5">
                        <button
                          type="button"
                          aria-label={`Diminuir quantidade de ${addon.name}`}
                          onClick={() => onChangeAddonQuantity(addon.id, qty - 1, group)}
                          className="flex h-6 w-6 items-center justify-center rounded-md text-[#D4D4D4] transition hover:bg-[#242424] hover:text-white"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="min-w-[1.25rem] text-center text-xs font-extrabold tabular-nums text-white">
                          {qty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Aumentar quantidade de ${addon.name}`}
                          disabled={qty >= MAX_QTY_PER_ADDON}
                          onClick={() =>
                            onChangeAddonQuantity(
                              addon.id,
                              Math.min(MAX_QTY_PER_ADDON, qty + 1),
                              group
                            )
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-md text-[#FFC400] transition hover:bg-[#242424] disabled:opacity-35"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
