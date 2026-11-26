import {
  MapPin,
  Store,
  Truck,
  User,
  Phone,
  CreditCard,
  ArrowRight,
  AlertCircle,
  MessageSquareText,
  Clock,
  Check,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type {
  BusinessSettings,
  Customer,
  DeliveryAddress,
  FulfillmentMode,
  PaymentMethodId,
} from '../../types';
import { formatBRL } from '../../utils/currency';
import { formatCepInput, formatPhoneInput } from '../../utils/search';

export interface CheckoutFormState {
  customer: Customer;
  address: DeliveryAddress;
  selectedPaymentMethodId: PaymentMethodId | null;
  customerNotes: string;
}

interface CheckoutFormProps {
  settings: BusinessSettings;
  fulfillmentMode: FulfillmentMode;
  onChangeFulfillmentMode: (mode: FulfillmentMode) => void;
  initialState: CheckoutFormState;
  onContinueToReview: (state: CheckoutFormState) => void;
  disabled?: boolean;
}

interface ValidationErrors {
  fullName?: string;
  phone?: string;
  street?: string;
  number?: string;
  neighborhood?: string;
  payment?: string;
}

export function CheckoutForm({
  settings,
  fulfillmentMode,
  onChangeFulfillmentMode,
  initialState,
  onContinueToReview,
  disabled = false,
}: CheckoutFormProps) {
  const [customer, setCustomer] = useState<Customer>(initialState.customer);
  const [address, setAddress] = useState<DeliveryAddress>(initialState.address);
  const [selectedPaymentId, setSelectedPaymentId] = useState<PaymentMethodId | null>(
    initialState.selectedPaymentMethodId
  );
  const [customerNotes, setCustomerNotes] = useState(initialState.customerNotes);
  const [errors, setErrors] = useState<ValidationErrors>({});

  const enabledPayments = settings.paymentMethods.filter((method) => method.enabled);
  const isStoreClosed = !settings.isOpen;
  const formBlocked = disabled || isStoreClosed;
  const canDeliveryNow = settings.acceptsDelivery && settings.deliveryOpenNow;
  const deliveryLockedBySchedule =
    settings.isOpen && settings.acceptsDelivery && !settings.deliveryOpenNow && settings.acceptsPickup;
  const effectiveMode: FulfillmentMode =
    !canDeliveryNow && settings.acceptsPickup ? 'pickup' : fulfillmentMode;
  const deliveryStartLabel = settings.deliveryOpensAt || '18:00';
  const deliveryEndLabel = settings.deliveryClosesAt || '23:00';

  function validate(): ValidationErrors {
    const nextErrors: ValidationErrors = {};

    if (customer.fullName.trim().length < 2) {
      nextErrors.fullName = 'Informe seu nome completo para identificarmos o pedido.';
    }

    const phoneDigits = customer.phone.replace(/\D/g, '');
    if (phoneDigits.length < 10) {
      nextErrors.phone = 'Informe um telefone válido com DDD (ex.: (34) 99999-9999).';
    }

    if (effectiveMode === 'delivery') {
      if (address.street.trim().length < 2) {
        nextErrors.street = 'Informe o nome da rua.';
      }
      if (address.number.trim().length < 1) {
        nextErrors.number = 'Informe o número (ou S/N).';
      }
      if (address.neighborhood.trim().length < 2) {
        nextErrors.neighborhood = 'Informe o bairro.';
      }
    }

    if (enabledPayments.length > 0 && !selectedPaymentId) {
      nextErrors.payment = 'Selecione a forma de pagamento desejada.';
    }

    return nextErrors;
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (formBlocked) return;

    const nextErrors = validate();
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    onContinueToReview({
      customer: {
        fullName: customer.fullName.trim(),
        phone: customer.phone.trim(),
      },
      address: {
        cep: address.cep.trim(),
        street: address.street.trim(),
        number: address.number.trim(),
        neighborhood: address.neighborhood.trim(),
        complement: address.complement.trim(),
        reference: address.reference.trim(),
      },
      selectedPaymentMethodId:
        enabledPayments.length > 0 ? selectedPaymentId : 'pix',
      customerNotes: customerNotes.trim(),
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {/* 1. Dados do Cliente */}
      <section className="rounded-2xl border border-[#282828] bg-[#151515] p-5">
        <div className="flex items-center gap-2.5">
          <User className="h-5 w-5 text-[#FFC400]" />
          <h2 className="font-display text-base font-extrabold text-white">
            Seus dados
          </h2>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="checkout-name" className="block text-xs font-semibold text-[#D4D4D4]">
              Nome completo <span className="text-[#FFC400]">*</span>
            </label>
            <input
              id="checkout-name"
              type="text"
              autoComplete="name"
              value={customer.fullName}
              onChange={(e) => {
                setCustomer((prev) => ({ ...prev, fullName: e.target.value }));
                if (errors.fullName) setErrors((prev) => ({ ...prev, fullName: undefined }));
              }}
              aria-invalid={Boolean(errors.fullName)}
              aria-describedby={errors.fullName ? 'err-name' : undefined}
              placeholder="Como devemos te chamar?"
              className={`mt-1.5 h-11 w-full rounded-xl border bg-[#1C1C1C] px-3.5 text-sm text-white placeholder-[#787878] transition focus:outline-none ${
                errors.fullName
                  ? 'border-red-500/80 focus:border-red-400'
                  : 'border-[#303030] focus:border-[#FFC400]'
              }`}
            />
            {errors.fullName && (
              <p id="err-name" className="mt-1 flex items-center gap-1 text-xs text-red-400">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {errors.fullName}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="checkout-phone" className="block text-xs font-semibold text-[#D4D4D4]">
              Telefone / WhatsApp <span className="text-[#FFC400]">*</span>
            </label>
            <div className="relative mt-1.5">
              <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7F7F7F]" />
              <input
                id="checkout-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={customer.phone}
                onChange={(e) => {
                  setCustomer((prev) => ({
                    ...prev,
                    phone: formatPhoneInput(e.target.value),
                  }));
                  if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }));
                }}
                aria-invalid={Boolean(errors.phone)}
                aria-describedby={errors.phone ? 'err-phone' : undefined}
                placeholder="(34) 99999-9999"
                className={`h-11 w-full rounded-xl border bg-[#1C1C1C] pl-10 pr-3.5 text-sm text-white placeholder-[#787878] transition focus:outline-none ${
                  errors.phone
                    ? 'border-red-500/80 focus:border-red-400'
                    : 'border-[#303030] focus:border-[#FFC400]'
                }`}
              />
            </div>
            {errors.phone && (
              <p id="err-phone" className="mt-1 flex items-center gap-1 text-xs text-red-400">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {errors.phone}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* 2. Modalidade e Endereço */}
      <section className="rounded-2xl border border-[#282828] bg-[#151515] p-5">
        <div className="flex items-center gap-2.5">
          <MapPin className="h-5 w-5 text-[#FFC400]" />
          <h2 className="font-display text-base font-extrabold text-white">
            Como deseja receber?
          </h2>
        </div>

        {deliveryLockedBySchedule && (
          <div
            role="status"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-100"
          >
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC400]" />
            <p className="leading-relaxed">
              <strong className="font-bold text-[#FFC400]">
                Pedidos abertos para Retirada no balcão (grátis).
              </strong>{' '}
              O delivery funciona das <strong>{deliveryStartLabel}</strong> às{' '}
              <strong>{deliveryEndLabel}</strong> — a partir das {deliveryStartLabel}, a opção de
              entrega é liberada automaticamente aqui.
            </p>
          </div>
        )}

        {settings.acceptsDelivery && settings.acceptsPickup && (
          <div
            role="radiogroup"
            aria-label="Modalidade do pedido"
            className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2"
          >
            <button
              type="button"
              role="radio"
              disabled={!canDeliveryNow}
              aria-checked={effectiveMode === 'delivery'}
              onClick={() => {
                if (canDeliveryNow) onChangeFulfillmentMode('delivery');
              }}
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                !canDeliveryNow
                  ? 'cursor-not-allowed border-[#262626] bg-[#121212] opacity-60'
                  : effectiveMode === 'delivery'
                    ? 'border-[#FFC400] bg-[#FFC400]/10'
                    : 'border-[#2D2D2D] bg-[#1A1A1A] hover:border-[#444444]'
              }`}
            >
              {!canDeliveryNow ? (
                <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#8E8E8E]" />
              ) : (
                <Truck
                  className={`mt-0.5 h-5 w-5 shrink-0 ${
                    effectiveMode === 'delivery' ? 'text-[#FFC400]' : 'text-[#8E8E8E]'
                  }`}
                />
              )}
              <div>
                <p className="text-sm font-bold text-white">Entrega (Delivery)</p>
                {!canDeliveryNow ? (
                  <p className="mt-0.5 text-xs text-amber-300">
                    Disponível a partir das {deliveryStartLabel}
                  </p>
                ) : (
                  <p className="mt-0.5 text-xs text-[#A5A5A5]">
                    Taxa:{' '}
                    <strong className="text-[#FFC400]">
                      {settings.deliveryFee > 0 ? formatBRL(settings.deliveryFee) : 'Grátis'}
                    </strong>
                  </p>
                )}
              </div>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={effectiveMode === 'pickup'}
              onClick={() => onChangeFulfillmentMode('pickup')}
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                effectiveMode === 'pickup'
                  ? 'border-[#FFC400] bg-[#FFC400]/10'
                  : 'border-[#2D2D2D] bg-[#1A1A1A] hover:border-[#444444]'
              }`}
            >
              <Store
                className={`mt-0.5 h-5 w-5 shrink-0 ${
                  effectiveMode === 'pickup' ? 'text-[#FFC400]' : 'text-[#8E8E8E]'
                }`}
              />
              <div>
                <p className="text-sm font-bold text-white">Retirada no balcão</p>
                <p className="mt-0.5 text-xs text-emerald-400">
                  {deliveryLockedBySchedule
                    ? 'Disponível agora • Sem taxa de entrega'
                    : 'Sem taxa de entrega'}
                </p>
              </div>
            </button>
          </div>
        )}

        {effectiveMode === 'delivery' && canDeliveryNow ? (
          <div className="mt-5 grid gap-4 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <label htmlFor="addr-cep" className="block text-xs font-semibold text-[#D4D4D4]">
                CEP <span className="text-[#808080]">(opcional)</span>
              </label>
              <input
                id="addr-cep"
                type="text"
                inputMode="numeric"
                autoComplete="postal-code"
                value={address.cep}
                onChange={(e) =>
                  setAddress((prev) => ({ ...prev, cep: formatCepInput(e.target.value) }))
                }
                placeholder="00000-000"
                className="mt-1.5 h-11 w-full rounded-xl border border-[#303030] bg-[#1C1C1C] px-3.5 text-sm text-white placeholder-[#787878] focus:border-[#FFC400] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-8">
              <label htmlFor="addr-street" className="block text-xs font-semibold text-[#D4D4D4]">
                Rua / Avenida <span className="text-[#FFC400]">*</span>
              </label>
              <input
                id="addr-street"
                type="text"
                autoComplete="street-address"
                value={address.street}
                onChange={(e) => {
                  setAddress((prev) => ({ ...prev, street: e.target.value }));
                  if (errors.street) setErrors((prev) => ({ ...prev, street: undefined }));
                }}
                aria-invalid={Boolean(errors.street)}
                aria-describedby={errors.street ? 'err-street' : undefined}
                placeholder="Ex.: Rua Exemplo"
                className={`mt-1.5 h-11 w-full rounded-xl border bg-[#1C1C1C] px-3.5 text-sm text-white placeholder-[#787878] focus:outline-none ${
                  errors.street
                    ? 'border-red-500/80 focus:border-red-400'
                    : 'border-[#303030] focus:border-[#FFC400]'
                }`}
              />
              {errors.street && (
                <p id="err-street" className="mt-1 flex items-center gap-1 text-xs text-red-400">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  {errors.street}
                </p>
              )}
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="addr-number" className="block text-xs font-semibold text-[#D4D4D4]">
                Número <span className="text-[#FFC400]">*</span>
              </label>
              <input
                id="addr-number"
                type="text"
                value={address.number}
                onChange={(e) => {
                  setAddress((prev) => ({ ...prev, number: e.target.value }));
                  if (errors.number) setErrors((prev) => ({ ...prev, number: undefined }));
                }}
                aria-invalid={Boolean(errors.number)}
                aria-describedby={errors.number ? 'err-number' : undefined}
                placeholder="Ex.: 100"
                className={`mt-1.5 h-11 w-full rounded-xl border bg-[#1C1C1C] px-3.5 text-sm text-white placeholder-[#787878] focus:outline-none ${
                  errors.number
                    ? 'border-red-500/80 focus:border-red-400'
                    : 'border-[#303030] focus:border-[#FFC400]'
                }`}
              />
              {errors.number && (
                <p id="err-number" className="mt-1 flex items-center gap-1 text-xs text-red-400">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  {errors.number}
                </p>
              )}
            </div>

            <div className="sm:col-span-8">
              <label htmlFor="addr-neighborhood" className="block text-xs font-semibold text-[#D4D4D4]">
                Bairro <span className="text-[#FFC400]">*</span>
              </label>
              <input
                id="addr-neighborhood"
                type="text"
                list={
                  settings.deliveryNeighborhoods.length > 0
                    ? 'delivery-neighborhoods-list'
                    : undefined
                }
                value={address.neighborhood}
                onChange={(e) => {
                  setAddress((prev) => ({ ...prev, neighborhood: e.target.value }));
                  if (errors.neighborhood)
                    setErrors((prev) => ({ ...prev, neighborhood: undefined }));
                }}
                aria-invalid={Boolean(errors.neighborhood)}
                aria-describedby={errors.neighborhood ? 'err-neighborhood' : undefined}
                placeholder="Ex.: Centro"
                className={`mt-1.5 h-11 w-full rounded-xl border bg-[#1C1C1C] px-3.5 text-sm text-white placeholder-[#787878] focus:outline-none ${
                  errors.neighborhood
                    ? 'border-red-500/80 focus:border-red-400'
                    : 'border-[#303030] focus:border-[#FFC400]'
                }`}
              />
              {settings.deliveryNeighborhoods.length > 0 && (
                <datalist id="delivery-neighborhoods-list">
                  {settings.deliveryNeighborhoods.map((nb) => (
                    <option key={nb} value={nb} />
                  ))}
                </datalist>
              )}
              {errors.neighborhood && (
                <p id="err-neighborhood" className="mt-1 flex items-center gap-1 text-xs text-red-400">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  {errors.neighborhood}
                </p>
              )}
            </div>

            <div className="sm:col-span-6">
              <label htmlFor="addr-complement" className="block text-xs font-semibold text-[#D4D4D4]">
                Complemento <span className="text-[#808080]">(opcional)</span>
              </label>
              <input
                id="addr-complement"
                type="text"
                value={address.complement}
                onChange={(e) =>
                  setAddress((prev) => ({ ...prev, complement: e.target.value }))
                }
                placeholder="Casa, apto, fundos..."
                className="mt-1.5 h-11 w-full rounded-xl border border-[#303030] bg-[#1C1C1C] px-3.5 text-sm text-white placeholder-[#787878] focus:border-[#FFC400] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-6">
              <label htmlFor="addr-reference" className="block text-xs font-semibold text-[#D4D4D4]">
                Ponto de referência <span className="text-[#808080]">(opcional)</span>
              </label>
              <input
                id="addr-reference"
                type="text"
                value={address.reference}
                onChange={(e) =>
                  setAddress((prev) => ({ ...prev, reference: e.target.value }))
                }
                placeholder="Próximo a praça, mercado..."
                className="mt-1.5 h-11 w-full rounded-xl border border-[#303030] bg-[#1C1C1C] px-3.5 text-sm text-white placeholder-[#787878] focus:border-[#FFC400] focus:outline-none"
              />
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-[#2D2D2D] bg-[#1A1A1A] p-4 text-sm text-[#D4D4D4]">
            <p className="font-semibold text-white">Retirada no balcão</p>
            {settings.address || settings.cityState ? (
              <p className="mt-1 text-xs text-[#B5B5B5]">
                {[settings.address, settings.cityState].filter(Boolean).join(' — ')}
              </p>
            ) : (
              <p className="mt-1 text-xs text-[#B5B5B5]">
                Você retirará seu pedido diretamente na {settings.name}.
              </p>
            )}
          </div>
        )}
      </section>

      {/* 3. Forma de pagamento (lida dinamicamente da API: Pix / Dinheiro) */}
      <section className="rounded-2xl border border-[#282828] bg-[#151515] p-5">
        <div className="flex items-center gap-2.5">
          <CreditCard className="h-5 w-5 text-[#FFC400]" />
          <h2 className="font-display text-base font-extrabold text-white">
            Forma de pagamento <span className="text-[#FFC400]">*</span>
          </h2>
        </div>

        <div
          role="radiogroup"
          aria-label="Forma de pagamento"
          className="mt-4 grid gap-2.5 sm:grid-cols-2"
        >
          {enabledPayments.map((method) => {
            const isSelected = selectedPaymentId === method.id;
            return (
              <button
                key={method.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => {
                  setSelectedPaymentId(method.id);
                  if (errors.payment) setErrors((prev) => ({ ...prev, payment: undefined }));
                }}
                className={`flex items-start gap-3 rounded-xl border px-4 py-3.5 text-left transition ${
                  isSelected
                    ? 'border-[#FFC400] bg-[#FFC400]/10 text-white'
                    : 'border-[#2E2E2E] bg-[#1B1B1B] text-[#D4D4D4] hover:border-[#444444]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition ${
                    isSelected
                      ? 'border-[#FFC400] bg-[#FFC400]'
                      : 'border-[#5A5A5A] bg-transparent'
                  }`}
                >
                  {isSelected && <Check className="h-3 w-3 stroke-[3] text-[#090909]" />}
                </span>
                <div>
                  <p className="text-sm font-bold">{method.label}</p>
                  <p className="mt-0.5 text-xs text-[#A5A5A5]">{method.description}</p>
                </div>
              </button>
            );
          })}
        </div>

        {errors.payment && (
          <p className="mt-2 flex items-center gap-1 text-xs text-red-400">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {errors.payment}
          </p>
        )}
      </section>

      {/* 4. Observações gerais do pedido (`customer_notes`) */}
      <section className="rounded-2xl border border-[#282828] bg-[#151515] p-5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="checkout-notes"
            className="inline-flex items-center gap-2 text-sm font-bold text-white"
          >
            <MessageSquareText className="h-4.5 w-4.5 text-[#FFC400]" />
            Observações gerais do pedido{' '}
            <span className="font-normal text-[#8A8A8A]">(opcional)</span>
          </label>
          <span className="text-[11px] text-[#8A8A8A]">{customerNotes.length}/300</span>
        </div>

        <textarea
          id="checkout-notes"
          rows={2}
          maxLength={300}
          value={customerNotes}
          onChange={(e) => setCustomerNotes(e.target.value)}
          placeholder={
            selectedPaymentId === 'cash'
              ? 'Ex.: Preciso de troco para R$ 50,00; tocar campainha...'
              : 'Ex.: Enviar guardanapos extras, tocar interfone...'
          }
          className="mt-2.5 w-full resize-none rounded-xl border border-[#303030] bg-[#1C1C1C] px-3.5 py-2.5 text-sm text-white placeholder-[#787878] focus:border-[#FFC400] focus:outline-none"
        />
      </section>

      <button
        type="submit"
        disabled={formBlocked}
        className={`flex h-12 w-full items-center justify-center gap-2 rounded-xl px-6 text-sm font-extrabold transition active:scale-[0.98] sm:text-base ${
          formBlocked
            ? 'cursor-not-allowed bg-[#2A2A2A] text-[#8E8E8E]'
            : 'bg-[#FFC400] text-[#090909] shadow-lg shadow-[#FFC400]/15 hover:bg-[#E5A900]'
        }`}
      >
        {isStoreClosed ? (
          <>
            <Clock className="h-4.5 w-4.5" />
            <span>Pedidos indisponíveis — lanchonete fechada</span>
          </>
        ) : (
          <>
            <span>Revisar pedido</span>
            <ArrowRight className="h-4.5 w-4.5" />
          </>
        )}
      </button>
    </form>
  );
}
