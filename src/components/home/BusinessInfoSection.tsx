import {
  MapPin,
  Phone,
  Truck,
  Clock,
  CreditCard,
  Store,
  Instagram,
} from 'lucide-react';
import { useCatalog } from '../../contexts/CatalogContext';
import { formatBRL } from '../../utils/currency';
import { buildWhatsAppSupportUrl } from '../../utils/whatsapp';

function formatTime(t: string | null): string {
  if (!t) return '';
  return t.slice(0, 5);
}

export function BusinessInfoSection() {
  const { settings, hasLoaded } = useCatalog();
  const supportUrl = buildWhatsAppSupportUrl(settings);

  if (!hasLoaded) return null;

  const configuredOpenDays = settings.businessHours.filter(
    (h) => !h.isClosed && (h.opensAt || h.deliveryOpensAt)
  );

  const etaDelivery =
    settings.deliveryEtaMin && settings.deliveryEtaMax
      ? `${settings.deliveryEtaMin} a ${settings.deliveryEtaMax} min`
      : settings.estimatedDeliveryMinutes
        ? `${settings.estimatedDeliveryMinutes} min`
        : null;

  return (
    <section
      id="informacoes"
      aria-labelledby="business-info-heading"
      className="mt-12 scroll-mt-24 rounded-3xl border border-[#262626] bg-[#141414] p-5 sm:p-7"
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="business-info-heading"
              className="font-display text-base font-extrabold text-white sm:text-lg"
            >
              Informações da Lanchonete
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                settings.isOpen
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  settings.isOpen ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              {settings.isOpen ? 'Aberta' : 'Fechada no momento'}
            </span>
          </div>

          <p className="mt-0.5 text-xs text-[#A5A5A5] sm:text-sm">
            {settings.name}
            {settings.cityState ? ` — ${settings.cityState}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {supportUrl && (
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-[#FFC400]/35 bg-[#FFC400]/10 px-4 py-2 text-xs font-bold text-[#FFC400] transition hover:bg-[#FFC400] hover:text-[#090909] sm:text-sm"
            >
              <Phone className="h-4 w-4" />
              WhatsApp{settings.whatsappDisplay ? `: ${settings.whatsappDisplay}` : ''}
            </a>
          )}

          {settings.instagramUrl && (
            <a
              href={settings.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-[#303030] bg-[#1A1A1A] px-3.5 py-2 text-xs font-semibold text-white transition hover:border-[#FFC400]/50 hover:text-[#FFC400]"
            >
              <Instagram className="h-4 w-4" />
              Instagram
            </a>
          )}
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {/* Modalidades & Entrega */}
        <div className="flex items-start gap-3 rounded-2xl border border-[#242424] bg-[#191919] p-4">
          <Truck className="mt-0.5 h-5 w-5 shrink-0 text-[#FFC400]" />
          <div className="text-xs sm:text-sm">
            <p className="text-xs font-bold uppercase tracking-wider text-[#A5A5A5]">
              Entrega e Retirada
            </p>
            {settings.acceptsDelivery && (
              <p className="mt-1 font-semibold text-white">
                Entrega:{' '}
                <span className="text-[#FFC400]">
                  {settings.deliveryFee > 0 ? formatBRL(settings.deliveryFee) : 'Grátis'}
                </span>
              </p>
            )}
            {settings.acceptsPickup && (
              <p className="mt-0.5 flex items-center gap-1 text-xs text-[#C4C4C4]">
                <Store className="h-3.5 w-3.5 text-[#FFC400]" />
                Retirada no balcão disponível
              </p>
            )}
            {settings.minimumOrder > 0 && (
              <p className="mt-0.5 text-xs text-[#A5A5A5]">
                Pedido mínimo: {formatBRL(settings.minimumOrder)}
              </p>
            )}
            {etaDelivery && (
              <p className="mt-0.5 text-xs text-[#A5A5A5]">
                Previsão de entrega: {etaDelivery}
              </p>
            )}
            {settings.deliveryInstructions && (
              <p className="mt-1 text-xs text-[#A5A5A5]">{settings.deliveryInstructions}</p>
            )}
          </div>
        </div>

        {/* Pagamentos aceitos pela API */}
        <div className="flex items-start gap-3 rounded-2xl border border-[#242424] bg-[#191919] p-4">
          <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-[#FFC400]" />
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#A5A5A5]">
              Pagamentos Aceitos
            </p>
            {settings.paymentMethods.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {settings.paymentMethods.map((method) => (
                  <span
                    key={method.id}
                    className="rounded-lg border border-[#303030] bg-[#141414] px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    {method.label}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-xs text-[#A5A5A5]">
                A combinar no atendimento pelo WhatsApp
              </p>
            )}
            <p className="mt-1.5 text-xs text-[#9A9A9A]">
              Pedidos recebidos exclusivamente via WhatsApp.
            </p>
          </div>
        </div>

        {/* Endereço ou Horários */}
        <div className="flex items-start gap-3 rounded-2xl border border-[#242424] bg-[#191919] p-4 sm:col-span-2 lg:col-span-1">
          {settings.address || settings.cityState ? (
            <>
              <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#FFC400]" />
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#A5A5A5]">
                  Localização
                </p>
                {settings.address && (
                  <p className="mt-1 text-sm font-semibold text-white">
                    {settings.address}
                  </p>
                )}
                {settings.cityState && (
                  <p className="text-xs text-[#A5A5A5]">{settings.cityState}</p>
                )}
              </div>
            </>
          ) : (
            <>
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#FFC400]" />
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#A5A5A5]">
                  Funcionamento
                </p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {settings.isOpen ? 'Recebendo pedidos agora' : 'Fechada temporariamente'}
                </p>
                <p className="mt-0.5 text-xs text-[#A5A5A5]">
                  {configuredOpenDays.length > 0
                    ? 'Confira os horários configurados abaixo.'
                    : 'Horários de funcionamento ainda não cadastrados.'}
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Horários de funcionamento retornados pelo banco (exibidos somente quando cadastrados) */}
      {configuredOpenDays.length > 0 && (
        <div className="mt-4 rounded-2xl border border-[#242424] bg-[#191919] p-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#A5A5A5]">
            <Clock className="h-4 w-4 text-[#FFC400]" />
            <span>Horários de Funcionamento</span>
          </div>
          <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
            {settings.businessHours.map((hour) => {
              const storeStart = formatTime(hour.opensAt || hour.deliveryOpensAt);
              const storeEnd = formatTime(hour.closesAt || hour.deliveryClosesAt);
              const delivStart = formatTime(hour.deliveryOpensAt || hour.opensAt);
              const delivEnd = formatTime(hour.deliveryClosesAt || hour.closesAt);
              const hasDifferentDelivery =
                Boolean(delivStart) && (delivStart !== storeStart || delivEnd !== storeEnd);

              return (
                <div
                  key={hour.weekday}
                  className="flex flex-col gap-1 rounded-xl border border-[#262626] bg-[#141414] px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <dt className="font-semibold text-white">{hour.dayName}</dt>
                    <dd className="tabular-nums text-[#C4C4C4]">
                      {hour.isClosed || (!storeStart && !delivStart) ? (
                        <span className="text-[#7F7F7F]">Fechado</span>
                      ) : (
                        <span>
                          {storeStart}
                          {storeEnd ? ` – ${storeEnd}` : ''}
                        </span>
                      )}
                    </dd>
                  </div>
                  {!hour.isClosed && hasDifferentDelivery && (
                    <p className="text-[11px] tabular-nums text-[#FFC400]">
                      Delivery: {delivStart}
                      {delivEnd ? ` – ${delivEnd}` : ''}
                    </p>
                  )}
                </div>
              );
            })}
          </dl>
        </div>
      )}
    </section>
  );
}
