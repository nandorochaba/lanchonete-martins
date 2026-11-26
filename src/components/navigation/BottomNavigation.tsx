import { Home, List, ClipboardCheck, Headphones, Info } from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import { useCatalog } from '../../contexts/CatalogContext';
import { buildWhatsAppSupportUrl } from '../../utils/whatsapp';

export function BottomNavigation() {
  const { settings } = useCatalog();
  const location = useLocation();
  const supportUrl = buildWhatsAppSupportUrl(settings);

  const isMenuRoute =
    location.pathname.startsWith('/cardapio') ||
    location.pathname.startsWith('/categoria') ||
    location.pathname.startsWith('/produto');

  return (
    <nav
      aria-label="Navegação inferior"
      className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-[#262626] bg-[#111111]/95 backdrop-blur-lg md:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-4">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition ${
              isActive ? 'text-[#FFC400]' : 'text-[#A5A5A5] hover:text-white'
            }`
          }
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <span className="absolute top-0 h-0.5 w-10 rounded-full bg-[#FFC400]" />
              )}
              <Home className="h-5 w-5" />
              <span>Início</span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/cardapio"
          className={`relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition ${
            isMenuRoute ? 'text-[#FFC400]' : 'text-[#A5A5A5] hover:text-white'
          }`}
        >
          {isMenuRoute && (
            <span className="absolute top-0 h-0.5 w-10 rounded-full bg-[#FFC400]" />
          )}
          <List className="h-5 w-5" />
          <span>Cardápio</span>
        </NavLink>

        <NavLink
          to="/meus-pedidos"
          className={({ isActive }) =>
            `relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition ${
              isActive ? 'text-[#FFC400]' : 'text-[#A5A5A5] hover:text-white'
            }`
          }
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <span className="absolute top-0 h-0.5 w-10 rounded-full bg-[#FFC400]" />
              )}
              <ClipboardCheck className="h-5 w-5" />
              <span>Meus Pedidos</span>
            </>
          )}
        </NavLink>

        {supportUrl ? (
          <a
            href={supportUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Falar com ${settings.name} no WhatsApp`}
            className="flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold text-[#A5A5A5] transition hover:text-[#FFC400]"
          >
            <Headphones className="h-5 w-5" />
            <span>Suporte</span>
          </a>
        ) : (
          <a
            href="/#informacoes"
            aria-label="Ver informações da lanchonete"
            className="flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold text-[#A5A5A5] transition hover:text-[#FFC400]"
          >
            <Info className="h-5 w-5" />
            <span>Info</span>
          </a>
        )}
      </div>
    </nav>
  );
}
