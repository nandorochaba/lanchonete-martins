import {
  Bell,
  Bot,
  Check,
  HelpCircle,
  MessageSquareHeart,
  Plus,
  QrCode,
  Save,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  UserRoundCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import type { AssistantBehaviorRules, AssistantSettings } from '../../types';
import { OrderNotificationsSettingsSection } from './OrderNotificationsSettingsSection';

const PERSONALITY_PRESETS = [
  'Simpático, acolhedor e rápido nas respostas',
  'Objetivo, educado e direto ao ponto',
  'Descontraído e caloroso, com jeitinho mineiro',
];

const COMMUNICATION_STYLES: Array<{
  id: AssistantSettings['communicationStyle'];
  label: string;
  description: string;
}> = [
  {
    id: 'curto',
    label: 'Mensagens curtas',
    description: 'Respostas rápidas e diretas, fáceis de ler no celular.',
  },
  {
    id: 'equilibrado',
    label: 'Equilibrado',
    description: 'Simpático e claro, sem mandar textos longos demais.',
  },
  {
    id: 'detalhado',
    label: 'Mais detalhado',
    description: 'Explica com mais calma ingredientes, opções e valores.',
  },
];

interface RuleGroupConfig {
  title: string;
  subtitle: string;
  icon: typeof MessageSquareHeart;
  items: Array<{ key: keyof AssistantBehaviorRules; label: string }>;
}

const RULE_GROUPS: RuleGroupConfig[] = [
  {
    title: 'Como o assistente deve atender',
    subtitle: 'Define o jeito de falar com os clientes no WhatsApp.',
    icon: MessageSquareHeart,
    items: [
      { key: 'bePoliteAndCordial', label: 'Ser educado e cordial em todas as mensagens' },
      { key: 'useShortMessages', label: 'Responder com mensagens curtas e fáceis de ler' },
      { key: 'avoidLongReplies', label: 'Evitar textos longos e repetitivos' },
      { key: 'useNaturalLanguage', label: 'Usar linguagem simples e natural' },
      { key: 'beObjectiveAndHelpful', label: 'Ser objetivo e prestativo' },
    ],
  },
  {
    title: 'Sobre os pedidos e o cardápio',
    subtitle: 'Garante respostas corretas usando sempre os dados oficiais da lanchonete.',
    icon: ShoppingBag,
    items: [
      { key: 'checkAvailableProducts', label: 'Informar apenas produtos disponíveis no cardápio' },
      { key: 'informPricesCorrectly', label: 'Informar os preços corretamente' },
      { key: 'explainOptionsAndAddons', label: 'Explicar tamanhos, sabores e adicionais quando perguntado' },
      { key: 'guideToCatalogCheckout', label: 'Orientar o cliente a finalizar o pedido pelo cardápio online' },
      { key: 'neverInventItemsOrPrices', label: 'Nunca inventar itens, promoções ou valores' },
    ],
  },
  {
    title: 'Quando não souber responder',
    subtitle: 'Evita respostas erradas quando o cliente faz uma pergunta fora do comum.',
    icon: HelpCircle,
    items: [
      {
        key: 'politelyAdmitUncertainty',
        label: 'Informar educadamente que não possui essa informação',
      },
      {
        key: 'escalateUnknownToHuman',
        label: 'Encaminhar a dúvida para um atendente da lanchonete',
      },
    ],
  },
  {
    title: 'Quando chamar um atendente humano',
    subtitle: 'Situações em que o assistente pausa e chama alguém da sua equipe.',
    icon: UserRoundCheck,
    items: [
      { key: 'handoffOnCustomerRequest', label: 'Quando o cliente pedir para falar com uma pessoa' },
      { key: 'handoffOnUnresolvedDoubt', label: 'Quando houver dúvida não resolvida' },
      { key: 'handoffOnOrderProblem', label: 'Quando houver problema com um pedido' },
      { key: 'handoffOnComplaint', label: 'Quando houver reclamação' },
      { key: 'handoffOutsideRules', label: 'Quando o pedido fugir das regras da lanchonete' },
    ],
  },
];

function ToggleSwitch({
  checked,
  onChange,
  disabled,
  label,
  description,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
  description: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center justify-between gap-4 rounded-2xl border p-4 text-left transition ${
        checked
          ? 'border-[#FFC800]/35 bg-[#FFC800]/[0.06]'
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

export function AssistantPage() {
  const { assistantSettings, updateAssistantSettings, showFloatingToast } = useAdminStore();
  const { can } = useAdminAuth();
  const canEdit = can('assistant', 'edit');

  const [activeTab, setActiveTab] = useState<'behavior' | 'notifications' | 'faqs'>('behavior');
  const [form, setForm] = useState<AssistantSettings>(assistantSettings);
  const [newFaqQ, setNewFaqQ] = useState('');
  const [newFaqA, setNewFaqA] = useState('');
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  useEffect(() => {
    setForm(assistantSettings);
  }, [assistantSettings]);

  const showFeedback = (text: string, isError = false) => {
    showFloatingToast(text, isError);
  };

  function toggleRule(key: keyof AssistantBehaviorRules) {
    if (!canEdit) return;
    setForm((prev) => ({
      ...prev,
      rules: {
        ...prev.rules,
        [key]: !prev.rules[key],
      },
    }));
  }

  async function handleSaveConfig() {
    if (isSavingConfig) return;
    setIsSavingConfig(true);
    try {
      const res = await updateAssistantSettings(form);
      showFeedback(res.message, !res.ok);
    } finally {
      setIsSavingConfig(false);
    }
  }

  function handleAddFaq() {
    if (!newFaqQ.trim() || !newFaqA.trim()) {
      showFeedback('Preencha a pergunta e a resposta antes de adicionar.', true);
      return;
    }
    setForm((prev) => ({
      ...prev,
      faqs: [
        ...prev.faqs,
        {
          id: `faq-${Date.now()}`,
          question: newFaqQ.trim(),
          answer: newFaqA.trim(),
          active: true,
        },
      ],
    }));
    setNewFaqQ('');
    setNewFaqA('');
    showFeedback('Pergunta adicionada! Clique em "Salvar configurações" para confirmar.');
  }

  const isRunning = form.enabled && form.autoReplyEnabled;

  return (
    <div className="space-y-5">
      {/* Cabeçalho com status simples e botão principal de salvar */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#262626] bg-[#161616] p-5">
        <div className="flex items-center gap-3.5">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
              isRunning
                ? 'bg-[#FFC800] text-[#080808]'
                : 'bg-[#262626] text-[#9C9C9C]'
            }`}
          >
            <Bot className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-extrabold text-white">
                {form.assistantName || 'Assistente da Lanchonete'}
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  isRunning
                    ? 'bg-[#16C75B]/20 text-[#22E06B] ring-1 ring-[#16C75B]/40'
                    : 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/35'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    isRunning ? 'bg-[#16C75B]' : 'bg-amber-400'
                  }`}
                />
                {isRunning ? 'Atendimento automático ativo' : 'Atendimento automático pausado'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#A5A5A5]">
              Configure como o assistente conversa com seus clientes no WhatsApp.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/admin/whatsapp?tab=conexoes"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#2C2C2C] bg-[#121212] px-3.5 py-2.5 text-xs font-semibold text-white transition hover:border-[#FFC800]"
          >
            <QrCode className="h-4 w-4 text-[#FFC800]" />
            Conectar WhatsApp
          </Link>
          {canEdit && activeTab !== 'notifications' && (
            <button
              type="button"
              disabled={isSavingConfig}
              onClick={() => void handleSaveConfig()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#FFC800] px-4 py-2.5 text-xs font-extrabold text-[#080808] shadow-md shadow-[#FFC800]/15 transition hover:bg-[#F4B900] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {isSavingConfig ? 'Salvando...' : 'Salvar configurações'}
            </button>
          )}
        </div>
      </section>

      {/* Abas simples */}
      <div className="flex flex-wrap gap-1 rounded-xl border border-[#262626] bg-[#141414] p-1 text-xs font-semibold w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('behavior')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 transition ${
            activeTab === 'behavior'
              ? 'bg-[#FFC800] font-bold text-[#080808]'
              : 'text-[#A5A5A5] hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Regras de Atendimento
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('notifications')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 transition ${
            activeTab === 'notifications'
              ? 'bg-[#FFC800] font-bold text-[#080808]'
              : 'text-[#A5A5A5] hover:text-white'
          }`}
        >
          <Bell className="h-3.5 w-3.5" />
          Notificações de Pedidos
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('faqs')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 transition ${
            activeTab === 'faqs'
              ? 'bg-[#FFC800] font-bold text-[#080808]'
              : 'text-[#A5A5A5] hover:text-white'
          }`}
        >
          <HelpCircle className="h-3.5 w-3.5" />
          Perguntas Frequentes ({form.faqs.length})
        </button>
      </div>

      {activeTab === 'notifications' ? (
        <OrderNotificationsSettingsSection canEdit={canEdit} />
      ) : activeTab === 'behavior' ? (
        <div className="space-y-5">
          {/* 1. Controles simples de funcionamento */}
          <section className="rounded-3xl border border-[#262626] bg-[#161616] p-5">
            <h3 className="font-display text-sm font-bold text-white">
              Controles de Funcionamento
            </h3>
            <p className="mt-0.5 text-xs text-[#9C9C9C]">
              Ligue ou desligue o atendimento automático sempre que precisar.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              <ToggleSwitch
                checked={form.enabled}
                disabled={!canEdit}
                onChange={(next) => setForm({ ...form, enabled: next })}
                label="Assistente ligado"
                description="Mantém o assistente virtual disponível no WhatsApp de Atendimento."
              />
              <ToggleSwitch
                checked={form.autoReplyEnabled}
                disabled={!canEdit || !form.enabled}
                onChange={(next) => setForm({ ...form, autoReplyEnabled: next })}
                label="Responder clientes automaticamente"
                description="Tira dúvidas sobre cardápio, preços, entregas e horário sem esperar um atendente."
              />
              <ToggleSwitch
                checked={form.allowHumanHandoff}
                disabled={!canEdit || !form.enabled}
                onChange={(next) => setForm({ ...form, allowHumanHandoff: next })}
                label="Transferir para atendente humano"
                description="Passa a conversa para sua equipe quando o cliente pedir ou houver algum problema."
              />
              <ToggleSwitch
                checked={form.autoPauseOnHumanReply}
                disabled={!canEdit || !form.enabled}
                onChange={(next) => setForm({ ...form, autoPauseOnHumanReply: next })}
                label="Pausar quando um funcionário responder"
                description="O assistente fica em silêncio nessa conversa assim que alguém da equipe responder."
              />
            </div>

            <div className="mt-3">
              <ToggleSwitch
                checked={form.allowAutoResume}
                disabled={!canEdit || !form.enabled}
                onChange={(next) => setForm({ ...form, allowAutoResume: next })}
                label="Permitir retomada do atendimento automático"
                description="Permite devolver a conversa para o assistente quando o atendimento humano terminar."
              />
            </div>
          </section>

          {/* 2. Identidade do Assistente */}
          <section className="rounded-3xl border border-[#262626] bg-[#161616] p-5">
            <h3 className="font-display text-sm font-bold text-white">Identidade do Assistente</h3>
            <p className="mt-0.5 text-xs text-[#9C9C9C]">
              Personalize o nome, o jeito de conversar e a primeira mensagem enviada ao cliente.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#CFCFCF]">
                  Nome do assistente
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={form.assistantName}
                  onChange={(e) => setForm({ ...form, assistantName: e.target.value })}
                  placeholder="Ex: Assistente Martins"
                  className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3.5 py-2.5 text-xs text-white focus:border-[#FFC800] focus:outline-none disabled:opacity-60"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#CFCFCF]">
                  Objetivo principal
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={form.mainGoal}
                  onChange={(e) => setForm({ ...form, mainGoal: e.target.value })}
                  placeholder="Ex: Ajudar clientes a escolher lanches e finalizar o pedido"
                  className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3.5 py-2.5 text-xs text-white focus:border-[#FFC800] focus:outline-none disabled:opacity-60"
                />
              </div>
            </div>

            {/* Forma de comunicação */}
            <div className="mt-4">
              <label className="mb-2 block text-xs font-semibold text-[#CFCFCF]">
                Forma de comunicação
              </label>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {COMMUNICATION_STYLES.map((style) => {
                  const selected = form.communicationStyle === style.id;
                  return (
                    <button
                      key={style.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setForm({ ...form, communicationStyle: style.id })}
                      className={`rounded-2xl border p-3.5 text-left transition ${
                        selected
                          ? 'border-[#FFC800] bg-[#FFC800]/10'
                          : 'border-[#262626] bg-[#111111] hover:border-[#3A3A3A]'
                      } disabled:opacity-60`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">{style.label}</span>
                        {selected && (
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#FFC800] text-[#080808]">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#9C9C9C]">
                        {style.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Personalidade */}
            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-semibold text-[#CFCFCF]">
                Tom e personalidade
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {PERSONALITY_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setForm({ ...form, personality: preset })}
                    className={`rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                      form.personality === preset
                        ? 'border-[#FFC800] bg-[#FFC800]/15 text-[#FFC800]'
                        : 'border-[#2A2A2A] bg-[#111111] text-[#A5A5A5] hover:text-white'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="text"
                disabled={!canEdit}
                value={form.personality}
                onChange={(e) => setForm({ ...form, personality: e.target.value })}
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3.5 py-2.5 text-xs text-white focus:border-[#FFC800] focus:outline-none disabled:opacity-60"
              />
            </div>

            {/* Mensagem de boas-vindas */}
            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-semibold text-[#CFCFCF]">
                Mensagem de boas-vindas
              </label>
              <textarea
                rows={3}
                disabled={!canEdit}
                value={form.welcomeMessage}
                onChange={(e) => setForm({ ...form, welcomeMessage: e.target.value })}
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] p-3 text-xs leading-relaxed text-white focus:border-[#FFC800] focus:outline-none disabled:opacity-60"
              />
            </div>
          </section>

          {/* 3. Regras de Atendimento (4 grupos visuais de fácil entendimento) */}
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#FFC800]" />
              <div>
                <h3 className="font-display text-base font-extrabold text-white">
                  Regras de Atendimento
                </h3>
                <p className="text-xs text-[#9C9C9C]">
                  Marque os comportamentos que o assistente deve seguir ao atender seus clientes.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {RULE_GROUPS.map((group) => {
                const GroupIcon = group.icon;
                return (
                  <div
                    key={group.title}
                    className="rounded-3xl border border-[#262626] bg-[#161616] p-5"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFC800]/15 text-[#FFC800]">
                        <GroupIcon className="h-4 w-4" />
                      </div>
                      <div>
                        <h4 className="font-display text-sm font-bold text-white">
                          {group.title}
                        </h4>
                        <p className="mt-0.5 text-[11px] text-[#9C9C9C]">{group.subtitle}</p>
                      </div>
                    </div>

                    <div className="mt-4 space-y-2">
                      {group.items.map((item) => {
                        const isChecked = Boolean(form.rules?.[item.key]);
                        return (
                          <button
                            key={item.key}
                            type="button"
                            disabled={!canEdit}
                            onClick={() => toggleRule(item.key)}
                            className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                              isChecked
                                ? 'border-[#FFC800]/30 bg-[#1B1912] text-white'
                                : 'border-[#242424] bg-[#111111] text-[#A5A5A5] hover:border-[#333]'
                            } disabled:opacity-60`}
                          >
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                                isChecked
                                  ? 'border-[#FFC800] bg-[#FFC800] text-[#080808]'
                                  : 'border-[#3A3A3A] bg-[#0D0D0D]'
                              }`}
                            >
                              {isChecked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                            </span>
                            <span className="leading-snug">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. Instruções extras opcionais */}
          <section className="rounded-3xl border border-[#262626] bg-[#161616] p-5">
            <h3 className="font-display text-sm font-bold text-white">
              Avisos e Orientações Extras (Opcional)
            </h3>
            <p className="mt-0.5 text-xs text-[#9C9C9C]">
              Se quiser, escreva algum aviso importante da lanchonete para o assistente lembrar nas
              conversas.
            </p>
            <textarea
              rows={3}
              disabled={!canEdit}
              value={form.instructions}
              onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              placeholder="Ex: Sempre lembrar que aceitamos Pix e Dinheiro, e que entregas demoram de 30 a 50 minutos."
              className="mt-3 w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] p-3 text-xs leading-relaxed text-white focus:border-[#FFC800] focus:outline-none disabled:opacity-60"
            />

            {canEdit && (
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  disabled={isSavingConfig}
                  onClick={() => void handleSaveConfig()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#FFC800] px-5 py-2.5 text-xs font-extrabold text-[#080808] transition hover:bg-[#F4B900] disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {isSavingConfig ? 'Salvando...' : 'Salvar configurações'}
                </button>
              </div>
            )}
          </section>
        </div>
      ) : (
        /* ABA PERGUNTAS FREQUENTES */
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-3 rounded-3xl border border-[#262626] bg-[#161616] p-5 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-white">
                  Respostas para Perguntas Comuns
                </h3>
                <p className="text-xs text-[#9C9C9C]">
                  Cadastre respostas prontas para as dúvidas que seus clientes mais fazem.
                </p>
              </div>
            </div>

            {form.faqs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#2A2A2A] bg-[#111111] p-6 text-center text-xs text-[#8E8E8E]">
                Nenhuma pergunta cadastrada ainda. Use o formulário ao lado para adicionar.
              </div>
            ) : (
              <div className="space-y-2.5">
                {form.faqs.map((faq) => (
                  <div
                    key={faq.id}
                    className="rounded-2xl border border-[#262626] bg-[#111111] p-4 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-[#FFC800]">{faq.question}</p>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              faqs: prev.faqs.filter((f) => f.id !== faq.id),
                            }))
                          }
                          className="rounded-lg p-1 text-[#8E8E8E] transition hover:bg-[#1E1E1E] hover:text-[#F87171]"
                          aria-label="Remover pergunta"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="mt-1.5 leading-relaxed text-[#D4D4D4]">{faq.answer}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-4 rounded-3xl border border-[#262626] bg-[#161616] p-5 lg:col-span-5">
            <div>
              <h3 className="font-display text-sm font-bold text-white">Nova Pergunta Frequente</h3>
              <p className="text-xs text-[#9C9C9C]">
                Adicione e depois clique em <strong>Salvar configurações</strong>.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                  Pergunta do cliente
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={newFaqQ}
                  onChange={(e) => setNewFaqQ(e.target.value)}
                  placeholder="Ex: Vocês entregam no meu bairro?"
                  className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3.5 py-2.5 text-xs text-white focus:border-[#FFC800] focus:outline-none disabled:opacity-60"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                  Resposta do assistente
                </label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={newFaqA}
                  onChange={(e) => setNewFaqA(e.target.value)}
                  placeholder="Ex: Entregamos em toda Lagoa Formosa com taxa fixa de entrega!"
                  className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] p-3 text-xs text-white focus:border-[#FFC800] focus:outline-none disabled:opacity-60"
                />
              </div>

              {canEdit && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleAddFaq}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#FFC800]/40 bg-[#FFC800]/10 px-3.5 py-2 text-xs font-bold text-[#FFC800] transition hover:bg-[#FFC800] hover:text-[#080808]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Adicionar à lista
                  </button>
                  <button
                    type="button"
                    disabled={isSavingConfig}
                    onClick={() => void handleSaveConfig()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-4 py-2 text-xs font-extrabold text-[#080808] hover:bg-[#F4B900] disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {isSavingConfig ? 'Salvando...' : 'Salvar configurações'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
