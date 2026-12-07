import {
  Bell,
  Calendar,
  ChevronDown,
  Clock,
  Crown,
  ExternalLink,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  Shield,
  Store,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import { formatTimeBR, getOperationalClock } from '../../utils/datetime';
import { ROLE_LABELS } from '../../utils/permissions';

const ROUTE_SUBTITLES: Record<string, string> = {
  '/admin': 'Aqui está um resumo da sua lanchonete hoje.',
  '/admin/pedidos': 'Acompanhe e atualize os pedidos recebidos.',
  '/admin/cozinha': 'Acompanhe o preparo dos pedidos na cozinha.',
  '/admin/whatsapp': 'Conecte os WhatsApps da lanchonete e atenda seus clientes.',
  '/admin/cardapio': 'Cadastre e atualize categorias, produtos, preços e fotos.',
  '/admin/estoque': 'Controle ingredientes, entradas, saídas e alertas de reposição.',
  '/admin/financeiro': 'Acompanhe vendas, despesas, caixa e fechamento do dia.',
  '/admin/clientes': 'Consulte clientes, pedidos anteriores e recorrência.',
  '/admin/relatorios': 'Acompanhe os resultados da lanchonete e exporte planilhas.',
  '/admin/equipe': 'Gerencie quem pode acessar o painel e suas permissões.',
  '/admin/minha-loja': 'Horários de funcionamento, entrega, pagamentos e dados da loja.',
  '/admin/assistente-ia': 'Personalize como o assistente virtual atende seus clientes.',
  '/admin/configuracoes': 'Preferências do painel e histórico de atividades.',
  '/admin/meu-plano': 'Aqui está um resumo da sua lanchonete hoje.',
};

interface AdminHeaderProps {
  onOpenMobileMenu: () => void;
}

export function AdminHeader({ onOpenMobileMenu }: AdminHeaderProps) {
  const { user, can, logout } = useAdminAuth();
  const {
    connection,
    notifications,
    unreadNotificationsCount,
    markAllNotificationsRead,
    dismissNotification,
    soundAlertsEnabled,
    setSoundAlertsEnabled,
    refreshAll,
    isLoadingData,
  } = useAdminStore();

  const location = useLocation();
  const navigate = useNavigate();

  const [clock, setClock] = useState(() => getOperationalClock());
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(getOperationalClock()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const subtitle =
    ROUTE_SUBTITLES[location.pathname] ?? 'Central administrativa da Lanchonete Martins.';
  const firstName = user?.name.split(' ')[0] ?? 'Administrador';

  return (
    <header className="sticky top-0 z-30 border-b border-[#1E1E1E] bg-[#0A0A0A]/90 backdrop-blur-md print:hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-7">
        {/* Esquerda: Botão mobile + Saudação */}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Abrir menu lateral"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#262626] bg-[#161616] text-white transition hover:border-[#FFC800]/50 hover:text-[#FFC800] lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="min-w-0">
            <h1 className="truncate font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
              Olá, {firstName}! <span aria-hidden="true">👋</span>
            </h1>
            <p className="truncate text-xs text-[#9C9C9C] sm:text-[13px]">{subtitle}</p>
          </div>
        </div>

        {/* Direita: Status do Sistema + Relógio + Notificações + Perfil */}
        {/* No celular os menus suspensos se ancoram neste grupo (canto direito da tela) */}
        <div className="relative flex shrink-0 items-center gap-2 sm:gap-3">
          {/* Indicador de sistema online */}
          <button
            type="button"
            onClick={() => void refreshAll()}
            title={
              connection.apiOnline
                ? 'Sistema online — Clique para atualizar os dados'
                : 'Sem conexão — Clique para tentar novamente'
            }
            className="hidden items-center gap-2 rounded-xl border border-[#222222] bg-[#141414] px-3 py-1.5 text-xs font-semibold transition hover:border-[#333] md:inline-flex"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                connection.apiOnline ? 'bg-[#16C75B] shadow-[0_0_8px_#16C75B]' : 'bg-[#EF4444]'
              }`}
            />
            <span className={connection.apiOnline ? 'text-[#16C75B]' : 'text-[#F87171]'}>
              {connection.apiOnline ? 'Sistema Online' : 'Sem Conexão'}
            </span>
            {isLoadingData && <RefreshCw className="h-3 w-3 animate-spin text-[#8E8E8E]" />}
          </button>

          {/* Relógio e Data */}
          <div className="hidden items-center gap-3 border-l border-[#242424] pl-3 text-xs font-medium text-[#D4D4D4] xl:flex">
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Clock className="h-3.5 w-3.5 text-[#8E8E8E]" />
              {clock.time}
            </span>
            <span className="h-3.5 w-px bg-[#262626]" />
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Calendar className="h-3.5 w-3.5 text-[#8E8E8E]" />
              {clock.date}
            </span>
          </div>

          {/* Notificações */}
          <div ref={notifRef} className="sm:relative">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-label="Notificações do painel"
              className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[#262626] bg-[#161616] text-[#CFCFCF] transition hover:border-[#FFC800]/50 hover:text-[#FFC800]"
            >
              <Bell className="h-4 w-4" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#EF4444] px-1 text-[10px] font-extrabold text-white">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="animate-scale-in absolute right-0 top-full z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[#2A2A2A] bg-[#141414] shadow-2xl shadow-black/80">
                <div className="flex items-center justify-between border-b border-[#222] px-4 py-3">
                  <span className="text-xs font-bold text-white">Notificações</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSoundAlertsEnabled(!soundAlertsEnabled)}
                      title={soundAlertsEnabled ? 'Desativar som dos alertas' : 'Ativar som dos alertas'}
                      className="rounded-lg p-1 text-[#A5A5A5] hover:bg-[#222] hover:text-[#FFC800]"
                    >
                      {soundAlertsEnabled ? (
                        <Volume2 className="h-3.5 w-3.5 text-[#FFC800]" />
                      ) : (
                        <VolumeX className="h-3.5 w-3.5" />
                      )}
                    </button>
                    {unreadNotificationsCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="text-[11px] font-semibold text-[#FFC800] hover:underline"
                      >
                        Marcar lidas
                      </button>
                    )}
                  </div>
                </div>

                <div className="max-h-72 divide-y divide-[#202020] overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="px-4 py-8 text-center text-xs text-[#8E8E8E]">
                      Nenhuma notificação no momento.
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`flex items-start justify-between gap-2 px-4 py-3 text-xs ${
                          n.read ? 'opacity-65' : 'bg-[#191919]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-white">{n.title}</p>
                          <p className="mt-0.5 text-[#A5A5A5]">{n.description}</p>
                          <p className="mt-1 text-[10px] text-[#777]">{formatTimeBR(n.createdAt)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => dismissNotification(n.id)}
                          className="text-[11px] text-[#777] hover:text-white"
                        >
                          ×
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Menu de Perfil */}
          <div ref={profileRef} className="sm:relative">
            <button
              type="button"
              onClick={() => setProfileOpen((v) => !v)}
              aria-label="Menu do administrador"
              className="flex items-center gap-2 rounded-full border border-[#2A2A2A] bg-[#161616] py-1 pl-1 pr-2.5 transition hover:border-[#FFC800]/50"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FFC800] text-xs font-extrabold text-[#080808]">
                {user?.avatarInitials ?? <User className="h-3.5 w-3.5" />}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-[#9C9C9C]" />
            </button>

            {profileOpen && (
              <div className="animate-scale-in absolute right-0 top-full z-50 mt-2 w-[min(16rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[#2A2A2A] bg-[#141414] shadow-2xl shadow-black/80">
                <div className="border-b border-[#222] px-4 py-3">
                  <p className="truncate text-sm font-bold text-white">{user?.name}</p>
                  <p className="truncate text-xs text-[#A5A5A5]">{user?.email}</p>
                  <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#FFC800]/15 px-2 py-0.5 text-[10px] font-bold text-[#FFC800]">
                    <Shield className="h-3 w-3" />
                    {user ? ROLE_LABELS[user.role] : 'Administrador'}
                  </span>
                </div>

                <div className="p-1.5 text-xs">
                  {can('store', 'view') && (
                    <Link
                      to="/admin/minha-loja"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[#D4D4D4] hover:bg-[#1E1E1E] hover:text-white"
                    >
                      <Store className="h-4 w-4 text-[#FFC800]" />
                      Minha Loja
                    </Link>
                  )}
                  {can('subscription', 'view') && (
                    <Link
                      to="/admin/meu-plano"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[#D4D4D4] hover:bg-[#1E1E1E] hover:text-white"
                    >
                      <Crown className="h-4 w-4 text-[#FFC800]" />
                      Meu Plano
                    </Link>
                  )}
                  {can('settings', 'view') && (
                    <Link
                      to="/admin/configuracoes"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[#D4D4D4] hover:bg-[#1E1E1E] hover:text-white"
                    >
                      <Settings className="h-4 w-4 text-[#FFC800]" />
                      Configurações
                    </Link>
                  )}
                  <Link
                    to="/"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[#D4D4D4] hover:bg-[#1E1E1E] hover:text-white"
                  >
                    <ExternalLink className="h-4 w-4 text-[#A5A5A5]" />
                    Ver Cardápio Online
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      void logout().then(() => navigate('/admin/login', { replace: true }));
                    }}
                    className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[#F87171] hover:bg-[#EF4444]/10"
                  >
                    <LogOut className="h-4 w-4" />
                    Sair do Painel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
