import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Eye,
  MessageSquareText,
  RotateCcw,
  Save,
  ShieldAlert,
  Store,
  Truck,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import type {
  OrderNotificationEventType,
  OrderNotificationSettings,
  OrderNotificationTemplateKey,
} from '../../types';
import {
  createDefaultOrderNotificationSettings,
  DEFAULT_ORDER_NOTIFICATION_TEMPLATES,
  mergeOrderNotificationSettings,
  NOTIFICATION_VARIABLE_CATALOG,
  renderOrderNotificationTemplate,
  validateNotificationTemplate,
  validateOrderNotificationSettings,
} from '../../utils/orderNotifications';

interface NotificationSectionProps {
  canEdit: boolean;
}

interface StageCardDef {
  eventType: OrderNotificationEventType;
  toggleLabel: string;
  toggleDescription: string;
  templates: Array<{
    key: OrderNotificationTemplateKey;
    title: string;
    sampleDeliveryType: 'delivery' | 'pickup';
    sampleStatusLabel: string;
    badge?: 'delivery' | 'pickup';
  }>;
}

const STAGE_CARDS: StageCardDef[] = [
  {
    eventType: 'order_received',
    toggleLabel: 'Avisar quando o pedido for recebido',
    toggleDescription:
      'Enviado uma única vez quando o pedido entra na fila da cozinha (evita duplicidade se o assistente já confirmou).',
    templates: [
      {
        key: 'order_received',
        title: 'Mensagem — Etapa 1 (Pedido recebido)',
        sampleDeliveryType: 'delivery',
        sampleStatusLabel: 'Pedido recebido',
      },
    ],
  },
  {
    eventType: 'order_preparing',
    toggleLabel: 'Avisar quando iniciar o preparo',
    toggleDescription:
      'Enviado automaticamente quando a cozinha clica em "Iniciar Preparo".',
    templates: [
      {
        key: 'order_preparing',
        title: 'Mensagem — Etapa 2 (Em preparação)',
        sampleDeliveryType: 'delivery',
        sampleStatusLabel: 'Em preparação',
      },
    ],
  },
  {
    eventType: 'order_dispatched',
    toggleLabel: 'Avisar quando sair para entrega',
    toggleDescription:
      'Para pedidos Delivery: disparado automaticamente ao marcar o pedido como pronto e liberá-lo ao entregador.',
    templates: [
      {
        key: 'order_dispatched',
        title: 'Mensagem — Etapa 3A (Delivery saiu para entrega)',
        sampleDeliveryType: 'delivery',
        sampleStatusLabel: 'Saiu para entrega',
        badge: 'delivery',
      },
    ],
  },
  {
    eventType: 'order_ready_for_pickup',
    toggleLabel: 'Avisar quando estiver pronto para retirada',
    toggleDescription:
      'Para pedidos Retirada no Balcão: inclui o endereço da loja (ocultado automaticamente se não estiver cadastrado).',
    templates: [
      {
        key: 'order_ready_for_pickup',
        title: 'Mensagem — Etapa 3B (Pronto para retirada)',
        sampleDeliveryType: 'pickup',
        sampleStatusLabel: 'Pronto para retirada',
        badge: 'pickup',
      },
    ],
  },
  {
    eventType: 'order_completed',
    toggleLabel: 'Enviar agradecimento após a conclusão',
    toggleDescription:
      'Enviado exclusivamente quando o pedido é confirmado como entregue ou retirado no balcão (status Finalizado/Entregue).',
    templates: [
      {
        key: 'order_completed_delivery',
        title: 'Agradecimento — Delivery (Pedido entregue)',
        sampleDeliveryType: 'delivery',
        sampleStatusLabel: 'Pedido entregue',
        badge: 'delivery',
      },
      {
        key: 'order_completed_pickup',
        title: 'Agradecimento — Retirada no Balcão',
        sampleDeliveryType: 'pickup',
        sampleStatusLabel: 'Pedido retirado',
        badge: 'pickup',
      },
    ],
  },
];

function NotificationToggleRow({
  checked,
  disabled,
  onChange,
  label,
  description,
  emphasis = false,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description: string;
  emphasis?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center justify-between gap-4 rounded-2xl border p-4 text-left transition ${
        emphasis
          ? checked
            ? 'border-[#FFC800]/50 bg-[#FFC800]/10'
            : 'border-[#2E2E2E] bg-[#121212]'
          : checked
            ? 'border-[#FFC800]/30 bg-[#1B1912]'
            : 'border-[#242424] bg-[#121212] hover:border-[#333]'
      } disabled:cursor-not-allowed disabled:opacity-60`}
    >
      <div className="min-w-0">
        <p className="text-xs font-bold text-white">{label}</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-[#9C9C9C]">{description}</p>
      </div>
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-[#16C75B]' : 'bg-[#333333]'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </span>
    </button>
  );
}

export function OrderNotificationsSettingsSection({ canEdit }: NotificationSectionProps) {
  const { assistantSettings, storeSettings, updateOrderNotificationSettings, showFloatingToast } =
    useAdminStore();

  const [form, setForm] = useState<OrderNotificationSettings>(() =>
    mergeOrderNotificationSettings(assistantSettings.orderStatusNotifications)
  );
  const [selectedPreviewKey, setSelectedPreviewKey] =
    useState<OrderNotificationTemplateKey>('order_received');
  const [isSaving, setIsSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  useEffect(() => {
    setForm(mergeOrderNotificationSettings(assistantSettings.orderStatusNotifications));
  }, [assistantSettings.orderStatusNotifications]);

  const validation = useMemo(() => validateOrderNotificationSettings(form), [form]);

  const storeAddressFormatted = useMemo(() => {
    const addr = (storeSettings.address ?? '').trim();
    if (!addr) return '';
    const cityState =
      storeSettings.city && storeSettings.state
        ? `${storeSettings.city}/${storeSettings.state}`
        : storeSettings.city || storeSettings.state || '';
    if (!cityState || addr.toLowerCase().includes((storeSettings.city ?? '').toLowerCase())) {
      return addr;
    }
    return `${addr} — ${cityState}`;
  }, [storeSettings.address, storeSettings.city, storeSettings.state]);

  const activePreviewMeta = useMemo(() => {
    for (const card of STAGE_CARDS) {
      const found = card.templates.find((t) => t.key === selectedPreviewKey);
      if (found) return found;
    }
    return STAGE_CARDS[0].templates[0];
  }, [selectedPreviewKey]);

  const previewText = useMemo(() => {
    return renderOrderNotificationTemplate(form.templates[selectedPreviewKey], {
      customerName: 'Mariana Oliveira',
      orderNumber: 1042,
      deliveryType: activePreviewMeta.sampleDeliveryType,
      statusLabel: activePreviewMeta.sampleStatusLabel,
      storeName: storeSettings.name || 'Lanchonete Martins',
      storeAddress: storeAddressFormatted,
    });
  }, [form.templates, selectedPreviewKey, activePreviewMeta, storeSettings.name, storeAddressFormatted]);

  function updateTemplate(key: OrderNotificationTemplateKey, value: string) {
    setSavedBanner(null);
    setForm((prev) => ({
      ...prev,
      templates: {
        ...prev.templates,
        [key]: value,
      },
    }));
  }

  function appendVariable(key: OrderNotificationTemplateKey, token: string) {
    if (!canEdit) return;
    setSavedBanner(null);
    setForm((prev) => ({
      ...prev,
      templates: {
        ...prev.templates,
        [key]: `${prev.templates[key]}${prev.templates[key].endsWith(' ') || prev.templates[key].endsWith('\n') ? '' : ' '}${token}`,
      },
    }));
  }

  function restoreSingleDefault(key: OrderNotificationTemplateKey) {
    if (!canEdit) return;
    setSavedBanner(null);
    setForm((prev) => ({
      ...prev,
      templates: {
        ...prev.templates,
        [key]: DEFAULT_ORDER_NOTIFICATION_TEMPLATES[key],
      },
    }));
    showFloatingToast('Texto padrão restaurado. Clique em "Salvar configurações" para confirmar.');
  }

  function restoreAllDefaults() {
    if (!canEdit) return;
    setSavedBanner(null);
    setForm(createDefaultOrderNotificationSettings());
    showFloatingToast('Todos os textos padrão foram restaurados. Clique em salvar para aplicar.');
  }

  async function handleSave() {
    if (!canEdit || isSaving) return;
    if (!validation.valid) {
      const firstErr = Object.values(validation.errors)[0] || 'Corrija as variáveis inválidas antes de salvar.';
      showFloatingToast(firstErr, true);
      return;
    }

    setIsSaving(true);
    setSavedBanner(null);
    try {
      const res = await updateOrderNotificationSettings(form);
      showFloatingToast(res.message, !res.ok);
      if (res.ok) {
        setSavedBanner(res.message);
      }
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho e ativação principal */}
      <section className="rounded-3xl border border-[#262626] bg-[#161616] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-extrabold text-white">
              Notificações automáticas de pedidos
            </h3>
            <p className="mt-0.5 text-xs text-[#9C9C9C]">
              Envie atualizações automáticas no WhatsApp individual do cliente a cada mudança real de
              status — sem gastar tokens de IA e sem enviar mensagens ao grupo da cozinha.
            </p>
          </div>

          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={restoreAllDefaults}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#2E2E2E] bg-[#121212] px-3 py-2 text-xs font-semibold text-[#D4D4D4] transition hover:border-[#FFC800] hover:text-[#FFC800]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restaurar padrão
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={isSaving || !validation.valid}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-4 py-2 text-xs font-extrabold text-[#080808] shadow-md shadow-[#FFC800]/15 transition hover:bg-[#F4B900] disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {isSaving ? 'Salvando...' : 'Salvar configurações'}
              </button>
            </div>
          )}
        </div>

        {!canEdit && (
          <div className="flex items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            Somente Proprietários e Gerentes podem alterar as configurações de notificações automáticas.
          </div>
        )}

        {savedBanner && (
          <div className="flex items-center gap-2 rounded-2xl border border-[#16C75B]/40 bg-[#16C75B]/15 px-3.5 py-2.5 text-xs font-semibold text-[#22E06B]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {savedBanner}
          </div>
        )}

        <NotificationToggleRow
          checked={form.enabled}
          disabled={!canEdit}
          emphasis
          onChange={(next) => {
            setSavedBanner(null);
            setForm((prev) => ({ ...prev, enabled: next }));
          }}
          label="Ativar notificações automáticas de pedidos"
          description="Controle geral. Quando desativado, nenhuma atualização automática de status será enviada aos clientes."
        />

        {/* Referência de variáveis permitidas */}
        <div className="rounded-2xl border border-[#242424] bg-[#111111] p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#FFC800]">
            Variáveis dinâmicas disponíveis
          </p>
          <p className="mt-0.5 text-[11px] text-[#9C9C9C]">
            Use apenas as variáveis abaixo. Variáveis desconhecidas são bloqueadas automaticamente antes
            do salvamento.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {NOTIFICATION_VARIABLE_CATALOG.map((v) => (
              <span
                key={v.key}
                title={`Exemplo: ${v.example}`}
                className="inline-flex items-center gap-1 rounded-lg border border-[#2C2C2C] bg-[#181818] px-2.5 py-1 text-[11px] font-mono text-[#FFE070]"
              >
                {v.token}
                <span className="font-sans text-[10px] text-[#8E8E8E]">• {v.label}</span>
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Grid principal: Editores à esquerda + Pré-visualização fixa à direita */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-7">
          {STAGE_CARDS.map((card) => {
            const isEventEnabled = form.events[card.eventType];
            return (
              <section
                key={card.eventType}
                className="rounded-3xl border border-[#262626] bg-[#161616] p-5 space-y-4"
              >
                <NotificationToggleRow
                  checked={isEventEnabled}
                  disabled={!canEdit || !form.enabled}
                  onChange={(next) => {
                    setSavedBanner(null);
                    setForm((prev) => ({
                      ...prev,
                      events: { ...prev.events, [card.eventType]: next },
                    }));
                  }}
                  label={card.toggleLabel}
                  description={card.toggleDescription}
                />

                <div className="space-y-4">
                  {card.templates.map((tpl) => {
                    const text = form.templates[tpl.key];
                    const check = validateNotificationTemplate(text);
                    const isPreviewSelected = selectedPreviewKey === tpl.key;

                    return (
                      <div
                        key={tpl.key}
                        className={`rounded-2xl border p-3.5 transition ${
                          !check.valid
                            ? 'border-[#EF4444]/60 bg-[#1B1212]'
                            : isPreviewSelected
                              ? 'border-[#FFC800]/45 bg-[#131313]'
                              : 'border-[#242424] bg-[#111111]'
                        }`}
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white">{tpl.title}</span>
                            {tpl.badge === 'delivery' && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#FFC800]/15 px-2 py-0.5 text-[10px] font-bold text-[#FFC800]">
                                <Truck className="h-3 w-3" /> Delivery
                              </span>
                            )}
                            {tpl.badge === 'pickup' && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                                <Store className="h-3 w-3" /> Retirada
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedPreviewKey(tpl.key)}
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                                isPreviewSelected
                                  ? 'bg-[#FFC800] text-[#080808]'
                                  : 'border border-[#2C2C2C] bg-[#181818] text-[#BDBDBD] hover:text-white'
                              }`}
                            >
                              <Eye className="h-3 w-3" />
                              Pré-visualizar
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => restoreSingleDefault(tpl.key)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#2C2C2C] bg-[#181818] px-2.5 py-1 text-[11px] font-semibold text-[#A5A5A5] transition hover:border-[#FFC800] hover:text-[#FFC800]"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Padrão
                              </button>
                            )}
                          </div>
                        </div>

                        <textarea
                          rows={6}
                          disabled={!canEdit}
                          value={text}
                          onFocus={() => setSelectedPreviewKey(tpl.key)}
                          onChange={(e) => updateTemplate(tpl.key, e.target.value)}
                          className="w-full rounded-xl border border-[#2B2B2B] bg-[#0B0B0B] p-3 font-sans text-xs leading-relaxed text-white focus:border-[#FFC800] focus:outline-none disabled:opacity-60"
                        />

                        {canEdit && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {NOTIFICATION_VARIABLE_CATALOG.map((v) => (
                              <button
                                key={v.key}
                                type="button"
                                onClick={() => appendVariable(tpl.key, v.token)}
                                className="rounded-md border border-[#282828] bg-[#181818] px-2 py-0.5 font-mono text-[10px] text-[#CFCFCF] transition hover:border-[#FFC800]/60 hover:text-[#FFC800]"
                              >
                                + {v.token}
                              </button>
                            ))}
                          </div>
                        )}

                        {!check.valid && (
                          <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#F87171]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            {check.error}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        {/* Coluna de Pré-visualização estilo WhatsApp */}
        <aside className="xl:col-span-5">
          <div className="sticky top-4 space-y-4 rounded-3xl border border-[#262626] bg-[#161616] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFC800]/15 text-[#FFC800]">
                  <MessageSquareText className="h-4 w-4" />
                </div>
                <div>
                  <h4 className="font-display text-sm font-bold text-white">
                    Pré-visualização no WhatsApp
                  </h4>
                  <p className="text-[11px] text-[#9C9C9C]">{activePreviewMeta.title}</p>
                </div>
              </div>
            </div>

            {/* Simulação de bolha WhatsApp */}
            <div className="rounded-2xl border border-[#262626] bg-[#0B141A] p-4">
              <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2 text-[11px]">
                <span className="font-bold text-white">
                  {storeSettings.name || 'Lanchonete Martins'}
                </span>
                <span className="rounded-full bg-[#FFC800]/15 px-2 py-0.5 text-[10px] font-bold text-[#FFC800]">
                  Notificação automática
                </span>
              </div>

              <div className="ml-auto max-w-[92%] rounded-2xl rounded-tr-sm bg-[#005C4B] px-3.5 py-2.5 text-xs leading-relaxed text-[#E9EDEF] shadow">
                <p className="whitespace-pre-wrap">{previewText}</p>
                <div className="mt-1.5 flex items-center justify-end gap-1 text-[10px] text-emerald-200/75">
                  <span>19:42</span>
                  <Check className="h-3 w-3" />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#242424] bg-[#111111] p-3.5 text-[11px] leading-relaxed text-[#9C9C9C] space-y-1.5">
              <p className="font-bold text-white">Dados aplicados na simulação</p>
              <p>
                Cliente: <span className="text-[#E5E5E5]">Mariana Oliveira</span> • Pedido:{' '}
                <span className="text-[#FFC800]">#1042</span>
              </p>
              <p>
                Estabelecimento:{' '}
                <span className="text-[#E5E5E5]">{storeSettings.name || 'Lanchonete Martins'}</span>
              </p>
              <p>
                Endereço:{' '}
                <span className="text-[#E5E5E5]">
                  {storeAddressFormatted || 'Não cadastrado (linha ocultada automaticamente)'}
                </span>
              </p>
            </div>

            {canEdit && (
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={isSaving || !validation.valid}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FFC800] px-4 py-3 text-xs font-extrabold text-[#080808] shadow-md shadow-[#FFC800]/15 transition hover:bg-[#F4B900] disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {isSaving ? 'Salvando alterações...' : 'Salvar configurações'}
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
