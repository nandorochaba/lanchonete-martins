import {
  ClipboardList,
  ExternalLink,
  RotateCcw,
  Trash2,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCart } from '../contexts/CartContext';
import { useCatalog } from '../contexts/CatalogContext';
import { useToast } from '../contexts/ToastContext';
import { formatBRL } from '../utils/currency';
import { buildWhatsAppSupportUrl, resolveOrderWhatsAppUrl } from '../utils/whatsapp';

export function OrdersPage() {
  const { localOrders, clearOrderHistory, reorderFromHistory } = useCart();
  const { settings } = useCatalog();
  const { showToast } = useToast();

  function formatDateTime(iso: string) {
    try {
      return new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 pb-8 pt-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Meus Pedidos
          </h1>
          <p className="mt-1 text-xs text-[#A5A5A5] sm:text-sm">
            Resumo dos pedidos dos últimos 7 dias neste dispositivo (telefone e endereço completo
            não ficam expostos).
          </p>
        </div>

        {localOrders.length > 0 && (
          <button
            type="button"
            onClick={() => {
              clearOrderHistory();
              showToast('Histórico local removido', { variant: 'info' });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#303030] bg-[#161616] px-3.5 py-2 text-xs font-semibold text-[#A5A5A5] transition hover:border-red-500/40 hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Limpar histórico
          </button>
        )}
      </div>

      {localOrders.length === 0 ? (
        <div className="mt-8 flex flex-col items-center justify-center rounded-3xl border border-[#262626] bg-[#141414] px-6 py-14 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#2B2B2B] bg-[#1B1B1B] text-[#FFC400]">
            <ClipboardList className="h-8 w-8" />
          </span>
          <h2 className="font-display mt-4 text-lg font-bold text-white">
            Nenhum pedido registrado ainda
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-[#A5A5A5]">
            Assim que você finalizar um pedido para a {settings.name}, ele será salvo
            aqui para consulta rápida ou reenvio pelo WhatsApp.
          </p>
          <Link
            to="/cardapio"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#FFC400] px-6 py-3 text-sm font-extrabold text-[#090909] transition hover:bg-[#E5A900]"
          >
            Explorar cardápio
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {localOrders.map((order) => (
            <article
              key={order.id}
              className="rounded-2xl border border-[#282828] bg-[#151515] p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#242424] pb-3.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-extrabold text-white">
                      Pedido #{order.orderNumber ?? order.id.slice(0, 8)}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      {order.status === 'confirmed'
                        ? 'Confirmado • Enviado para a cozinha'
                        : 'Registrado • Finalização no WhatsApp'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#9A9A9A]">
                    {formatDateTime(order.createdAt)} •{' '}
                    {order.fulfillmentMode === 'delivery'
                      ? 'Entrega'
                      : 'Retirada no balcão'}
                    {order.paymentMethodLabel ? ` • ${order.paymentMethodLabel}` : ''}
                  </p>
                </div>

                <span className="font-display text-lg font-extrabold tabular-nums text-[#FFC400]">
                  {formatBRL(order.total)}
                </span>
              </div>

              <ul className="mt-3 space-y-1.5 text-sm text-[#D8D8D8]">
                {order.items.map((item) => (
                  <li
                    key={item.cartItemId}
                    className="flex items-start justify-between gap-2 text-xs sm:text-sm"
                  >
                    <span>
                      <strong className="text-[#FFC400]">{item.quantity}x</strong>{' '}
                      {item.productName}
                      {item.selectedOption ? ` — ${item.selectedOption.label}` : ''}
                      {item.selectedAddons.length > 0 && (
                        <span className="text-[#9E9E9E]">
                          {' '}
                          (+ {item.selectedAddons.map((a) => a.name).join(', ')})
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 tabular-nums text-[#C4C4C4]">
                      {formatBRL(item.subtotal)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex flex-wrap gap-2.5 border-t border-[#242424] pt-4">
                <button
                  type="button"
                  onClick={() => {
                    const loadedCount = reorderFromHistory(order);
                    if (loadedCount > 0) {
                      showToast('Itens carregados no carrinho!');
                    } else {
                      showToast('Estes itens estão indisponíveis no momento.', {
                        variant: 'info',
                      });
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC400] px-4 py-2 text-xs font-extrabold text-[#090909] transition hover:bg-[#E5A900]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Colocar itens no carrinho
                </button>

                {(() => {
                  const waHref =
                    order.status === 'confirmed'
                      ? buildWhatsAppSupportUrl(settings) ?? ''
                      : resolveOrderWhatsAppUrl(order, settings);
                  if (!waHref) return null;
                  return (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#303030] bg-[#1B1B1B] px-4 py-2 text-xs font-bold text-white transition hover:border-[#FFC400]/60 hover:text-[#FFC400]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {order.status === 'confirmed' ? 'Falar no WhatsApp' : 'Reabrir no WhatsApp'}
                    </a>
                  );
                })()}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
