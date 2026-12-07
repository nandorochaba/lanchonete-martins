import { ArrowLeft, Clock, RefreshCw, ShoppingBag } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CartSummary } from '../components/cart/CartSummary';
import {
  CheckoutForm,
  type CheckoutFormState,
} from '../components/checkout/CheckoutForm';
import { OrderReview } from '../components/checkout/OrderReview';
import { useCart } from '../contexts/CartContext';
import { useCatalog } from '../contexts/CatalogContext';
import { useToast } from '../contexts/ToastContext';
import { catalogRepository } from '../services/catalogRepository';
import { MartinsApiError } from '../services/martinsApi';
import {
  isLocalOrderHistoryEnabled,
  setLocalOrderHistoryEnabled,
} from '../services/orderHistoryService';
import type { CartItem, CreatedOrderResult, FulfillmentMode, Order } from '../types';
import { formatBRL } from '../utils/currency';
import { sanitizeWhatsAppUrl } from '../utils/urlSecurity';
import {
  buildCreateOrderPayload,
  generateIdempotencyKey,
} from '../utils/whatsapp';

const DRAFT_STORAGE_KEY = 'lanchonete_martins_checkout_draft_v2';

const DEFAULT_FORM_STATE: CheckoutFormState = {
  customer: {
    fullName: '',
    phone: '',
  },
  address: {
    cep: '',
    street: '',
    number: '',
    neighborhood: '',
    complement: '',
    reference: '',
  },
  selectedPaymentMethodId: null,
  customerNotes: '',
};

function loadDraft(): CheckoutFormState {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return DEFAULT_FORM_STATE;
    const parsed = JSON.parse(raw) as Partial<CheckoutFormState>;
    return {
      customer: {
        fullName: parsed.customer?.fullName ?? '',
        phone: parsed.customer?.phone ?? '',
      },
      address: {
        cep: parsed.address?.cep ?? '',
        street: parsed.address?.street ?? '',
        number: parsed.address?.number ?? '',
        neighborhood: parsed.address?.neighborhood ?? '',
        complement: parsed.address?.complement ?? '',
        reference: parsed.address?.reference ?? '',
      },
      selectedPaymentMethodId: parsed.selectedPaymentMethodId ?? null,
      customerNotes: parsed.customerNotes ?? '',
    };
  } catch {
    return DEFAULT_FORM_STATE;
  }
}

export function CheckoutPage() {
  const {
    cart,
    totals,
    setFulfillmentMode,
    openCart,
    clearCart,
    recordRegisteredOrder,
  } = useCart();
  const { settings, hasLoaded, isLoading, refreshCatalog } = useCatalog();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState<'form' | 'review'>('form');
  const [formState, setFormState] = useState<CheckoutFormState>(() => loadDraft());
  const [saveHistoryLocally, setSaveHistoryLocally] = useState<boolean>(() =>
    isLocalOrderHistoryEnabled()
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [registeredResult, setRegisteredResult] = useState<CreatedOrderResult | null>(
    null
  );
  const [submittedSnapshot, setSubmittedSnapshot] = useState<{
    items: CartItem[];
    fulfillmentMode: FulfillmentMode;
  } | null>(null);

  // Chave de idempotência estável por tentativa de envio (evita pedidos duplicados em retentativas)
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());

  useEffect(() => {
    try {
      window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(formState));
    } catch {
      // Ignora
    }
  }, [formState]);

  // Se a loja estiver aberta apenas para retirada (antes do horário de delivery), trava em Retirada no balcão
  useEffect(() => {
    if (
      hasLoaded &&
      settings.isOpen &&
      !settings.deliveryOpenNow &&
      settings.acceptsPickup &&
      cart.fulfillmentMode === 'delivery'
    ) {
      setFulfillmentMode('pickup');
    }
  }, [
    hasLoaded,
    settings.isOpen,
    settings.deliveryOpenNow,
    settings.acceptsPickup,
    cart.fulfillmentMode,
    setFulfillmentMode,
  ]);

  const selectedPaymentMethod = useMemo(() => {
    if (!formState.selectedPaymentMethodId) return settings.paymentMethods[0] ?? null;
    return (
      settings.paymentMethods.find(
        (method) => method.enabled && method.id === formState.selectedPaymentMethodId
      ) ?? null
    );
  }, [formState.selectedPaymentMethodId, settings.paymentMethods]);

  const activeItems = submittedSnapshot ? submittedSnapshot.items : cart.items;
  const activeFulfillmentMode = submittedSnapshot
    ? submittedSnapshot.fulfillmentMode
    : cart.fulfillmentMode;

  const activeTotals = registeredResult
    ? {
        itemsCount: activeItems.reduce((sum, i) => sum + i.quantity, 0),
        subtotal: registeredResult.subtotal,
        deliveryFee: registeredResult.deliveryFee,
        total: registeredResult.total,
      }
    : totals;

  const isStoreClosed = hasLoaded && !settings.isOpen && !registeredResult;

  if (isLoading && !hasLoaded) {
    return (
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
        <div className="skeleton-shimmer h-9 w-56 rounded-xl" />
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="skeleton-shimmer h-96 rounded-2xl lg:col-span-8" />
          <div className="skeleton-shimmer h-72 rounded-2xl lg:col-span-4" />
        </div>
      </div>
    );
  }

  // Carrinho vazio (e nenhum pedido recém-registrado sendo exibido)
  if (cart.items.length === 0 && !registeredResult) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-14 text-center sm:px-6">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-[#2B2B2B] bg-[#151515] text-[#FFC400]">
          <ShoppingBag className="h-8 w-8" />
        </div>
        <h1 className="font-display mt-5 text-2xl font-extrabold text-white">
          Seu carrinho está vazio
        </h1>
        <p className="mt-2 text-sm text-[#A5A5A5]">
          Adicione pelo menos um produto do cardápio antes de finalizar o pedido.
        </p>
        <Link
          to="/cardapio"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#FFC400] px-6 py-3 text-sm font-extrabold text-[#090909] transition hover:bg-[#E5A900]"
        >
          Ir para o cardápio
        </Link>
      </div>
    );
  }

  function handleContinueToReview(nextState: CheckoutFormState) {
    setFormState(nextState);
    setSubmitError(null);
    // Nova revisão gera uma nova chave de idempotência para o novo conteúdo revisado
    idempotencyKeyRef.current = generateIdempotencyKey();
    setStep('review');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleConfirmAndRegister() {
    if (isSubmitting || cart.items.length === 0) return;

    if (!settings.isOpen) {
      setSubmitError('A lanchonete está fechada e não está aceitando pedidos agora.');
      return;
    }

    if (cart.fulfillmentMode === 'delivery' && !settings.deliveryOpenNow) {
      if (settings.acceptsPickup) {
        setFulfillmentMode('pickup');
        setSubmitError(
          `O delivery começa às ${settings.deliveryOpensAt || '18:00'}. Alteramos para Retirada no balcão (grátis) — confira e clique novamente para confirmar.`
        );
      } else {
        setSubmitError(
          `O delivery funciona das ${settings.deliveryOpensAt || '18:00'} às ${settings.deliveryClosesAt || '23:00'}.`
        );
      }
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const payload = buildCreateOrderPayload({
        customer: formState.customer,
        fulfillmentMode: cart.fulfillmentMode,
        address: cart.fulfillmentMode === 'delivery' ? formState.address : null,
        paymentMethod: selectedPaymentMethod?.id ?? 'pix',
        customerNotes: formState.customerNotes,
        idempotencyKey: idempotencyKeyRef.current,
        items: cart.items,
      });

      const result = await catalogRepository.createOrder(payload);

      const snapshotItems = [...cart.items];
      const snapshotMode = cart.fulfillmentMode;

      const isDirectGroup = result.dispatchMode === 'group_direct';
      const kitchenDispatched = isDirectGroup && result.kitchenDispatched !== false;

      const savedOrder: Order = {
        id: result.orderId,
        orderNumber: result.orderNumber,
        createdAt: result.createdAt,
        customer: formState.customer,
        fulfillmentMode: snapshotMode,
        address: snapshotMode === 'delivery' ? formState.address : null,
        customerNotes: formState.customerNotes,
        items: snapshotItems,
        subtotal: result.subtotal,
        deliveryFee: result.deliveryFee,
        total: result.total,
        paymentMethodLabel: selectedPaymentMethod?.label ?? null,
        whatsappMessage: result.whatsappMessage,
        whatsappUrl: result.whatsappUrl,
        status: kitchenDispatched ? 'confirmed' : 'registered_pending_whatsapp',
      };

      setSubmittedSnapshot({ items: snapshotItems, fulfillmentMode: snapshotMode });
      setRegisteredResult(result);
      if (saveHistoryLocally) {
        recordRegisteredOrder(savedOrder);
      }
      clearCart();
      try {
        window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignora
      }
      idempotencyKeyRef.current = generateIdempotencyKey();

      if (isDirectGroup) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (kitchenDispatched) {
          showToast('Pedido enviado para a cozinha!', {
            description: result.orderNumber
              ? `Pedido #${result.orderNumber} confirmado com sucesso.`
              : 'Seu pedido foi recebido pela nossa equipe.',
          });
        } else {
          showToast('Pedido registrado no sistema!', {
            description:
              result.dispatchWarning ??
              'Seu pedido foi salvo. Se desejar, confirme também pelo WhatsApp.',
            variant: 'info',
          });
        }
      } else {
        // Modo clássico: abre exclusivamente URL HTTPS oficial do WhatsApp retornada pelo backend
        const safeWaUrl = sanitizeWhatsAppUrl(result.whatsappUrl);
        if (safeWaUrl) {
          window.open(safeWaUrl, '_blank', 'noopener,noreferrer');
        }
        showToast('Pedido registrado com sucesso!', {
          description: 'Encaminhe a mensagem no WhatsApp para confirmar com a lanchonete.',
        });
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Não foi possível enviar seu pedido. Tente novamente.';
      setSubmitError(message);
      showToast('Falha ao enviar o pedido', {
        description: message,
        variant: 'error',
      });

      if (err instanceof MartinsApiError && err.isStoreClosed) {
        void refreshCatalog();
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCopyMessage() {
    if (!registeredResult?.whatsappMessage) return;
    try {
      await navigator.clipboard.writeText(registeredResult.whatsappMessage);
      showToast('Mensagem do pedido copiada!', { variant: 'info' });
    } catch {
      showToast('Não foi possível copiar automaticamente.', { variant: 'error' });
    }
  }

  async function handleCopyPixKey() {
    if (!registeredResult?.pixKey) return;
    try {
      await navigator.clipboard.writeText(registeredResult.pixKey);
      showToast('Chave Pix copiada!', {
        description: 'Cole no app do seu banco para finalizar o pagamento.',
      });
    } catch {
      showToast('Não foi possível copiar a chave Pix.', { variant: 'error' });
    }
  }

  function handleStartNewOrder() {
    setRegisteredResult(null);
    setSubmittedSnapshot(null);
    navigate('/');
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pb-8 pt-6 sm:px-6 lg:px-8">
      <div className="mb-6">
        <Link
          to="/cardapio"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A5A5A5] transition hover:text-[#FFC400]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Continuar escolhendo
        </Link>

        <h1 className="font-display mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          Finalizar Pedido
        </h1>

        <ol className="mt-4 flex items-center gap-2 text-xs font-bold">
          <li
            className={`flex items-center gap-2 rounded-full px-3.5 py-1.5 ${
              step === 'form'
                ? 'bg-[#FFC400] text-[#090909]'
                : 'bg-[#1F1F1F] text-[#CFCFCF]'
            }`}
          >
            <span>1. Dados e entrega</span>
          </li>
          <span className="h-px w-6 bg-[#303030]" aria-hidden="true" />
          <li
            className={`flex items-center gap-2 rounded-full px-3.5 py-1.5 ${
              step === 'review'
                ? 'bg-[#FFC400] text-[#090909]'
                : 'bg-[#1F1F1F] text-[#8E8E8E]'
            }`}
          >
            <span>
              {settings.directGroupDispatch ? '2. Revisão e confirmação' : '2. Revisão e WhatsApp'}
            </span>
          </li>
        </ol>
      </div>

      {/* Bloqueio explícito quando a lanchonete estiver fechada (`is_open === false`) */}
      {isStoreClosed && (
        <div
          role="alert"
          className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-500/40 bg-amber-500/12 p-5"
        >
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-6 w-6 shrink-0 text-[#FFC400]" />
            <div>
              <h2 className="font-display text-base font-extrabold text-white">
                Pedidos temporariamente indisponíveis
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-amber-100/90 sm:text-sm">
                A {settings.name} está fechada no momento. Seu carrinho foi mantido salvo
                para quando abrirmos novamente.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void refreshCatalog()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#FFC400]/50 bg-[#151515] px-4 py-2 text-xs font-bold text-[#FFC400] transition hover:bg-[#FFC400] hover:text-[#090909]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Verificar se abriu
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 xl:col-span-8">
          {step === 'form' ? (
            <CheckoutForm
              settings={settings}
              fulfillmentMode={cart.fulfillmentMode}
              onChangeFulfillmentMode={setFulfillmentMode}
              initialState={formState}
              onContinueToReview={handleContinueToReview}
              disabled={isStoreClosed}
            />
          ) : (
            <OrderReview
              settings={settings}
              customer={formState.customer}
              fulfillmentMode={activeFulfillmentMode}
              address={activeFulfillmentMode === 'delivery' ? formState.address : null}
              customerNotes={formState.customerNotes}
              items={activeItems}
              totals={activeTotals}
              paymentMethodLabel={selectedPaymentMethod?.label ?? 'Pix'}
              isSubmitting={isSubmitting}
              submitError={submitError}
              registeredOrder={registeredResult}
              onEditCustomer={() => setStep('form')}
              onEditCart={openCart}
              onConfirmAndRegister={handleConfirmAndRegister}
              onCopyMessage={handleCopyMessage}
              onCopyPixKey={handleCopyPixKey}
              onStartNewOrder={handleStartNewOrder}
            />
          )}
        </div>

        <aside className="lg:col-span-5 xl:col-span-4">
          <div className="sticky top-24 rounded-2xl border border-[#282828] bg-[#151515] p-5">
            <div className="flex items-center justify-between gap-2 border-b border-[#242424] pb-3.5">
              <h2 className="font-display text-base font-extrabold text-white">
                Resumo do carrinho
              </h2>
              {!registeredResult && !isSubmitting && (
                <button
                  type="button"
                  onClick={openCart}
                  className="text-xs font-bold text-[#FFC400] hover:text-[#E5A900]"
                >
                  Editar itens
                </button>
              )}
            </div>

            <ul className="mt-3.5 max-h-64 space-y-2.5 overflow-y-auto pr-1 text-xs">
              {activeItems.map((item) => (
                <li
                  key={item.cartItemId}
                  className="flex items-start justify-between gap-2 text-[#D4D4D4]"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-white">
                      <span className="text-[#FFC400]">{item.quantity}x</span>{' '}
                      {item.productName}
                      {item.selectedOption && ` (${item.selectedOption.label})`}
                    </p>
                    {item.selectedAddons.length > 0 && (
                      <p className="line-clamp-2 text-[11px] text-[#9A9A9A]">
                        +{' '}
                        {item.selectedAddons
                          .map((a) => `${a.quantity > 1 ? `${a.quantity}x ` : ''}${a.name}`)
                          .join(', ')}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 font-bold tabular-nums text-white">
                    {formatBRL(item.subtotal)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-4 border-t border-[#242424] pt-4">
              <CartSummary
                totals={activeTotals}
                fulfillmentMode={activeFulfillmentMode}
                settings={settings}
                showModeToggle={false}
              />
            </div>

            {!registeredResult && (
              <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#242424] bg-[#101010] p-3 text-[11px] leading-relaxed text-[#A5A5A5]">
                <input
                  type="checkbox"
                  checked={saveHistoryLocally}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setSaveHistoryLocally(next);
                    setLocalOrderHistoryEnabled(next);
                  }}
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#FFC400]"
                />
                <span>
                  Salvar resumo do pedido em <strong className="text-[#D4D4D4]">Meus Pedidos</strong>{' '}
                  neste dispositivo (expira em 7 dias, sem expor telefone nem endereço).
                </span>
              </label>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
