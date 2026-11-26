import { ShoppingBag, Trash2, X, ArrowRight, Clock, AlertCircle } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../../contexts/CartContext';
import { useCatalog } from '../../contexts/CatalogContext';
import { useToast } from '../../contexts/ToastContext';
import { useEscapeKey, useScrollLock } from '../../hooks/useModalBehavior';
import { formatBRL } from '../../utils/currency';
import { CartItemRow } from './CartItemRow';
import { CartSummary } from './CartSummary';

export function CartDrawer() {
  const {
    cart,
    totals,
    isCartOpen,
    closeCart,
    updateQuantity,
    removeItem,
    clearCart,
    setFulfillmentMode,
    startEditingItem,
  } = useCart();
  const { settings, hasLoaded } = useCatalog();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [confirmingClear, setConfirmingClear] = useState(false);

  useEscapeKey(isCartOpen, closeCart);
  useScrollLock(isCartOpen);

  if (!isCartOpen) return null;

  const isStoreClosed = hasLoaded && !settings.isOpen;
  const belowMinimum =
    settings.minimumOrder > 0 && totals.subtotal < settings.minimumOrder;
  const canCheckout = cart.items.length > 0 && !isStoreClosed && !belowMinimum;

  function handleProceedToCheckout() {
    if (!canCheckout) return;
    closeCart();
    navigate('/finalizar');
  }

  function handleClearCart() {
    clearCart();
    setConfirmingClear(false);
    showToast('Carrinho esvaziado', { variant: 'info' });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
    >
      <button
        type="button"
        aria-label="Fechar carrinho"
        onClick={closeCart}
        className="animate-fade-in fixed inset-0 bg-black/75 backdrop-blur-xs"
      />

      <aside className="animate-slide-in-right relative z-10 flex h-full w-full max-w-md flex-col border-l border-[#2B2B2B] bg-[#101010] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#242424] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFC400]/15 text-[#FFC400]">
              <ShoppingBag className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="cart-drawer-title"
                className="font-display text-base font-extrabold text-white"
              >
                Seu Carrinho
              </h2>
              <p className="text-xs text-[#A5A5A5]">
                {totals.itemsCount}{' '}
                {totals.itemsCount === 1 ? 'item adicionado' : 'itens adicionados'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {cart.items.length > 0 && !confirmingClear && (
              <button
                type="button"
                onClick={() => setConfirmingClear(true)}
                aria-label="Limpar carrinho"
                className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#2B2B2B] bg-[#181818] px-2.5 text-xs font-semibold text-[#A5A5A5] transition hover:border-red-500/40 hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Limpar
              </button>
            )}

            <button
              type="button"
              onClick={closeCart}
              aria-label="Fechar carrinho"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#2B2B2B] bg-[#181818] text-[#A5A5A5] transition hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {confirmingClear && cart.items.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-b border-red-500/25 bg-red-950/30 px-5 py-3 text-xs">
            <span className="text-red-200">Remover todos os itens do carrinho?</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmingClear(false)}
                className="rounded-lg bg-[#242424] px-2.5 py-1 font-semibold text-white hover:bg-[#303030]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleClearCart}
                className="rounded-lg bg-red-500 px-2.5 py-1 font-bold text-white hover:bg-red-600"
              >
                Sim, limpar
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          {cart.items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#2A2A2A] bg-[#171717] text-[#FFC400]">
                <ShoppingBag className="h-8 w-8" />
              </div>
              <h3 className="font-display mt-4 text-lg font-bold text-white">
                Seu carrinho está vazio
              </h3>
              <p className="mt-1.5 max-w-xs text-sm text-[#A5A5A5]">
                Explore o cardápio da {settings.name} e adicione seus lanches,
                hambúrgueres, açaí ou porções favoritos.
              </p>
              <button
                type="button"
                onClick={() => {
                  closeCart();
                  navigate('/cardapio');
                }}
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#FFC400] px-5 py-3 text-sm font-extrabold text-[#090909] transition hover:bg-[#E5A900]"
              >
                Ver cardápio
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {cart.items.map((item) => (
                <CartItemRow
                  key={item.cartItemId}
                  item={item}
                  onUpdateQuantity={updateQuantity}
                  onRemove={removeItem}
                  onEdit={startEditingItem}
                />
              ))}
            </div>
          )}
        </div>

        {cart.items.length > 0 && (
          <div className="pb-safe border-t border-[#242424] bg-[#141414] px-5 py-4">
            <CartSummary
              totals={totals}
              fulfillmentMode={cart.fulfillmentMode}
              settings={settings}
              onChangeFulfillmentMode={setFulfillmentMode}
            />

            {isStoreClosed && (
              <div
                role="status"
                className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-200"
              >
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC400]" />
                <span>
                  A lanchonete está fechada no momento. Seus itens ficarão salvos, mas a
                  finalização está temporariamente indisponível.
                </span>
              </div>
            )}

            {belowMinimum && !isStoreClosed && (
              <div
                role="status"
                className="mt-3 flex items-start gap-2 rounded-xl border border-[#FFC400]/35 bg-[#FFC400]/10 px-3 py-2.5 text-xs text-[#FFC400]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Pedido mínimo de {formatBRL(settings.minimumOrder)}. Adicione mais{' '}
                  {formatBRL(settings.minimumOrder - totals.subtotal)} para finalizar.
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={handleProceedToCheckout}
              disabled={!canCheckout}
              className={`mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-extrabold transition active:scale-[0.98] ${
                canCheckout
                  ? 'bg-[#FFC400] text-[#090909] shadow-lg shadow-[#FFC400]/15 hover:bg-[#E5A900]'
                  : 'cursor-not-allowed bg-[#2A2A2A] text-[#8E8E8E]'
              }`}
            >
              {isStoreClosed ? (
                <>
                  <Clock className="h-4.5 w-4.5" />
                  <span>Lanchonete fechada no momento</span>
                </>
              ) : belowMinimum ? (
                <span>Pedido mínimo: {formatBRL(settings.minimumOrder)}</span>
              ) : (
                <>
                  <span>Finalizar pedido • {formatBRL(totals.total)}</span>
                  <ArrowRight className="h-4.5 w-4.5" />
                </>
              )}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
