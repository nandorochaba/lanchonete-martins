import { X, Share2, MessageSquareText, AlertCircle, Ban } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useCart } from '../../contexts/CartContext';
import { useCatalog } from '../../contexts/CatalogContext';
import { useToast } from '../../contexts/ToastContext';
import { useEscapeKey, useScrollLock } from '../../hooks/useModalBehavior';
import type { AddonGroup, CartItem, Product, ProductOption } from '../../types';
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

interface ProductDetailsModalProps {
  product: Product | null;
  editingItem?: CartItem | null;
  onClose: () => void;
}

export function ProductDetailsModal({
  product,
  editingItem = null,
  onClose,
}: ProductDetailsModalProps) {
  const { addItem, openCart } = useCart();
  const { getCategoryById, settings } = useCatalog();
  const { showToast } = useToast();

  const isOpen = Boolean(product);
  useEscapeKey(isOpen, onClose);
  useScrollLock(isOpen);

  const availableOptions = useMemo(
    () => (product ? getAvailableOptions(product) : []),
    [product]
  );

  const availableAddonGroups = useMemo(
    () => (product ? getAvailableAddonGroups(product) : []),
    [product]
  );

  const allAvailableAddons = useMemo(
    () => availableAddonGroups.flatMap((group) => group.addons),
    [availableAddonGroups]
  );

  const [selectedOption, setSelectedOption] = useState<ProductOption | null>(null);
  const [addonQuantities, setAddonQuantities] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [validationMessage, setValidationMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!product) return;

    if (editingItem && editingItem.productId === product.id) {
      setSelectedOption(editingItem.selectedOption);
      const restored: Record<string, number> = {};
      for (const addon of editingItem.selectedAddons) {
        restored[addon.id] = Math.max(1, addon.quantity || 1);
      }
      setAddonQuantities(restored);
      setNotes(editingItem.notes);
      setQuantity(editingItem.quantity);
    } else {
      setSelectedOption(null);
      setAddonQuantities({});
      setNotes('');
      setQuantity(1);
    }
    setValidationMessage(null);
  }, [product, editingItem]);

  if (!product) return null;

  const category = getCategoryById(product.categoryId);
  const isAcaiBuilder = product.slug === 'acai' || category?.slug === 'acai';
  const requiresOption = Boolean(product.requiresOptionSelection && availableOptions.length > 0);

  const selectedAddons = allAvailableAddons
    .filter((addon) => (addonQuantities[addon.id] ?? 0) > 0)
    .map((addon) => ({ ...addon, quantity: Math.max(1, addonQuantities[addon.id] ?? 1) }));

  const selectedAddonIds = selectedAddons.map((addon) => addon.id);
  const totalAddonsCount = selectedAddons.reduce((sum, addon) => sum + addon.quantity, 0);
  const addonsSubtotal = roundMoney(
    selectedAddons.reduce((sum, addon) => sum + addon.price * addon.quantity, 0)
  );

  const addonValidation = validateAddonGroupSelections(
    availableAddonGroups,
    selectedAddonIds
  );

  const unitPrice = calculateUnitPrice(product, selectedOption, selectedAddons);
  const totalPrice = roundMoney(unitPrice * quantity);
  const startingPrice = getProductStartingPrice(product);
  const canSubmit =
    product.available &&
    (!requiresOption || Boolean(selectedOption)) &&
    addonValidation.valid;

  function handleChangeAddonQuantity(addonId: string, nextQty: number, group: AddonGroup) {
    setAddonQuantities((prev) => {
      const clamped = Math.max(0, Math.min(10, nextQty));
      const currentQty = prev[addonId] ?? 0;

      if (clamped === 0) {
        const next = { ...prev };
        delete next[addonId];
        return next;
      }

      if (currentQty === 0 && group.maxSelection !== null) {
        const countInGroup = group.addons.filter((a) => (prev[a.id] ?? 0) > 0).length;
        if (countInGroup >= group.maxSelection) {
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

  function handleSubmit() {
    if (!product || !product.available) return;

    if (requiresOption && !selectedOption) {
      setValidationMessage('Selecione o tamanho obrigatório antes de adicionar ao carrinho.');
      return;
    }

    if (!addonValidation.valid) {
      const names = addonValidation.missingGroups.map((g) => g.name).join(', ');
      setValidationMessage(`Complete a seleção obrigatória em: ${names}.`);
      return;
    }

    addItem({
      product,
      categoryName: category?.name ?? '',
      selectedOption,
      selectedAddons,
      quantity,
      notes,
      replacingCartItemId: editingItem?.cartItemId,
    });

    showToast(
      editingItem ? `${product.name} atualizado` : `${product.name} adicionado ao pedido`,
      {
        description: `${quantity}x • ${formatBRL(totalPrice)}`,
      }
    );

    const wasEditing = Boolean(editingItem);
    onClose();
    if (wasEditing) {
      openCart();
    }
  }

  async function handleShare() {
    if (!product) return;
    const shareUrl = `${window.location.origin}/produto/${product.slug}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${product.name} — ${settings.name}`,
          text: product.description,
          url: shareUrl,
        });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Link do produto copiado!', { variant: 'info' });
      }
    } catch {
      // Cancelado pelo usuário
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
    >
      <button
        type="button"
        aria-label="Fechar detalhes do produto"
        onClick={onClose}
        className="animate-fade-in fixed inset-0 bg-black/80 backdrop-blur-xs"
      />

      <div className="animate-slide-up sm:animate-scale-in relative z-10 flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-[#2D2D2D] bg-[#121212] shadow-2xl sm:rounded-3xl">
        <div className="flex-1 overflow-y-auto">
          <div className="relative aspect-[16/10] w-full bg-[#0C0C0C] sm:aspect-[16/9]">
            <SmartImage
              src={product.image}
              alt={product.name}
              eager
              containerClassName="h-full w-full"
              className={`h-full w-full object-cover ${product.available ? '' : 'grayscale'}`}
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#121212] to-transparent" />

            <div className="absolute right-3.5 top-3.5 flex items-center gap-2">
              <button
                type="button"
                onClick={handleShare}
                aria-label={`Compartilhar ${product.name}`}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white backdrop-blur-md transition hover:border-[#FFC400]/60 hover:text-[#FFC400]"
              >
                <Share2 className="h-4.5 w-4.5" />
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar detalhes"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white backdrop-blur-md transition hover:border-[#FFC400]/60 hover:text-[#FFC400]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="space-y-6 px-5 pb-6 pt-3 sm:px-6">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {category && (
                  <span className="rounded-full bg-[#222222] px-2.5 py-0.5 text-[11px] font-semibold text-[#CFCFCF]">
                    {category.name}
                  </span>
                )}
                {product.subcategory && (
                  <span className="rounded-full bg-[#FFC400]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#FFC400]">
                    {product.subcategory}
                  </span>
                )}
                {!product.available && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-950/90 px-2.5 py-0.5 text-[11px] font-bold text-red-200">
                    <Ban className="h-3 w-3" />
                    Indisponível no momento
                  </span>
                )}
              </div>

              <h2
                id="product-modal-title"
                className="font-display mt-2 text-2xl font-extrabold tracking-tight text-white"
              >
                {product.name}
              </h2>

              {product.description && (
                <p className="mt-2 text-sm leading-relaxed text-[#B5B5B5]">
                  {product.description}
                </p>
              )}

              <div className="mt-3 flex items-baseline gap-2">
                {requiresOption && !selectedOption ? (
                  <>
                    <span className="text-xs text-[#A5A5A5]">A partir de</span>
                    <span className="font-display text-xl font-extrabold tabular-nums text-[#FFC400]">
                      {formatBRL(startingPrice)}
                    </span>
                  </>
                ) : (
                  <span className="font-display text-xl font-extrabold tabular-nums text-[#FFC400]">
                    {formatBRL(unitPrice)}
                    {totalAddonsCount > 0 && (
                      <span className="ml-2 text-xs font-medium text-[#A5A5A5]">
                        (com {totalAddonsCount}{' '}
                        {totalAddonsCount === 1 ? 'adicional' : 'adicionais'})
                      </span>
                    )}
                  </span>
                )}
              </div>
            </div>

            {(availableOptions.length > 0 || availableAddonGroups.length > 0) && (
              <div className="border-t border-[#242424] pt-5">
                <ProductCustomization
                  optionsGroupLabel={product.optionsGroupLabel}
                  options={availableOptions}
                  requiresOptionSelection={requiresOption}
                  selectedOption={selectedOption}
                  onSelectOption={(opt) => {
                    setSelectedOption(opt);
                    setValidationMessage(null);
                  }}
                  addonGroups={availableAddonGroups}
                  addonQuantities={addonQuantities}
                  onChangeAddonQuantity={handleChangeAddonQuantity}
                  showNumberedSteps={isAcaiBuilder}
                />
              </div>
            )}

            {validationMessage && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-[#FFC400]/40 bg-[#FFC400]/10 px-3.5 py-2.5 text-xs font-medium text-[#FFC400]"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{validationMessage}</span>
              </div>
            )}

            <div className="border-t border-[#242424] pt-5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="product-notes"
                  className="inline-flex items-center gap-2 text-sm font-bold text-white"
                >
                  <MessageSquareText className="h-4 w-4 text-[#FFC400]" />
                  {isAcaiBuilder ? '3. Observações' : 'Alguma observação sobre este item?'}
                </label>
                <span className="text-[11px] text-[#8A8A8A]">
                  {notes.length}/200
                </span>
              </div>
              <textarea
                id="product-notes"
                rows={2}
                maxLength={200}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  isAcaiBuilder
                    ? 'Ex.: Sem granola por cima, mandar leite condensado separado...'
                    : 'Ex.: Sem cebola, sem tomate, separar molho...'
                }
                className="mt-2 w-full resize-none rounded-xl border border-[#303030] bg-[#181818] px-3.5 py-2.5 text-sm text-white placeholder-[#7F7F7F] transition focus:border-[#FFC400] focus:outline-none"
              />
              <p className="mt-1.5 text-[11px] text-[#8E8E8E]">
                As observações são encaminhadas à cozinha e não alteram o preço automaticamente.
              </p>
            </div>

            {/* Resumo ao vivo do Valor Total para itens personalizáveis (Monte seu Açaí) */}
            {(availableOptions.length > 0 || availableAddonGroups.length > 0) && (
              <div className="rounded-2xl border border-[#FFC400]/30 bg-[#181818] p-4">
                <div className="space-y-1.5 text-xs">
                  {requiresOption && (
                    <div className="flex items-center justify-between text-[#CFCFCF]">
                      <span>Tamanho</span>
                      <span className="font-bold text-white">
                        {selectedOption
                          ? `${selectedOption.label} (${formatBRL(selectedOption.price)})`
                          : 'Não selecionado'}
                      </span>
                    </div>
                  )}
                  {availableAddonGroups.length > 0 && (
                    <div className="flex items-center justify-between text-[#CFCFCF]">
                      <span>Adicionais ({totalAddonsCount})</span>
                      <span className="font-bold tabular-nums text-white">
                        {addonsSubtotal > 0 ? `+ ${formatBRL(addonsSubtotal)}` : 'R$ 0,00'}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-3 flex items-baseline justify-between border-t border-[#2A2A2A] pt-2.5">
                  <span className="font-display text-xs font-extrabold uppercase tracking-wider text-[#FFC400]">
                    Valor Total
                  </span>
                  <span className="font-display text-xl font-extrabold tabular-nums text-[#FFC400]">
                    {requiresOption && !selectedOption
                      ? formatBRL(addonsSubtotal)
                      : formatBRL(totalPrice)}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="pb-safe border-t border-[#262626] bg-[#151515] px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-3">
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
              className={`flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-[13px] font-extrabold transition active:scale-[0.98] sm:px-4 sm:text-base ${
                canSubmit
                  ? 'bg-[#FFC400] text-[#090909] shadow-lg shadow-[#FFC400]/15 hover:bg-[#E5A900]'
                  : 'bg-[#2B2B2B] text-[#A5A5A5]'
              }`}
            >
              {!product.available ? (
                <span>Produto indisponível</span>
              ) : requiresOption && !selectedOption ? (
                <span>Selecione o tamanho</span>
              ) : !addonValidation.valid ? (
                <span>Complete as opções obrigatórias</span>
              ) : (
                <span className="flex flex-wrap items-center justify-center gap-x-1.5">
                  <span>{editingItem ? 'Salvar' : 'Adicionar ao pedido'}</span>
                  <span aria-hidden="true">•</span>
                  <span className="whitespace-nowrap tabular-nums">
                    {formatBRL(totalPrice)}
                  </span>
                </span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
