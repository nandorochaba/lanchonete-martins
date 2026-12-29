import {
  Bell,
  Bot,
  Check,
  CheckCheck,
  Clock,
  Info,
  MessageCircle,
  PauseCircle,
  PlayCircle,
  QrCode,
  Search,
  Send,
  ShoppingBag,
  User,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { formatBRL } from '../../../utils/currency';
import { ConversationStatusBadge } from '../../components/ui/AdminBadge';
import { AdminEmptyState } from '../../components/ui/AdminEmptyState';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import type { ConversationStatus } from '../../types';
import { formatPhoneBR, formatTimeBR } from '../../utils/datetime';
import { WhatsAppConnectionsPanel } from './WhatsAppConnectionsPanel';

export function WhatsAppPage() {
  const {
    mode,
    setMode,
    isLiveAuthenticated,
    conversations,
    orders,
    setConversationStatus,
    sendWhatsAppReply,
    markConversationRead,
    showFloatingToast,
  } = useAdminStore();
  const { can } = useAdminAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const canManageConnections = can('store', 'edit') || can('assistant', 'edit');
  const initialTab =
    searchParams.get('tab') === 'conversas'
      ? 'inbox'
      : canManageConnections
        ? 'connections'
        : 'inbox';
  const [activeView, setActiveView] = useState<'connections' | 'inbox'>(initialTab);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'conexoes' && canManageConnections) setActiveView('connections');
    else if (t === 'conversas') setActiveView('inbox');
  }, [searchParams, canManageConnections]);

  const [statusFilter, setStatusFilter] = useState<ConversationStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(() => conversations[0]?.id ?? null);
  const [draftMsg, setDraftMsg] = useState('');
  const [mobilePane, setMobilePane] = useState<'list' | 'chat' | 'info'>('list');

  const showFeedback = (text: string, isError = false) => {
    showFloatingToast(text, isError, { durationMs: 3500 });
  };

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (q) {
        const nameMatch = (c.customerName ?? '').toLowerCase().includes(q);
        const phoneMatch = c.customerPhone.includes(q.replace(/\D/g, ''));
        if (!nameMatch && !phoneMatch) return false;
      }
      return true;
    });
  }, [conversations, statusFilter, search]);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? filteredConversations[0] ?? null,
    [conversations, selectedId, filteredConversations]
  );

  // Mantém o histórico sempre rolado até a última mensagem (scroll só dentro do chat)
  const messagesRef = useRef<HTMLDivElement>(null);
  const lastMessageId = activeConv?.messages[activeConv.messages.length - 1]?.id;
  useEffect(() => {
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [activeConv?.id, lastMessageId, mobilePane, activeView]);

  const linkedOrder = useMemo(
    () =>
      activeConv?.activeOrderId
        ? orders.find((o) => o.id === activeConv.activeOrderId) ?? null
        : null,
    [activeConv, orders]
  );

  function handleSelectConversation(id: string) {
    setSelectedId(id);
    markConversationRead(id);
    setMobilePane('chat');
  }

  function handleStatusChange(next: ConversationStatus) {
    if (!activeConv) return;
    const res = setConversationStatus(activeConv.id, next);
    showFeedback(res.message, !res.ok);
  }

  function handleSend(e: FormEvent) {
    e.preventDefault();
    if (!activeConv || !draftMsg.trim()) return;
    const res = sendWhatsAppReply(activeConv.id, draftMsg);
    if (res.ok) {
      setDraftMsg('');
    } else {
      showFeedback(res.message, true);
    }
  }

  return (
    <div className="space-y-4">
      {/* Navegação simples: Conexões do WhatsApp | Conversas */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[#262626] bg-[#141414] p-1 text-xs font-semibold">
          {canManageConnections && (
            <button
              type="button"
              onClick={() => {
                setActiveView('connections');
                setSearchParams({ tab: 'conexoes' }, { replace: true });
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition ${
                activeView === 'connections'
                  ? 'bg-[#FFC800] font-bold text-[#080808]'
                  : 'text-[#A5A5A5] hover:text-white'
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              Conexões do WhatsApp
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setActiveView('inbox');
              setSearchParams({ tab: 'conversas' }, { replace: true });
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition ${
              activeView === 'inbox'
                ? 'bg-[#FFC800] font-bold text-[#080808]'
                : 'text-[#A5A5A5] hover:text-white'
            }`}
          >
            <MessageCircle className="h-3.5 w-3.5" />
            Conversas ({conversations.length})
          </button>
        </div>
      </div>

      {activeView === 'connections' && canManageConnections ? (
        <WhatsAppConnectionsPanel />
      ) : (
        <>
          {mode === 'live' && !isLiveAuthenticated && conversations.length === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FFC800]/30 bg-[#FFC800]/10 px-4 py-3.5 text-xs">
              <div>
                <p className="font-bold text-white">Entre na sua conta para ver as conversas</p>
                <p className="text-[#CFCFCF]">
                  Com sua conta conectada, você acompanha as mensagens dos clientes e pode responder
                  por aqui.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to="/admin/login"
                  className="rounded-xl bg-[#FFC800] px-3.5 py-2 font-extrabold text-[#080808] hover:bg-[#F4B900]"
                >
                  Fazer login
                </Link>
                <button
                  type="button"
                  onClick={() => setMode('demo')}
                  className="rounded-xl border border-[#333] bg-[#161616] px-3.5 py-2 font-semibold text-white hover:border-[#FFC800]"
                >
                  Ver exemplo
                </button>
              </div>
            </div>
          )}

          {/* Navegador de abas no celular */}
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#242424] bg-[#141414] p-1 text-xs font-semibold lg:hidden">
            {(
              [
                ['list', 'Conversas'],
                ['chat', 'Mensagens'],
                ['info', 'Cliente'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setMobilePane(key)}
                className={`rounded-lg py-2 transition ${
                  mobilePane === key
                    ? 'bg-[#FFC800] font-bold text-[#080808]'
                    : 'text-[#A5A5A5]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Layout em 3 áreas */}
          <div className="grid h-[calc(100dvh-15rem)] min-h-[460px] grid-cols-1 grid-rows-1 overflow-hidden rounded-2xl border border-[#262626] bg-[#141414] lg:h-[calc(100dvh-12.5rem)] lg:grid-cols-12">
            {/* Lista de Conversas */}
            <section
              className={`min-h-0 flex-col border-r border-[#242424] lg:col-span-3 ${
                mobilePane === 'list' ? 'flex' : 'hidden lg:flex'
              }`}
            >
              <div className="space-y-2.5 border-b border-[#222] p-3.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A7A7A]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar cliente ou telefone..."
                    className="w-full rounded-xl border border-[#2A2A2A] bg-[#0D0D0D] py-2 pl-9 pr-3 text-xs text-white placeholder-[#666] focus:border-[#FFC800] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap gap-1 text-[11px]">
                  {(
                    [
                      ['all', 'Todas'],
                      ['bot_active', 'Automático'],
                      ['human_active', 'Atendente'],
                      ['closed', 'Encerradas'],
                    ] as const
                  ).map(([st, label]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                        statusFilter === st
                          ? 'bg-[#FFC800] text-[#080808]'
                          : 'bg-[#1D1D1D] text-[#A5A5A5] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-h-0 flex-1 divide-y divide-[#202020] overflow-y-auto overscroll-contain">
                {filteredConversations.length === 0 ? (
                  <div className="p-5">
                    <AdminEmptyState
                      title="Nenhuma conversa"
                      description="Quando os clientes enviarem mensagens no WhatsApp, elas aparecerão aqui."
                      icon={<MessageCircle className="h-5 w-5" />}
                    />
                  </div>
                ) : (
                  filteredConversations.map((conv) => {
                    const isSelected = activeConv?.id === conv.id;
                    return (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => handleSelectConversation(conv.id)}
                        className={`flex w-full flex-col gap-1.5 px-3.5 py-3 text-left transition ${
                          isSelected
                            ? 'border-l-2 border-l-[#FFC800] bg-[#1F1F1F]'
                            : 'hover:bg-[#1A1A1A]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-bold text-white">
                            {conv.customerName || formatPhoneBR(conv.customerPhone)}
                          </span>
                          <span className="shrink-0 text-[10px] tabular-nums text-[#8E8E8E]">
                            {formatTimeBR(conv.lastMessageAt)}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-[#A5A5A5]">
                          {conv.lastMessagePreview}
                        </p>
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <ConversationStatusBadge status={conv.status} />
                          {conv.unreadCount > 0 && (
                            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#FFC800] px-1.5 text-[10px] font-black text-[#080808]">
                              {conv.unreadCount}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </section>

            {/* Janela de Mensagens */}
            <section
              className={`min-h-0 flex-col border-r border-[#242424] bg-[#0F0F0F] lg:col-span-6 ${
                mobilePane === 'chat' ? 'flex' : 'hidden lg:flex'
              }`}
            >
              {!activeConv ? (
                <div className="flex flex-1 items-center justify-center p-8">
                  <AdminEmptyState
                    title="Selecione uma conversa"
                    description="Escolha um cliente ao lado para acompanhar as mensagens ou responder diretamente."
                    icon={<MessageCircle className="h-6 w-6" />}
                  />
                </div>
              ) : (
                <>
                  {/* Cabeçalho do chat */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222] bg-[#141414] px-4 py-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-white">
                          {activeConv.customerName || 'Cliente'}
                        </h3>
                        <ConversationStatusBadge status={activeConv.status} />
                      </div>
                      <p className="text-[11px] text-[#8E8E8E]">
                        {formatPhoneBR(activeConv.customerPhone)}
                      </p>
                    </div>

                    {can('whatsapp', 'edit') && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {activeConv.status !== 'human_active' ? (
                          <button
                            type="button"
                            onClick={() => handleStatusChange('human_active')}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-3 py-1.5 text-[11px] font-extrabold text-[#080808] hover:bg-[#F4B900]"
                          >
                            <PauseCircle className="h-3.5 w-3.5" />
                            Assumir conversa
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleStatusChange('bot_active')}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#16C75B] px-3 py-1.5 text-[11px] font-extrabold text-[#052911] hover:bg-emerald-400"
                          >
                            <PlayCircle className="h-3.5 w-3.5" />
                            Voltar atendimento automático
                          </button>
                        )}

                        {activeConv.status !== 'closed' && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange('closed')}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#2E2E2E] bg-[#1C1C1C] px-2.5 py-1.5 text-[11px] font-semibold text-[#D4D4D4] hover:border-[#EF4444]/50 hover:text-[#F87171]"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Encerrar
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Aviso de atendimento humano ativo */}
                  {activeConv.status === 'human_active' && (
                    <div className="flex items-center justify-between border-b border-amber-500/25 bg-amber-500/10 px-4 py-2 text-[11px] text-amber-200">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <UserCheck className="h-3.5 w-3.5 shrink-0" />
                        Atendimento manual ativo ({activeConv.humanTakenBy || 'equipe'}). O
                        assistente automático está pausado até você liberar.
                      </span>
                    </div>
                  )}

                  {/* Histórico de mensagens */}
                  <div
                    ref={messagesRef}
                    className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4"
                  >
                    {activeConv.messages.map((msg) => {
                      const isAutoOrderNotification =
                        msg.actor === 'system' &&
                        (msg.messageType === 'order_status_notification' ||
                          Boolean(msg.metadata?.auto_order_notification));

                      if (msg.actor === 'system' && !isAutoOrderNotification) {
                        return (
                          <div key={msg.id} className="flex justify-center">
                            <span className="rounded-full border border-[#2A2A2A] bg-[#181818] px-3 py-1 text-[11px] text-[#A5A5A5]">
                              {msg.body} • {formatTimeBR(msg.createdAt)}
                            </span>
                          </div>
                        );
                      }

                      const isOutbound = msg.direction === 'outbound';
                      return (
                        <div
                          key={msg.id}
                          className={`flex ${isOutbound ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                              isAutoOrderNotification
                                ? 'rounded-br-sm border border-[#16C75B]/35 bg-[#122019] text-white'
                                : isOutbound
                                  ? msg.actor === 'assistant'
                                    ? 'rounded-br-sm border border-[#FFC800]/30 bg-[#231F12] text-white'
                                    : 'rounded-br-sm bg-[#FFC800] font-medium text-[#080808]'
                                  : 'rounded-bl-sm border border-[#282828] bg-[#1A1A1A] text-white'
                            }`}
                          >
                            <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold opacity-85">
                              {isAutoOrderNotification && (
                                <>
                                  <Bell className="h-3 w-3 text-[#22E06B]" />
                                  <span className="text-[#22E06B]">
                                    Notificação automática do sistema
                                  </span>
                                </>
                              )}
                              {!isAutoOrderNotification && msg.actor === 'assistant' && (
                                <>
                                  <Bot className="h-3 w-3 text-[#FFC800]" />
                                  <span className="text-[#FFC800]">Assistente Automático</span>
                                </>
                              )}
                              {msg.actor === 'human' && (
                                <>
                                  <User className="h-3 w-3" />
                                  <span>Atendente</span>
                                </>
                              )}
                              {msg.actor === 'customer' && (
                                <span className="text-[#A5A5A5]">Cliente</span>
                              )}
                            </div>
                            <p className="whitespace-pre-wrap">{msg.body}</p>
                            <div className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-70">
                              <span className="tabular-nums">{formatTimeBR(msg.createdAt)}</span>
                              {isOutbound &&
                                (msg.deliveryStatus === 'read' ||
                                msg.deliveryStatus === 'delivered' ? (
                                  <CheckCheck className="h-3 w-3" />
                                ) : msg.deliveryStatus === 'sent' ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <Clock className="h-3 w-3" />
                                ))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Campo de envio */}
                  <form
                    onSubmit={handleSend}
                    className="flex items-center gap-2 border-t border-[#222] bg-[#141414] p-3"
                  >
                    <input
                      type="text"
                      value={draftMsg}
                      onChange={(e) => setDraftMsg(e.target.value)}
                      disabled={!can('whatsapp', 'create')}
                      placeholder={
                        activeConv.status === 'bot_active'
                          ? 'Responder ao cliente (pausa o assistente automático)...'
                          : 'Digite sua mensagem para o cliente...'
                      }
                      className="flex-1 rounded-xl border border-[#2A2A2A] bg-[#0D0D0D] px-3.5 py-2.5 text-xs text-white placeholder-[#666] focus:border-[#FFC800] focus:outline-none disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={!draftMsg.trim() || !can('whatsapp', 'create')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-4 py-2.5 text-xs font-extrabold text-[#080808] transition hover:bg-[#F4B900] disabled:opacity-40"
                    >
                      <Send className="h-4 w-4" />
                      Enviar
                    </button>
                  </form>
                </>
              )}
            </section>

            {/* Resumo do Cliente */}
            <section
              className={`min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain p-4 lg:col-span-3 ${
                mobilePane === 'info' ? 'flex' : 'hidden lg:flex'
              }`}
            >
              {activeConv ? (
                <>
                  <div className="rounded-2xl border border-[#242424] bg-[#181818] p-4 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FFC800]/15 text-base font-extrabold text-[#FFC800]">
                      {(activeConv.customerName ?? 'CL').slice(0, 2).toUpperCase()}
                    </div>
                    <h4 className="mt-2.5 font-display text-sm font-bold text-white">
                      {activeConv.customerName || 'Cliente'}
                    </h4>
                    <p className="text-xs text-[#A5A5A5]">
                      {formatPhoneBR(activeConv.customerPhone)}
                    </p>

                    <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[#262626] pt-3">
                      <div>
                        <p className="text-[10px] text-[#8E8E8E]">Pedidos</p>
                        <p className="font-display text-base font-extrabold text-white">
                          {activeConv.totalCustomerOrders}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#8E8E8E]">Total gasto</p>
                        <p className="font-display text-base font-extrabold text-[#FFC800]">
                          {formatBRL(activeConv.totalCustomerSpent)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {linkedOrder && (
                    <div className="space-y-2 rounded-2xl border border-[#242424] bg-[#181818] p-4">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#FFC800]">
                        <ShoppingBag className="h-4 w-4" />
                        Pedido #{linkedOrder.orderNumber}
                      </div>
                      <p className="text-xs text-[#CFCFCF]">
                        {linkedOrder.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}
                      </p>
                      <p className="text-xs font-bold text-white">
                        Total: {formatBRL(linkedOrder.total)} (
                        {linkedOrder.paymentMethod === 'pix' ? 'Pix' : 'Dinheiro'})
                      </p>
                    </div>
                  )}
                </>
              ) : null}

              <div className="mt-auto rounded-2xl border border-[#242424] bg-[#111111] p-3.5 text-[11px] leading-relaxed text-[#9C9C9C]">
                <p className="mb-1 inline-flex items-center gap-1.5 font-bold text-white">
                  <Info className="h-3.5 w-3.5 text-[#FFC800]" />
                  Como funciona o atendimento
                </p>
                Sempre que você responder por aqui, o assistente pausa automaticamente para você
                continuar a conversa com o cliente. Quando terminar, clique em{' '}
                <strong className="text-white">Voltar atendimento automático</strong>.
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
