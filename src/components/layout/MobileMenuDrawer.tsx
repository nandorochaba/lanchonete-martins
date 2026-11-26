import {
  X,
  Home,
  UtensilsCrossed,
  ClipboardList,
  MessageCircle,
  MapPin,
  Clock,
  Truck,
  ChevronRight,
  Store,
  CreditCard,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCatalog } from '../../contexts/CatalogContext';
import { useEscapeKey, useScrollLock } from '../../hooks/useModalBehavior';
import { formatBRL } from '../../utils/currency';
import { buildWhatsAppSupportUrl } from '../../utils/whatsapp';

interface MobileMenuDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function MobileMenuDrawer({ open, onClose }: MobileMenuDrawerProps) {
  const { settings, hasLoaded, categories, getProductsByCategory } = useCatalog();

  useEscapeKey(open, onClose);
  useScrollLock(open);

  if (!open) return null;

  const supportUrl = buildWhatsAppSupportUrl(settings);

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Menu de navegação"
    >
      <button
        type="button"
        aria-label="Fechar menu"
        onClick={onClose}
        className="animate-fade-in fixed inset-0 bg-black/75 backdrop-blur-xs"
      />

      <aside className="relative z-10 flex h-full w-[86%] max-w-sm flex-col border-r border-[#2A2A2A] bg-[#0F0F0F] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#242424] px-5 py-4">
          <Link to="/" onClick={onClose} className="flex items-center">
            <img
              src={settings.logoUrl}
              alt={settings.name}
              className="h-11 w-auto object-contain"
            />
          </Link>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar menu"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#2B2B2B] bg-[#181818] text-[#A5A5A5] transition hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-5">
          <div className="space-y-1">
            <Link
              to="/"
              onClick={onClose}
              className="flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold text-white transition hover:bg-[#1B1B1B]"
            >
              <Home className="h-4.5 w-4.5 text-[#FFC400]" />
              Início
            </Link>
            <Link
              to="/cardapio"
              onClick={onClose}
              className="flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold text-white transition hover:bg-[#1B1B1B]"
            >
              <UtensilsCrossed className="h-4.5 w-4.5 text-[#FFC400]" />
              Cardápio Completo
            </Link>
            <Link
              to="/meus-pedidos"
              onClick={onClose}
              className="flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold text-white transition hover:bg-[#1B1B1B]"
            >
              <ClipboardList className="h-4.5 w-4.5 text-[#FFC400]" />
              Meus Pedidos
            </Link>
          </div>

          {categories.length > 0 && (
            <div className="mt-6">
              <p className="px-3.5 text-xs font-bold uppercase tracking-wider text-[#A5A5A5]">
                Categorias ({categories.length})
              </p>
              <div className="mt-2 space-y-1">
                {categories.map((category) => {
                  const count = getProductsByCategory(category.id).length;
                  return (
                    <Link
                      key={category.id}
                      to={`/categoria/${category.slug}`}
                      onClick={onClose}
                      className="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm text-[#E5E5E5] transition hover:bg-[#1A1A1A] hover:text-[#FFC400]"
                    >
                      <span className="truncate font-medium">{category.name}</span>
                      <span className="flex items-center gap-1.5 text-xs text-[#8A8A8A]">
                        {count}
                        <ChevronRight className="h-3.5 w-3.5" />
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* Informações reais vindas da API */}
          {hasLoaded && (
            <div className="mt-6 rounded-2xl border border-[#262626] bg-[#151515] p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#FFC400]">
                Informações
              </p>
              <ul className="mt-3 space-y-2.5 text-xs text-[#C7C7C7]">
                <li className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC400]" />
                  <span>
                    Status:{' '}
                    <strong className={settings.isOpen ? 'text-emerald-300' : 'text-amber-300'}>
                      {settings.isOpen ? 'Aberta para pedidos' : 'Fechada no momento'}
                    </strong>
                  </span>
                </li>

                {(settings.address || settings.cityState) && (
                  <li className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC400]" />
                    <span>
                      {[settings.address, settings.cityState].filter(Boolean).join(' — ')}
                    </span>
                  </li>
                )}

                {settings.acceptsDelivery && (
                  <li className="flex items-start gap-2.5">
                    <Truck className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC400]" />
                    <span>
                      Entrega:{' '}
                      {settings.deliveryFee > 0 ? formatBRL(settings.deliveryFee) : 'Grátis'}
                    </span>
                  </li>
                )}

                {settings.acceptsPickup && (
                  <li className="flex items-start gap-2.5">
                    <Store className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC400]" />
                    <span>Retirada no balcão disponível</span>
                  </li>
                )}

                {settings.paymentMethods.length > 0 && (
                  <li className="flex items-start gap-2.5">
                    <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC400]" />
                    <span>
                      Pagamentos:{' '}
                      {settings.paymentMethods.map((m) => m.label).join(' e ')}
                    </span>
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>

        {supportUrl && (
          <div className="border-t border-[#242424] p-4">
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FFC400] px-4 py-3 text-sm font-bold text-[#090909] transition hover:bg-[#E5A900] active:scale-[0.99]"
            >
              <MessageCircle className="h-4.5 w-4.5" />
              WhatsApp {settings.whatsappDisplay ? `(${settings.whatsappDisplay})` : ''}
            </a>
          </div>
        )}
      </aside>
    </div>
  );
}
