import {
  AlertCircle,
  CheckCircle2,
  MessageSquareText,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useCart } from '../../contexts/CartContext';
import { useToast } from '../../contexts/ToastContext';
import type { AddonGroup, Product, ProductOption } from '../../types';
import { formatBRL, roundMoney } from '../../utils/currency';
import {
  calculateUnitPrice,
  getAvailableAddonGroups,
  getAvailableOptions,
  getProductStartingPrice,
  validateAddonGroupSelections,
} from '../../utils/pricing';
import { QuantitySelector } from '../ui/QuantitySelector';
import { SmartImage } from '../ui/SmartImage';
import { ProductCustomization } from './ProductCustomization';

interface AcaiBuilderProps {
  product: Product;
  categoryName: string;
}

export function AcaiBuilder({ product, categoryName }: AcaiBuilderProps) {
  const { addItem, openCart } = useCart();
  const { showToast } = useToast();

  const availableOptions = useMemo(() => getAvailableOptions(product), [product]);
  const availableAddonGroups = useMemo(() => getAvailableAddonGroups(product), [product]);
  const allAvailableAddons = useMemo(
    () => availableAddonGroups.flatMap((group) => group.addons),
    [availableAddonGroups]
  );

  const [selectedOption, setSelectedOption] = useState<ProductOption | null>(null);
  const [addonQuantities, setAddonQuantities] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [justAddedSummary, setJustAddedSummary] = useState<string | null>(null);

  const selectedAddons = useMemo(
    () =>
      allAvailableAddons
        .filter((addon) => (addonQuantities[addon.id] ?? 0) > 0)
        .map((addon) => ({
          ...addon,
          quantity: Math.max(1, addonQuantities[addon.id] ?? 1),
        })),
    [allAvailableAddons, addonQuantities]
  );

  const selectedAddonIds = useMemo(
    () => selectedAddons.map((addon) => addon.id),
    [selectedAddons]
  );

  const addonsSubtotal = useMemo(
    () =>
      roundMoney(
        selectedAddons.reduce((sum, addon) => sum + addon.price * addon.quantity, 0)
      ),
    [selectedAddons]
  );

  const totalAddonsCount = useMemo(
    () => selectedAddons.reduce((sum, addon) => sum + addon.quantity, 0),
    [selectedAddons]
  );

  const requiresOption = Boolean(product.requiresOptionSelection && availableOptions.length > 0);
  const addonValidation = validateAddonGroupSelections(
    availableAddonGroups,
    selectedAddonIds
  );

  const startingPrice = getProductStartingPrice(product);
  const unitPrice = selectedOption
    ? calculateUnitPrice(product, selectedOption, selectedAddons)
    : addonsSubtotal;
  const totalPrice = roundMoney(unitPrice * quantity);

  const canSubmit =
    product.available &&
    (!requiresOption || Boolean(selectedOption)) &&
    addonValidation.valid;

  const hasAnySelection =
    Boolean(selectedOption) || selectedAddons.length > 0 || notes.trim().length > 0;

  function handleChangeAddonQuantity(addonId: string, nextQty: number, group: AddonGroup) {
    setJustAddedSummary(null);
    setAddonQuantities((prev) => {
      const clamped = Math.max(0, Math.min(10, nextQty));
      const currentQty = prev[addonId] ?? 0;

      if (clamped === 0) {
        const next = { ...prev };
        delete next[addonId];
        return next;
      }

      if (currentQty === 0 && group.maxSelection !== null) {
        const distinctInGroup = group.addons.filter((a) => (prev[a.id] ?? 0) > 0).length;
        if (distinctInGroup >= group.maxSelection) {
          showToast(`Limite de ${group.maxSelection} itens em "${group.name}".`, {
            variant: 'info',
          });
          return prev;
        }
      }

      setValidationMessage(null);
      return { ...prev, [addonId]: clamped };
    });
  }

  function handleReset() {
    setSelectedOption(null);
    setAddonQuantities({});
    setNotes('');
    setQuantity(1);
    setValidationMessage(null);
  }

  function handleSubmit() {
    if (!product.available) return;

    if (requiresOption && !selectedOption) {
      setValidationMessage('Escolha o tamanho do copo na etapa 1 antes de adicionar ao pedido.');
      return;
    }

    if (!addonValidation.valid) {
      const names = addonValidation.missingGroups.map((g) => g.name).join(', ');
      setValidationMessage(`Complete a seleção obrigatória em: ${names}.`);
      return;
    }

    const sizeLabel = selectedOption ? ` (${selectedOption.label})` : '';
    addItem({
      product,
      categoryName,
      selectedOption,
      selectedAddons,
      quantity,
      notes,
    });

    showToast(`${product.name}${sizeLabel} adicionado ao pedido`, {
      description: `${quantity}x • ${formatBRL(totalPrice)}`,
    });

    setJustAddedSummary(
      `${quantity}x ${product.name}${sizeLabel}${
        totalAddonsCount > 0
          ? ` com ${totalAddonsCount} ${totalAddonsCount === 1 ? 'adicional' : 'adicionais'}`
          : ''
      } • ${formatBRL(totalPrice)}`
    );
    handleReset();
  }

  return (
    <div className="mt-6 animate-fade-in">
      {/* Banner compacto do Monte seu Açaí */}
      <div className="overflow-hidden rounded-3xl border border-[#2B2B2B] bg-[#141414]">
        <div className="grid items-center gap-4 sm:grid-cols-12">
          <div className="relative aspect-[16/9] w-full bg-[#0E0E0E] sm:col-span-4 sm:aspect-auto sm:h-full">
            <SmartImage
              src={product.image}
              alt={product.name}
              eager
              containerClassName="h-full w-full"
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#141414] via-transparent to-transparent sm:bg-gradient-to-r sm:from-transparent sm:to-[#141414]" />
          </div>

          <div className="px-5 pb-5 sm:col-span-8 sm:py-6 sm:pl-2 sm:pr-6">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFC400]/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#FFC400]">
                <Sparkles className="h-3.5 w-3.5" />
                Sem limite de adicionais
              </span>
              <span className="rounded-full bg-[#222222] px-3 py-1 text-[11px] font-semibold text-[#D4D4D4]">
                A partir de {formatBRL(startingPrice)}
              </span>
            </div>

            <h2 className="font-display mt-2.5 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
              Monte seu Açaí do seu jeito!
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#B5B5B5] sm:text-sm">
              1. Escolha o tamanho do copo • 2. Adicione quantos doces, cremes e
              acompanhamentos quiser • 3. Escreva sua observação e veja o valor total na hora.
            </p>
          </div>
        </div>
      </div>

      {/* Feedback rápido após adicionar ao carrinho */}
      {justAddedSummary && (
        <div
          role="status"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/35 bg-emerald-950/35 px-4 py-3 text-xs sm:text-sm"
        >
          <div className="flex items-center gap-2.5 text-emerald-100">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
            <span>
              <strong className="text-white">Adicionado ao carrinho:</strong> {justAddedSummary}.
              Você já pode montar outro ou finalizar o pedido!
            </span>
          </div>
          <button
            type="button"
            onClick={openCart}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#FFC400] px-3.5 py-2 text-xs font-extrabold text-[#090909] transition hover:bg-[#E5A900]"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Ver carrinho
          </button>
        </div>
      )}

      {/* Grid principal: Etapas (esquerda) + Comanda / Valor Total (direita sticky) */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7 xl:col-span-8">
          <div className="rounded-3xl border border-[#262626] bg-[#141414] p-4 sm:p-6">
            <ProductCustomization
              optionsGroupLabel="1. Escolha o tamanho"
              options={availableOptions}
              requiresOptionSelection={requiresOption}
              selectedOption={selectedOption}
              onSelectOption={(opt) => {
                setSelectedOption(opt);
                setValidationMessage(null);
                setJustAddedSummary(null);
              }}
              addonGroups={availableAddonGroups}
              addonQuantities={addonQuantities}
              onChangeAddonQuantity={handleChangeAddonQuantity}
              showNumberedSteps
            />

            {/* 3. Observações */}
            <div className="mt-6 border-t border-[#242424] pt-5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="acai-builder-notes"
                  className="inline-flex items-center gap-2 font-display text-sm font-extrabold text-white sm:text-base"
                >
                  <MessageSquareText className="h-4 w-4 text-[#FFC400]" />
                  3. Observações
                </label>
                <span className="text-[11px] text-[#8A8A8A]">{notes.length}/200</span>
              </div>
              <textarea
                id="acai-builder-notes"
                rows={2}
                maxLength={200}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: Sem granola por cima, mandar leite condensado separado, caprichar no creme..."
                className="mt-2.5 w-full resize-none rounded-xl border border-[#303030] bg-[#181818] px-3.5 py-2.5 text-sm text-white placeholder-[#7F7F7F] transition focus:border-[#FFC400] focus:outline-none"
              />
              <p className="mt-1.5 text-[11px] text-[#8E8E8E]">
                As observações vão direto na comanda da cozinha.
              </p>
            </div>
          </div>
        </div>

        {/* Comanda de resumo e Valor Total em tempo real */}
        <aside className="lg:col-span-5 xl:col-span-4">
          <div className="sticky top-32 rounded-3xl border border-[#2C2C2C] bg-[#151515] p-5 shadow-xl shadow-black/40">
            <div className="flex items-center justify-between gap-2 border-b border-[#252525] pb-3.5">
              <div>
                <h3 className="font-display text-base font-extrabold text-white">
                  Resumo do seu Açaí
                </h3>
                <p className="text-[11px] text-[#9A9A9A]">
                  Atualizado automaticamente conforme você monta
                </p>
              </div>
              {hasAnySelection && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#2E2E2E] bg-[#1B1B1B] px-2.5 py-1 text-[11px] font-semibold text-[#B5B5B5] transition hover:border-[#FFC400]/50 hover:text-[#FFC400]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Limpar
                </button>
              )}
            </div>

            {/* Tamanho selecionado */}
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#252525] bg-[#111111] px-3.5 py-2.5">
                <span className="text-xs font-semibold text-[#A5A5A5]">Tamanho</span>
                {selectedOption ? (
                  <span className="font-bold text-white">
                    {selectedOption.label}{' '}
                    <span className="ml-1 tabular-nums text-[#FFC400]">
                      {formatBRL(selectedOption.price)}
                    </span>
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-[#FFC400]">
                    Escolha na etapa 1
                  </span>
                )}
              </div>

              {/* Lista de adicionais selecionados */}
              <div className="rounded-xl border border-[#252525] bg-[#111111] px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#A5A5A5]">
                    Adicionais ({totalAddonsCount})
                  </span>
                  <span className="text-xs font-bold tabular-nums text-[#FFC400]">
                    {addonsSubtotal > 0 ? `+ ${formatBRL(addonsSubtotal)}` : 'R$ 0,00'}
                  </span>
                </div>

                {selectedAddons.length > 0 ? (
                  <ul className="mt-2.5 max-h-52 space-y-1.5 overflow-y-auto pr-1 text-xs">
                    {selectedAddons.map((addon) => (
                      <li
                        key={addon.id}
                        className="flex items-center justify-between gap-2 text-[#D8D8D8]"
                      >
                        <span className="truncate">
                          + {addon.quantity > 1 ? `${addon.quantity}x ` : ''}
                          {addon.name}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="font-semibold tabular-nums text-white">
                            {formatBRL(addon.price * addon.quantity)}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remover ${addon.name}`}
                            onClick={() => {
                              const grp = availableAddonGroups.find(
                                (g) => g.id === addon.groupId
                              );
                              if (grp) handleChangeAddonQuantity(addon.id, 0, grp);
                            }}
                            className="rounded p-0.5 text-[#8A8A8A] transition hover:bg-[#262626] hover:text-red-400"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-[11px] text-[#7F7F7F]">
                    Nenhum adicional selecionado — adicione quantos quiser sem limite.
                  </p>
                )}
              </div>

              {notes.trim() && (
                <div className="rounded-xl border border-[#252525] bg-[#111111] px-3.5 py-2.5 text-xs text-[#CFCFCF]">
                  <span className="font-semibold text-[#A5A5A5]">Obs.: </span>
                  <span className="italic">{notes.trim()}</span>
                </div>
              )}
            </div>

            {/* Bloco de Valor Total */}
            <div className="mt-4 rounded-2xl border border-[#FFC400]/35 bg-[#FFC400]/10 px-4 py-3.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-display text-xs font-extrabold uppercase tracking-wider text-[#FFC400]">
                  Valor Total
                </span>
                <div className="text-right">
                  <span className="font-display text-2xl font-extrabold tabular-nums text-[#FFC400]">
                    {selectedOption ? formatBRL(totalPrice) : formatBRL(addonsSubtotal)}
                  </span>
                  {selectedOption && quantity > 1 && (
                    <p className="text-[11px] tabular-nums text-[#D4D4D4]">
                      {quantity}x {formatBRL(unitPrice)} cada
                    </p>
                  )}
                </div>
              </div>
              {!selectedOption && (
                <p className="mt-1 text-[11px] text-[#E5D28A]">
                  Selecione o tamanho do copo para somar ao valor total.
                </p>
              )}
            </div>

            {validationMessage && (
              <div
                role="alert"
                className="mt-3 flex items-center gap-2 rounded-xl border border-[#FFC400]/40 bg-[#FFC400]/10 px-3.5 py-2.5 text-xs font-medium text-[#FFC400]"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{validationMessage}</span>
              </div>
            )}

            {/* Quantidade + Botão Adicionar */}
            <div className="mt-4 flex items-center gap-3">
              <QuantitySelector
                quantity={quantity}
                min={1}
                onChange={setQuantity}
                ariaLabelPrefix={`quantidade de ${product.name}`}
              />

              <button
                type="button"
                onClick={handleSubmit}
                disabled={!product.available}
                className={`flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-extrabold transition active:scale-[0.98] ${
                  canSubmit
                    ? 'bg-[#FFC400] text-[#090909] shadow-lg shadow-[#FFC400]/15 hover:bg-[#E5A900]'
                    : 'bg-[#2B2B2B] text-[#A5A5A5]'
                }`}
              >
                {!product.available ? (
                  <span>Indisponível no momento</span>
                ) : requiresOption && !selectedOption ? (
                  <span>Selecione o tamanho</span>
                ) : (
                  <span className="flex flex-wrap items-center justify-center gap-x-1.5">
                    <span>Adicionar</span>
                    <span aria-hidden="true">•</span>
                    <span className="whitespace-nowrap tabular-nums">
                      {formatBRL(totalPrice)}
                    </span>
                  </span>
                )}
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
