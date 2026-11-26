import { MapPin, Phone, Truck, Clock, MessageCircle, CreditCard } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCatalog } from '../../contexts/CatalogContext';
import { formatBRL } from '../../utils/currency';
import { buildWhatsAppSupportUrl } from '../../utils/whatsapp';

export function Footer() {
  const { settings, hasLoaded, categories } = useCatalog();
  const supportUrl = buildWhatsAppSupportUrl(settings);

  return (
    <footer
      id="informacoes"
      className="mt-14 scroll-mt-24 border-t border-[#222222] bg-[#0D0D0D] pb-28 pt-10 md:pb-12"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-12">
          {/* Identidade */}
          <div className="md:col-span-4">
            <img
              src={settings.logoUrl}
              alt={settings.name}
              className="h-14 w-auto object-contain"
            />
            {settings.slogan && (
              <p className="mt-3 text-sm font-medium text-[#FFC400]">
                {settings.slogan}
              </p>
            )}
            <p className="mt-2 max-w-xs text-xs leading-relaxed text-[#A5A5A5]">
              Monte seu pedido diretamente pelo catálogo digital conectado ao nosso
              sistema e encaminhe com rapidez pelo WhatsApp.
            </p>
          </div>

          {/* Informações reais da API */}
          <div className="md:col-span-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">
              Informações e Atendimento
            </h3>
            <ul className="mt-4 space-y-3 text-sm text-[#D0D0D0]">
              {hasLoaded && (
                <li className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC400]" />
                  <span>
                    {settings.isOpen
                      ? 'Aberta e recebendo pedidos'
                      : 'Fechada no momento (pedidos temporariamente indisponíveis)'}
                  </span>
                </li>
              )}

              {(settings.address || settings.cityState) && (
                <li className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC400]" />
                  <span>
                    {[settings.address, settings.cityState].filter(Boolean).join(' — ')}
                  </span>
                </li>
              )}

              {supportUrl && settings.whatsappDisplay && (
                <li className="flex items-start gap-2.5">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC400]" />
                  <a
                    href={supportUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition hover:text-[#FFC400]"
                  >
                    WhatsApp: {settings.whatsappDisplay}
                  </a>
                </li>
              )}

              {hasLoaded && (
                <li className="flex items-start gap-2.5">
                  <Truck className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC400]" />
                  <span>
                    {settings.acceptsDelivery
                      ? `Entrega: ${
                          settings.deliveryFee > 0 ? formatBRL(settings.deliveryFee) : 'Grátis'
                        }`
                      : 'Entrega indisponível'}
                    {settings.acceptsPickup ? ' • Retirada no balcão sem taxa' : ''}
                  </span>
                </li>
              )}

              {settings.paymentMethods.length > 0 && (
                <li className="flex items-start gap-2.5">
                  <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC400]" />
                  <span>
                    Pagamentos: {settings.paymentMethods.map((m) => m.label).join(' e ')}
                  </span>
                </li>
              )}
            </ul>
          </div>

          {/* Categorias vindas da API */}
          <div className="md:col-span-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">
              Cardápio
            </h3>
            <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm text-[#A5A5A5] md:grid-cols-1">
              {categories.map((category) => (
                <li key={category.id}>
                  <Link
                    to={`/categoria/${category.slug}`}
                    className="transition hover:text-[#FFC400]"
                  >
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-4 border-t border-[#1F1F1F] pt-6 sm:flex-row sm:items-center">
          <p className="text-xs text-[#7D7D7D]">
            © {new Date().getFullYear()} {settings.name}
            {settings.cityState ? ` • ${settings.cityState}` : ''}. Todos os direitos reservados.
          </p>

          {supportUrl && (
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full border border-[#303030] bg-[#151515] px-4 py-2 text-xs font-semibold text-white transition hover:border-[#FFC400]/60 hover:text-[#FFC400]"
            >
              <MessageCircle className="h-3.5 w-3.5 text-[#FFC400]" />
              Atendimento via WhatsApp
            </a>
          )}
        </div>
      </div>
    </footer>
  );
}
