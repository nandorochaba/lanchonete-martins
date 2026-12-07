import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Info,
  MapPin,
  MessageCircle,
  QrCode,
  RefreshCw,
  ShoppingBag,
  User,
} from 'lucide-react';
import { useState } from 'react';
import type {
  BusinessSettings,
  CartItem,
  CartTotals,
  CreatedOrderResult,
  Customer,
  DeliveryAddress,
  FulfillmentMode,
} from '../../types';
import { formatBRL } from '../../utils/currency';
import { formatDeliveryAddress } from '../../utils/whatsapp';
import { formatPhoneInput } from '../../utils/search';
import { sanitizeWhatsAppUrl } from '../../utils/urlSecurity';
import { WhatsAppButton } from './WhatsAppButton';

interface OrderReviewProps {
  settings: BusinessSettings;
  customer: Customer;
  fulfillmentMode: FulfillmentMode;
  address: DeliveryAddress | null;
  customerNotes: string;
  items: CartItem[];
  totals: CartTotals;
  paymentMethodLabel: string;
  isSubmitting: boolean;
  submitError: string | null;
  registeredOrder: CreatedOrderResult | null;
  onEditCustomer: () => void;
  onEditCart: () => void;
  onConfirmAndRegister: () => void;
  onCopyMessage: () => void;
  onCopyPixKey?: () => void;
  onStartNewOrder: () => void;
}

export function OrderReview({
  settings,
  customer,
  fulfillmentMode,
  address,
  customerNotes,
  items,
  totals,
  paymentMethodLabel,
  isSubmitting,
  submitError,
  registeredOrder,
  onEditCustomer,
  onEditCart,
  onConfirmAndRegister,
  onCopyMessage,
  onCopyPixKey,
  onStartNewOrder,
}: OrderReviewProps) {
  const [showMessagePreview, setShowMessagePreview] = useState(false);
  const [pixCopied, setPixCopied] = useState(false);

  const isRegistered = Boolean(registeredOrder);
  const isDirectGroupOrder = registeredOrder?.dispatchMode === 'group_direct';
  const isDirectGroupSent = Boolean(isDirectGroupOrder && registeredOrder?.kitchenDispatched !== false);
  const isDirectGroupMode = Boolean(settings.directGroupDispatch);
  const isStoreClosed = !settings.isOpen && !isRegistered;

  const etaText =
    fulfillmentMode === 'delivery'
      ? settings.deliveryEtaMin && settings.deliveryEtaMax
        ? `Previsão de entrega: ${settings.deliveryEtaMin} a ${settings.deliveryEtaMax} min`
        : 'Previsão de entrega: 30 a 50 min'
      : settings.pickupEtaMin
        ? `Retirada no balcão em cerca de ${settings.pickupEtaMin} min`
        : 'Retirada no balcão em cerca de 20 min';

  function handlePixCopyClick() {
    onCopyPixKey?.();
    setPixCopied(true);
    window.setTimeout(() => setPixCopied(false), 2500);
  }

  // Quando o pedido já foi registrado no backend, os valores definitivos vêm do PostgreSQL
  const finalSubtotal = registeredOrder ? registeredOrder.subtotal : totals.subtotal;
  const finalDeliveryFee = registeredOrder
    ? registeredOrder.deliveryFee
    : totals.deliveryFee;
  const finalTotal = registeredOrder ? registeredOrder.total : totals.total;

  return (
    <div className="space-y-5">
      {/* Estado: Pedido registrado com sucesso no backend */}
      {registeredOrder && isDirectGroupOrder && (
        <div
          role="status"
          className="animate-slide-up rounded-2xl border border-emerald-500/40 bg-emerald-950/35 p-5"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-400" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-extrabold text-white sm:text-lg">
                  {isDirectGroupSent
                    ? 'Pedido enviado para a cozinha!'
                    : 'Pedido registrado com sucesso!'}
                </h2>
                {registeredOrder.orderNumber && (
                  <span className="rounded-full bg-[#FFC400]/15 px-2.5 py-0.5 text-xs font-bold text-[#FFC400]">
                    #{registeredOrder.orderNumber}
                  </span>
                )}
              </div>

              <p className="mt-1.5 text-sm leading-relaxed text-[#E2E2E2]">
                {isDirectGroupSent ? (
                  <>
                    Seu pedido foi recebido pela equipe da <strong>{settings.name}</strong> (Total:{' '}
                    <strong className="text-[#FFC400]">{formatBRL(registeredOrder.total)}</strong>).{' '}
                    <span className="text-[#CFCFCF]">{etaText}.</span>
                  </>
                ) : (
                  <>
                    {registeredOrder.dispatchWarning ??
                      `Seu pedido foi salvo na ${settings.name} (Total: ${formatBRL(registeredOrder.total)}).`}{' '}
                    Se preferir, envie uma cópia pelo WhatsApp abaixo.
                  </>
                )}
              </p>

              {/* Bloco de Chave Pix na própria tela (quando pagamento = Pix) */}
              {registeredOrder.pixKey && (
                <div className="mt-4 rounded-xl border border-[#2F2F2F] bg-[#121212] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FFC400]">
                        <QrCode className="h-3.5 w-3.5" />
                        Chave Pix ({registeredOrder.pixKeyType || 'Celular'})
                      </p>
                      <p className="mt-1 break-all font-mono text-sm font-bold text-white">
                        {registeredOrder.pixKeyType === 'Celular'
                          ? formatPhoneInput(registeredOrder.pixKey)
                          : registeredOrder.pixKey}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handlePixCopyClick}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#FFC400]/45 bg-[#FFC400]/12 px-3 py-1.5 text-xs font-bold text-[#FFC400] transition hover:bg-[#FFC400] hover:text-[#090909]"
                    >
                      {pixCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Copiada!
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copiar chave Pix
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-[#A5A5A5]">
                    Faça o Pix no valor de <strong className="text-white">{formatBRL(registeredOrder.total)}</strong>. Se quiser, envie o comprovante pelo botão abaixo.
                  </p>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={onStartNewOrder}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#FFC400] px-4 py-2.5 text-xs font-extrabold text-[#090909] shadow-lg shadow-[#FFC400]/20 transition hover:bg-[#E5A900] sm:text-sm"
                >
                  Voltar ao cardápio
                </button>

                {(() => {
                  const safeWaUrl = sanitizeWhatsAppUrl(registeredOrder.whatsappUrl);
                  if (!safeWaUrl) return null;
                  return (
                    <a
                      href={safeWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl border border-[#363636] bg-[#181818] px-4 py-2.5 text-xs font-bold text-white transition hover:border-[#FFC400]/60 sm:text-sm"
                    >
                      <MessageCircle className="h-4 w-4 text-emerald-400" />
                      {!isDirectGroupSent
                        ? 'Enviar pedido no WhatsApp'
                        : registeredOrder.pixKey
                          ? 'Enviar comprovante no WhatsApp'
                          : 'Falar com a lanchonete'}
                    </a>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {registeredOrder && !isDirectGroupOrder && (
        <div
          role="status"
          className="animate-slide-up rounded-2xl border border-emerald-500/40 bg-emerald-950/35 p-5"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-400" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-extrabold text-white sm:text-lg">
                  Pedido registrado com sucesso!
                </h2>
                {registeredOrder.orderNumber && (
                  <span className="rounded-full bg-[#FFC400]/15 px-2.5 py-0.5 text-xs font-bold text-[#FFC400]">
                    #{registeredOrder.orderNumber}
                  </span>
                )}
              </div>

              <p className="mt-1.5 text-sm leading-relaxed text-[#E2E2E2]">
                Os valores foram calculados e confirmados pelo sistema da{' '}
                <strong>{settings.name}</strong> (Total:{' '}
                <strong className="text-[#FFC400]">{formatBRL(registeredOrder.total)}</strong>).
                Clique abaixo para encaminhar seu pedido no WhatsApp e aguardar o
                atendimento da equipe.
              </p>

              <div className="mt-4 flex flex-wrap gap-2.5">
                {(() => {
                  const safeWaUrl = sanitizeWhatsAppUrl(registeredOrder.whatsappUrl);
                  if (!safeWaUrl) return null;
                  return (
                    <a
                      href={safeWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl bg-[#FFC400] px-4 py-2.5 text-xs font-extrabold text-[#090909] shadow-lg shadow-[#FFC400]/20 transition hover:bg-[#E5A900] sm:text-sm"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Abrir pedido no WhatsApp
                    </a>
                  );
                })()}

                {registeredOrder.whatsappMessage && (
                  <button
                    type="button"
                    onClick={onCopyMessage}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#363636] bg-[#181818] px-4 py-2.5 text-xs font-bold text-white transition hover:border-[#FFC400]/60"
                  >
                    <Copy className="h-4 w-4 text-[#FFC400]" />
                    Copiar mensagem
                  </button>
                )}

                <button
                  type="button"
                  onClick={onStartNewOrder}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#303030] bg-transparent px-4 py-2.5 text-xs font-semibold text-[#CFCFCF] transition hover:bg-[#1E1E1E] hover:text-white"
                >
                  Voltar ao cardápio
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Estado: Falha ao registrar o pedido no backend */}
      {submitError && !isRegistered && (
        <div
          role="alert"
          className="animate-slide-up flex items-start gap-3 rounded-2xl border border-red-500/40 bg-red-950/45 p-4 text-sm text-red-100"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-white">Não foi possível registrar o pedido</p>
            <p className="mt-1 text-xs leading-relaxed text-red-200">{submitError}</p>
            {!isStoreClosed && (
              <button
                type="button"
                onClick={onConfirmAndRegister}
                disabled={isSubmitting}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-red-500 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-red-600 disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Tentar enviar novamente
              </button>
            )}
          </div>
        </div>
      )}

      {/* Dados do cliente + Entrega */}
      <div className="rounded-2xl border border-[#282828] bg-[#151515] p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-extrabold text-white">
            Dados do pedido
          </h2>
          {!isRegistered && !isSubmitting && (
            <button
              type="button"
              onClick={onEditCustomer}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#303030] bg-[#1D1D1D] px-3 py-1.5 text-xs font-semibold text-[#FFC400] transition hover:border-[#FFC400]"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Editar dados
            </button>
          )}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-[#242424] bg-[#1A1A1A] p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#A5A5A5]">
              <User className="h-3.5 w-3.5 text-[#FFC400]" />
              Cliente
            </p>
            <p className="mt-1.5 text-sm font-semibold text-white">{customer.fullName}</p>
            <p className="text-xs text-[#C4C4C4]">{customer.phone}</p>
          </div>

          <div className="rounded-xl border border-[#242424] bg-[#1A1A1A] p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#A5A5A5]">
              <MapPin className="h-3.5 w-3.5 text-[#FFC400]" />
              {fulfillmentMode === 'delivery' ? 'Entrega' : 'Retirada no balcão'}
            </p>
            {fulfillmentMode === 'delivery' && address ? (
              <>
                <p className="mt-1.5 text-sm font-semibold text-white">
                  {formatDeliveryAddress(address)}
                </p>
                {address.reference && (
                  <p className="mt-0.5 text-xs text-[#A5A5A5]">
                    Ref.: {address.reference}
                  </p>
                )}
              </>
            ) : (
              <p className="mt-1.5 text-sm font-semibold text-white">
                {settings.address
                  ? `${settings.address}${settings.cityState ? ` — ${settings.cityState}` : ''}`
                  : `Retirada presencial na ${settings.name}`}
              </p>
            )}
          </div>
        </div>

        <div className="mt-3 space-y-1.5 rounded-xl border border-[#242424] bg-[#1A1A1A] px-3.5 py-2.5 text-xs text-[#C4C4C4]">
          <p>
            <strong className="text-white">Pagamento:</strong> {paymentMethodLabel}
          </p>
          {customerNotes && (
            <p>
              <strong className="text-white">Observações gerais:</strong> {customerNotes}
            </p>
          )}
        </div>
      </div>

      {/* Itens do pedido */}
      <div className="rounded-2xl border border-[#282828] bg-[#151515] p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4.5 w-4.5 text-[#FFC400]" />
            <h2 className="font-display text-base font-extrabold text-white">
              Itens ({totals.itemsCount})
            </h2>
          </div>

          {!isRegistered && !isSubmitting && (
            <button
              type="button"
              onClick={onEditCart}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#303030] bg-[#1D1D1D] px-3 py-1.5 text-xs font-semibold text-[#FFC400] transition hover:border-[#FFC400]"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Alterar itens
            </button>
          )}
        </div>

        <ul className="mt-4 divide-y divide-[#252525]">
          {items.map((item) => (
            <li key={item.cartItemId} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">
                    <span className="text-[#FFC400]">{item.quantity}x</span>{' '}
                    {item.productName}
                    {item.selectedOption && (
                      <span className="font-semibold text-[#D4D4D4]">
                        {' '}
                        — {item.selectedOption.label}
                      </span>
                    )}
                  </p>

                  {item.selectedAddons.length > 0 && (
                    <ul className="mt-1 space-y-0.5 pl-4 text-xs text-[#A5A5A5]">
                      {item.selectedAddons.map((addon) => (
                        <li key={addon.id}>
                          + {addon.quantity > 1 ? `${addon.quantity}x ` : ''}
                          {addon.name} ({formatBRL(addon.price * addon.quantity)})
                        </li>
                      ))}
                    </ul>
                  )}

                  {item.notes && (
                    <p className="mt-1 text-xs italic text-[#B5B5B5]">
                      Observação: {item.notes}
                    </p>
                  )}
                </div>

                <span className="shrink-0 font-display text-sm font-extrabold tabular-nums text-[#FFC400]">
                  {formatBRL(item.subtotal)}
                </span>
              </div>
            </li>
          ))}
        </ul>

        <dl className="mt-4 space-y-2 border-t border-[#262626] pt-4 text-sm">
          <div className="flex justify-between text-[#C4C4C4]">
            <dt>Subtotal</dt>
            <dd className="font-semibold tabular-nums text-white">
              {formatBRL(finalSubtotal)}
            </dd>
          </div>
          <div className="flex justify-between text-[#C4C4C4]">
            <dt>
              {fulfillmentMode === 'delivery' ? 'Taxa de entrega' : 'Retirada no balcão'}
            </dt>
            <dd className="font-semibold tabular-nums text-white">
              {fulfillmentMode === 'delivery' && finalDeliveryFee > 0 ? (
                formatBRL(finalDeliveryFee)
              ) : (
                <span className="text-emerald-400">Grátis</span>
              )}
            </dd>
          </div>
          <div className="flex justify-between border-t border-[#2A2A2A] pt-2.5">
            <dt className="font-display text-base font-extrabold text-white">
              {isRegistered ? 'Total confirmado' : 'Total estimado'}
            </dt>
            <dd className="font-display text-xl font-extrabold tabular-nums text-[#FFC400]">
              {formatBRL(finalTotal)}
            </dd>
          </div>
        </dl>
      </div>

      {/* Pré-visualização da mensagem formatada (apenas no fluxo clássico ou fallback) */}
      {registeredOrder?.whatsappMessage && !isDirectGroupSent && (
        <div className="rounded-2xl border border-[#262626] bg-[#141414] p-4">
          <button
            type="button"
            onClick={() => setShowMessagePreview((prev) => !prev)}
            className="flex w-full items-center justify-between text-xs font-bold text-[#D4D4D4] transition hover:text-[#FFC400]"
          >
            <span>Ver mensagem gerada pelo servidor</span>
            <span>{showMessagePreview ? 'Ocultar' : 'Mostrar'}</span>
          </button>

          {showMessagePreview && (
            <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-xl border border-[#262626] bg-[#0C0C0C] p-3.5 font-mono text-xs leading-relaxed text-[#DCDCDC]">
              {registeredOrder.whatsappMessage}
            </pre>
          )}
        </div>
      )}

      {/* Ações finais antes do envio */}
      {!isRegistered && (
        <div className="space-y-3">
          {isStoreClosed ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200"
            >
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC400]" />
              <span>
                A {settings.name} está fechada no momento e não está aceitando novos
                pedidos.
              </span>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#2B2B2B] bg-[#151515] px-4 py-3 text-xs text-[#B5B5B5]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC400]" />
              <span>
                {isDirectGroupMode
                  ? `Ao finalizar, seu pedido será enviado diretamente para a cozinha da ${settings.name} com os preços oficiais do cardápio.`
                  : `Ao confirmar, seu pedido será validado e registrado no sistema da ${settings.name} com os preços oficiais do cardápio e encaminhado ao WhatsApp.`}
              </span>
            </div>
          )}

          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onEditCustomer}
              disabled={isSubmitting}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#303030] bg-[#181818] px-5 text-sm font-bold text-white transition hover:bg-[#222222] disabled:opacity-45"
            >
              <ArrowLeft className="h-4 w-4" />
              Voltar
            </button>

            <WhatsAppButton
              icon={isDirectGroupMode ? 'check' : 'whatsapp'}
              label={
                isStoreClosed
                  ? 'Lanchonete fechada no momento'
                  : isSubmitting
                    ? 'Enviando pedido...'
                    : isDirectGroupMode
                      ? `Finalizar pedido • ${formatBRL(totals.total)}`
                      : `Confirmar e enviar pelo WhatsApp • ${formatBRL(totals.total)}`
              }
              onClick={onConfirmAndRegister}
              loading={isSubmitting}
              disabled={items.length === 0 || isStoreClosed}
            />
          </div>
        </div>
      )}
    </div>
  );
}
