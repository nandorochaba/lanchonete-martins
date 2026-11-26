import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  History,
  Loader2,
  Lock,
  MessageCircle,
  Phone,
  Save,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Volume2,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { formatPhoneInput } from '../../../utils/search';
import { AdminEmptyState } from '../../components/ui/AdminEmptyState';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import { adminBackendClient } from '../../services/adminBackendClient';
import type { AuditCategory } from '../../types';
import { formatDateTimeBR, formatPhoneBR } from '../../utils/datetime';
import { ROLE_LABELS } from '../../utils/permissions';

const ACTIVITY_CATEGORY_LABELS: Record<AuditCategory, string> = {
  price: 'Cardápio e Preços',
  order: 'Pedidos',
  cancellation: 'Cancelamentos',
  inventory: 'Estoque',
  finance: 'Financeiro',
  store_status: 'Abertura / Fechamento',
  permissions: 'Equipe',
  assistant: 'Assistente',
  settings: 'Configurações',
};

function friendlyEntityLabel(raw: string): string {
  const map: Record<string, string> = {
    restaurant_public_settings: 'Status da Loja',
    restaurant_private_settings: 'Configurações do Assistente',
    orders: 'Pedidos',
    products: 'Cardápio',
    categories: 'Categorias',
    whatsapp_conversations: 'Conversas WhatsApp',
    inventory_items: 'Estoque',
    financial_transactions: 'Financeiro',
    daily_closings: 'Fechamento de Caixa',
    admin_profiles: 'Equipe',
  };
  return map[raw] ?? raw;
}

function toLocalMaskedPhone(raw: string | null | undefined): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  const local = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
  return formatPhoneInput(local);
}

function toCanonicalBrazilDigits(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  const local =
    digits.startsWith('55') && (digits.length === 12 || digits.length === 13)
      ? digits.slice(2)
      : digits;
  if (local.length !== 10 && local.length !== 11) return null;
  return `55${local}`;
}

export function SettingsPage() {
  const {
    auditLogs,
    soundAlertsEnabled,
    setSoundAlertsEnabled,
    connection,
    storeSettings,
    isLiveAuthenticated,
    updateCatalogPhone,
  } = useAdminStore();
  const { can } = useAdminAuth();

  const canEditStore = can('store', 'edit');

  const [tab, setTab] = useState<'catalog_phone' | 'history' | 'preferences' | 'status'>(
    'catalog_phone'
  );
  const [catFilter, setCatFilter] = useState<AuditCategory | 'all'>('all');
  const [compactTables, setCompactTables] = useState(false);

  // Estado do Telefone e WhatsApp do Catálogo
  const currentCatalogRaw = storeSettings.whatsappPhone || storeSettings.phone || '';
  const [phoneInput, setPhoneInput] = useState(() => toLocalMaskedPhone(currentCatalogRaw));
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneFeedback, setPhoneFeedback] = useState<{ text: string; isError?: boolean } | null>(
    null
  );
  const [connectedAttendancePhone, setConnectedAttendancePhone] = useState<string | null>(null);

  useEffect(() => {
    setPhoneInput(toLocalMaskedPhone(currentCatalogRaw));
  }, [currentCatalogRaw]);

  // Busca silenciosamente o número do WhatsApp de Atendimento conectado para oferecer atalho de 1 clique
  useEffect(() => {
    if (!isLiveAuthenticated || !canEditStore) return;
    let active = true;
    void adminBackendClient
      .getWhatsAppInstances()
      .then((res) => {
        if (!active) return;
        const att = res.instances?.attendance;
        if (att?.connected && att?.loggedIn && att.connectedPhone) {
          setConnectedAttendancePhone(att.connectedPhone);
        }
      })
      .catch(() => {
        // Silencioso
      });
    return () => {
      active = false;
    };
  }, [isLiveAuthenticated, canEditStore]);

  const currentCanonical = toCanonicalBrazilDigits(currentCatalogRaw);
  const draftCanonical = toCanonicalBrazilDigits(phoneInput);
  const hasPhoneChanged = Boolean(draftCanonical && draftCanonical !== currentCanonical);
  const previewTestUrl = draftCanonical
    ? `https://wa.me/${draftCanonical}?text=${encodeURIComponent(
        `Olá, ${storeSettings.name || 'Lanchonete Martins'}! Teste do link do cardápio online.`
      )}`
    : null;

  async function handleSaveCatalogPhone(e: FormEvent) {
    e.preventDefault();
    setPhoneFeedback(null);

    if (!draftCanonical) {
      setPhoneFeedback({
        text: 'Informe um número completo com DDD (ex.: (34) 99931-4532).',
        isError: true,
      });
      return;
    }

    setSavingPhone(true);
    const res = await updateCatalogPhone(phoneInput);
    setSavingPhone(false);
    setPhoneFeedback({ text: res.message, isError: !res.ok });
  }

  const filteredLogs = useMemo(
    () => auditLogs.filter((l) => catFilter === 'all' || l.category === catFilter),
    [auditLogs, catFilter]
  );

  const systemServices = [
    {
      title: 'Cardápio Online',
      description: 'Vitrine pública onde seus clientes escolhem lanches e enviam pedidos.',
      online: connection.apiOnline,
      icon: Globe,
    },
    {
      title: 'Atendimento Automático no WhatsApp',
      description: 'Assistente virtual que responde dúvidas e ajuda clientes pelo WhatsApp.',
      online: connection.assistantOnline,
      icon: MessageCircle,
    },
    {
      title: 'Atualização em Tempo Real',
      description: 'Atualiza novos pedidos e conversas automaticamente na tela do painel.',
      online: connection.apiOnline,
      icon: Clock,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="inline-flex flex-wrap rounded-xl border border-[#262626] bg-[#141414] p-1 text-xs font-semibold">
        {(
          [
            ['catalog_phone', 'Telefone do Catálogo', Phone],
            ['preferences', 'Preferências do Painel', SlidersHorizontal],
            ['history', `Histórico de Atividades (${auditLogs.length})`, History],
            ['status', 'Status do Sistema', Shield],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition ${
              tab === id
                ? 'bg-[#FFC800] font-bold text-[#080808]'
                : 'text-[#A5A5A5] hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* ABA TELEFONE E WHATSAPP DO CATÁLOGO */}
      {tab === 'catalog_phone' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form
            onSubmit={handleSaveCatalogPhone}
            className="space-y-5 rounded-2xl border border-[#262626] bg-[#161616] p-5 lg:col-span-7"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFC800] text-[#080808]">
                  <Phone className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-extrabold text-white">
                    Telefone e WhatsApp do Catálogo
                  </h3>
                  <p className="mt-0.5 text-xs text-[#A5A5A5]">
                    Altere aqui o número exibido no cardápio online e usado em todos os links de
                    WhatsApp dos clientes.
                  </p>
                </div>
              </div>

              {currentCanonical && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#16C75B]/15 px-3 py-1 text-[11px] font-bold text-[#22E06B] ring-1 ring-[#16C75B]/35">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Ativo: {formatPhoneBR(currentCanonical)}
                </span>
              )}
            </div>

            {phoneFeedback && (
              <div
                role="status"
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                  phoneFeedback.isError
                    ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-red-200'
                    : 'border-[#16C75B]/40 bg-[#16C75B]/15 text-emerald-200'
                }`}
              >
                {phoneFeedback.text}
              </div>
            )}

            <div className="space-y-2">
              <label
                htmlFor="catalog-whatsapp-phone"
                className="block text-xs font-semibold text-[#E5E5E5]"
              >
                Número de WhatsApp com DDD
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A7A7A]" />
                <input
                  id="catalog-whatsapp-phone"
                  type="tel"
                  inputMode="tel"
                  disabled={!canEditStore || savingPhone}
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(formatPhoneInput(e.target.value));
                    if (phoneFeedback) setPhoneFeedback(null);
                  }}
                  placeholder="(34) 99931-4532"
                  className="w-full rounded-xl border border-[#2C2C2C] bg-[#0D0D0D] py-3 pl-10 pr-4 text-sm font-semibold tabular-nums text-white placeholder-[#666] focus:border-[#FFC800] focus:outline-none disabled:opacity-50"
                />
              </div>
              <p className="text-[11px] text-[#8E8E8E]">
                Digite apenas DDD + número (ex.: (34) 99931-4532). O código do Brasil (+55) é
                adicionado automaticamente.
              </p>
            </div>

            {/* Atalho rápido para usar o número conectado no WhatsApp de Atendimento */}
            {canEditStore &&
              connectedAttendancePhone &&
              toCanonicalBrazilDigits(connectedAttendancePhone) !== draftCanonical && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#FFC800]/30 bg-[#FFC800]/10 px-3.5 py-3 text-xs">
                  <div className="flex items-center gap-2 text-[#E5E5E5]">
                    <Smartphone className="h-4 w-4 shrink-0 text-[#FFC800]" />
                    <span>
                      WhatsApp de Atendimento conectado:{' '}
                      <strong className="tabular-nums text-white">
                        {formatPhoneBR(connectedAttendancePhone)}
                      </strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPhoneInput(toLocalMaskedPhone(connectedAttendancePhone));
                      setPhoneFeedback(null);
                    }}
                    className="rounded-lg bg-[#FFC800] px-3 py-1.5 text-[11px] font-extrabold text-[#080808] transition hover:bg-[#F4B900]"
                  >
                    Usar este número
                  </button>
                </div>
              )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#242424] pt-4">
              {previewTestUrl ? (
                <a
                  href={previewTestUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FFC800] hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Testar link no WhatsApp
                </a>
              ) : (
                <span className="text-[11px] text-[#7A7A7A]">
                  Digite um número válido para testar o link.
                </span>
              )}

              {canEditStore ? (
                <button
                  type="submit"
                  disabled={savingPhone || !draftCanonical || !hasPhoneChanged}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#FFC800] px-5 py-2.5 text-xs font-extrabold text-[#080808] transition hover:bg-[#F4B900] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {savingPhone ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  {savingPhone ? 'Salvando...' : 'Salvar Número do Catálogo'}
                </button>
              ) : (
                <span className="text-[11px] text-[#8E8E8E]">
                  Apenas Proprietário e Gerente podem alterar o telefone.
                </span>
              )}
            </div>
          </form>

          {/* Resumo dos pontos atualizados automaticamente no catálogo */}
          <div className="space-y-4 rounded-2xl border border-[#262626] bg-[#161616] p-5 lg:col-span-5">
            <div>
              <h4 className="font-display text-sm font-bold text-white">
                Onde esse número é atualizado automaticamente
              </h4>
              <p className="mt-0.5 text-xs text-[#9C9C9C]">
                Assim que você salvar, todos os atalhos de WhatsApp do cardápio online passam a
                apontar imediatamente para o novo número:
              </p>
            </div>

            <ul className="space-y-2.5 text-xs">
              {[
                {
                  title: 'Envio de Pedido no Checkout',
                  desc: 'Botão "Confirmar e enviar pelo WhatsApp" ao finalizar o carrinho.',
                },
                {
                  title: 'Botão de Suporte',
                  desc: 'Atalhos de atendimento no topo do site, menu lateral e barra inferior no celular.',
                },
                {
                  title: 'Informações da Lanchonete e Rodapé',
                  desc: 'Número exibido e clicável na página inicial e no rodapé do catálogo.',
                },
                {
                  title: 'Reabrir Pedido em "Meus Pedidos"',
                  desc: 'Links de reenvio de pedidos anteriores já usam o número atualizado.',
                },
              ].map((item) => (
                <li
                  key={item.title}
                  className="flex items-start gap-2.5 rounded-xl border border-[#242424] bg-[#111111] p-3"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16C75B]" />
                  <div>
                    <p className="font-bold text-white">{item.title}</p>
                    <p className="mt-0.5 text-[11px] text-[#9C9C9C]">{item.desc}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="rounded-xl border border-[#242424] bg-[#111111] p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-white">Chave Pix do Estabelecimento</p>
                  <p className="mt-0.5 text-[11px] text-[#9C9C9C]">
                    {storeSettings.pixKeyConfigured
                      ? `Ativa (${storeSettings.pixKeyType}): ${storeSettings.pixKeyMasked}`
                      : 'Cadastre a chave Pix enviada nos pedidos confirmados.'}
                  </p>
                </div>
                <Link
                  to="/admin/minha-loja?aba=pagamentos"
                  className="rounded-lg border border-[#FFC800]/40 bg-[#FFC800]/10 px-3 py-1.5 text-[11px] font-bold text-[#FFC800] transition hover:bg-[#FFC800] hover:text-[#080808]"
                >
                  Alterar Chave Pix →
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABA HISTÓRICO DE ATIVIDADES */}
      {tab === 'history' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#262626] bg-[#161616] px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-[#CFCFCF]">
              <Lock className="h-4 w-4 text-[#FFC800]" />
              <span>
                Todas as alterações importantes da lanchonete ficam registradas aqui para sua
                segurança.
              </span>
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as AuditCategory | 'all')}
              className="rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-1.5 text-xs text-white"
            >
              <option value="all">Todas as categorias</option>
              {(Object.keys(ACTIVITY_CATEGORY_LABELS) as AuditCategory[]).map((k) => (
                <option key={k} value={k}>
                  {ACTIVITY_CATEGORY_LABELS[k]}
                </option>
              ))}
            </select>
          </div>

          {filteredLogs.length === 0 ? (
            <AdminEmptyState
              title="Nenhuma atividade registrada ainda"
              description="Alterações de preços, pedidos, abertura da loja, estoque e financeiro aparecerão aqui."
              icon={<History className="h-6 w-6" />}
            />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[#262626] bg-[#161616]">
              <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#242424] bg-[#121212] text-[11px] font-semibold text-[#8E8E8E]">
                    <th className="px-4 py-3">Data / Hora</th>
                    <th className="px-4 py-3">Responsável</th>
                    <th className="px-4 py-3">Área</th>
                    <th className="px-4 py-3">O que foi feito</th>
                    <th className="px-4 py-3">Antes → Depois</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#202020]">
                  {filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#1B1B1B]">
                      <td className="px-4 py-3 tabular-nums text-[#A5A5A5]">
                        {formatDateTimeBR(log.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-white">{log.actorName}</p>
                        <p className="text-[10px] text-[#8E8E8E]">{ROLE_LABELS[log.actorRole]}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-[#242424] px-2.5 py-0.5 text-[10px] font-bold text-[#FFC800]">
                          {ACTIVITY_CATEGORY_LABELS[log.category]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-white">{log.action}</p>
                        <p className="text-[11px] text-[#8E8E8E]">
                          {friendlyEntityLabel(log.targetEntity)} • {log.targetId}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-[#CFCFCF]">
                        {log.beforeValue ? (
                          <span>
                            <span className="text-[#F87171]">{log.beforeValue}</span> →{' '}
                            <span className="text-[#22E06B]">{log.afterValue ?? '—'}</span>
                          </span>
                        ) : (
                          <span className="text-[#22E06B]">{log.afterValue ?? '—'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ABA PREFERÊNCIAS */}
      {tab === 'preferences' && (
        <div className="space-y-4 rounded-2xl border border-[#262626] bg-[#161616] p-5 text-xs">
          <div>
            <h3 className="font-display text-sm font-bold text-white">
              Preferências de Uso e Alertas
            </h3>
            <p className="mt-0.5 text-[#9C9C9C]">
              Personalize avisos sonoros e visualização do seu painel.
            </p>
          </div>
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#242424] bg-[#111111] p-4">
            <span className="flex items-center gap-2.5 font-semibold text-white">
              <Volume2 className="h-4 w-4 text-[#FFC800]" />
              Tocar aviso sonoro quando chegar um novo pedido
            </span>
            <input
              type="checkbox"
              checked={soundAlertsEnabled}
              onChange={(e) => setSoundAlertsEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#FFC800]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#242424] bg-[#111111] p-4">
            <span className="font-semibold text-white">Exibir listas de forma mais compacta</span>
            <input
              type="checkbox"
              checked={compactTables}
              onChange={(e) => setCompactTables(e.target.checked)}
              className="h-4 w-4 accent-[#FFC800]"
            />
          </label>
          <div className="rounded-xl border border-[#242424] bg-[#111111] p-4 text-[#A5A5A5]">
            Horário oficial do painel: <strong className="text-[#FFC800]">Horário de Brasília</strong>.
          </div>
        </div>
      )}

      {/* ABA STATUS DO SISTEMA (Simples e acessível ao proprietário) */}
      {tab === 'status' && (
        <div className="space-y-4 rounded-2xl border border-[#262626] bg-[#161616] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-white">
                Saúde dos Serviços da Lanchonete
              </h3>
              <p className="mt-0.5 text-xs text-[#9C9C9C]">
                Acompanhe de forma simples se o cardápio e o atendimento estão no ar.
              </p>
            </div>
            <Link
              to="/admin/whatsapp?tab=conexoes"
              className="rounded-xl border border-[#FFC800]/40 bg-[#FFC800]/10 px-3.5 py-2 text-xs font-bold text-[#FFC800] hover:bg-[#FFC800] hover:text-[#080808]"
            >
              Ver Conexões do WhatsApp
            </Link>
          </div>

          <div className="space-y-2.5">
            {systemServices.map((srv) => {
              const Icon = srv.icon;
              return (
                <div
                  key={srv.title}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[#242424] bg-[#111111] p-4 text-xs"
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFC800]/15 text-[#FFC800]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="font-bold text-white">{srv.title}</p>
                      <p className="mt-0.5 text-[#A5A5A5]">{srv.description}</p>
                    </div>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold ${
                      srv.online
                        ? 'bg-[#16C75B]/15 text-[#22E06B]'
                        : 'bg-[#EF4444]/15 text-[#F87171]'
                    }`}
                  >
                    {srv.online ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Funcionando
                      </>
                    ) : (
                      <>
                        <XCircle className="h-3.5 w-3.5" /> Indisponível
                      </>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
