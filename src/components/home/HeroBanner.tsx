import { ArrowRight, Clock, MapPin, Store, Truck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCatalog } from '../../contexts/CatalogContext';
import { formatBRL } from '../../utils/currency';

export function HeroBanner() {
  const { settings, hasLoaded } = useCatalog();

  const etaText =
    settings.deliveryEtaMin && settings.deliveryEtaMax
      ? `${settings.deliveryEtaMin}–${settings.deliveryEtaMax} min`
      : settings.estimatedDeliveryMinutes
        ? `~${settings.estimatedDeliveryMinutes} min`
        : null;

  return (
    <section
      aria-label={`Apresentação ${settings.name}`}
      className="relative overflow-hidden border-b border-[#222222] bg-[#090909]"
    >
      {/* Foto hero posicionada à direita com transição escura refinada */}
      <div className="pointer-events-none absolute inset-0">
        <img
          src={settings.coverImageUrl}
          alt={`Especialidades da ${settings.name}`}
          loading="eager"
          decoding="sync"
          className="h-full w-full object-cover object-right opacity-95 sm:object-[78%_center] lg:object-right"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#090909] via-[#090909]/82 via-42% to-transparent sm:via-[#090909]/72 sm:via-38% lg:via-[#090909]/65 lg:via-36%" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#090909] via-transparent to-[#090909]/30" />
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-16 bottom-0 h-28 w-44 -skew-x-12 bg-[#FFC400]/12 blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 h-1 w-28 bg-gradient-to-r from-[#FFC400] to-transparent"
      />

      <div className="relative mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-10 lg:px-8 lg:py-14">
        <div className="max-w-lg lg:max-w-xl">
          {/* Badges factuais vindos diretamente da API */}
          <div className="flex flex-wrap items-center gap-2">
            {hasLoaded && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold tracking-wide backdrop-blur-sm ${
                  settings.isOpen
                    ? 'border-emerald-500/35 bg-emerald-950/75 text-emerald-300'
                    : 'border-amber-500/35 bg-amber-950/75 text-amber-200'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    settings.isOpen ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                {settings.isOpen ? 'Aberta para pedidos' : 'Fechada no momento'}
              </span>
            )}

            {settings.cityState && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FFC400]/30 bg-[#151515]/85 px-3 py-1 text-[11px] font-semibold tracking-wide text-[#FFC400] backdrop-blur-sm">
                <MapPin className="h-3 w-3" />
                <span>{settings.cityState}</span>
              </span>
            )}
          </div>

          {/* Logotipo oficial + título acessível */}
          <div className="mt-3 sm:mt-4">
            <img
              src={settings.logoUrl}
              alt={settings.name}
              className="h-20 w-auto object-contain drop-shadow-[0_6px_24px_rgba(0,0,0,0.85)] sm:h-28 lg:h-32"
            />
            <h1 className="sr-only">{settings.name}</h1>
          </div>

          {/* Slogan retornado pela API (ou subtítulo neutro se ainda não configurado) */}
          <p className="font-display mt-2 text-lg font-bold tracking-tight text-white drop-shadow sm:text-2xl lg:text-[26px]">
            {settings.slogan || 'Cardápio digital e pedidos pelo WhatsApp'}
          </p>

          <div
            aria-hidden="true"
            className="mt-2 h-1 w-24 rounded-full bg-gradient-to-r from-[#FFC400] to-[#FFC400]/20"
          />

          {/* Informações comerciais factuais vindas do Supabase */}
          {hasLoaded && (
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-[#E2E2E2] sm:mt-5 sm:gap-2.5 sm:text-sm">
              {settings.acceptsDelivery && (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#2B2B2B] bg-[#141414]/85 px-3 py-1.5 backdrop-blur-sm">
                  <Truck className="h-3.5 w-3.5 text-[#FFC400]" />
                  Entrega:{' '}
                  <strong className="font-semibold text-[#FFC400]">
                    {settings.deliveryFee > 0 ? formatBRL(settings.deliveryFee) : 'Grátis'}
                  </strong>
                </span>
              )}

              {settings.acceptsPickup && (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#2B2B2B] bg-[#141414]/85 px-3 py-1.5 backdrop-blur-sm">
                  <Store className="h-3.5 w-3.5 text-[#FFC400]" />
                  Retirada no balcão
                </span>
              )}

              {etaText && (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#2B2B2B] bg-[#141414]/85 px-3 py-1.5 backdrop-blur-sm">
                  <Clock className="h-3.5 w-3.5 text-[#FFC400]" />
                  {etaText}
                </span>
              )}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3 sm:mt-6">
            <Link
              to="/cardapio"
              className="inline-flex items-center gap-2 rounded-xl bg-[#FFC400] px-5 py-3 text-sm font-extrabold text-[#090909] shadow-lg shadow-[#FFC400]/15 transition hover:bg-[#E5A900] active:scale-[0.98]"
            >
              Explorar cardápio
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
