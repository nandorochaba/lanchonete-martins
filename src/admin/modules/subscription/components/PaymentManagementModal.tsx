import {
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Headphones,
  History,
  Info,
  MessageCircle,
  RefreshCw,
  ShieldAlert,
  AlertTriangle,
  X,
  Calendar,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { BRAND_FALLBACK_IMAGES } from '../../../../data/fallbackImages';
import type { UseBillingResult } from '../hooks/useBilling';
import type {
  SubscriptionInvoice,
  SubscriptionPaymentMethodType,
  SubscriptionRecord,
} from '../schemas/subscriptionSchema';
import {
  buildSupportChannelUrl,
  evaluateDelinquency,
  formatCurrencyBR,
  formatDateBR,
  SUBSCRIPTION_STATUS_META,
} from '../utils/billingUtils';

type PaymentTab = 'payment_method' | 'invoices' | 'history';

interface PaymentManagementModalProps {
  open: boolean;
  onClose: () => void;
  subscription: SubscriptionRecord;
  billing: UseBillingResult;
}

function PixLogoIcon({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12 2.2 15.8 6c.4.4.4 1 0 1.4l-2.3 2.3a2.1 2.1 0 0 1-3 0L8.2 7.4a1 1 0 0 1 0-1.4L12 2.2Z"
        fill="#32BCAD"
      />
      <path
        d="M12 21.8 8.2 18a1 1 0 0 1 0-1.4l2.3-2.3a2.1 2.1 0 0 1 3 0l2.3 2.3a1 1 0 0 1 0 1.4L12 21.8Z"
        fill="#32BCAD"
      />
      <path
        d="M2.2 12 6 8.2a1 1 0 0 1 1.4 0l2.3 2.3a2.1 2.1 0 0 1 0 3L7.4 15.8a1 1 0 0 1-1.4 0L2.2 12Z"
        fill="#32BCAD"
      />
      <path
        d="M21.8 12 18 15.8a1 1 0 0 1-1.4 0l-2.3-2.3a2.1 2.1 0 0 1 0-3l2.3-2.3a1 1 0 0 1 1.4 0L21.8 12Z"
        fill="#32BCAD"
      />
    </svg>
  );
}

function formatMonthPeriodBR(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const raw = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    month: 'long',
    year: 'numeric',
  }).format(d);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function getInvoiceBadge(status: SubscriptionInvoice['status']) {
  switch (status) {
    case 'paid':
      return {
        label: 'Paga',
        chargeLabel: 'Pagamento aprovado',
        cls: 'border-[#16C75B]/40 bg-[#16C75B]/15 text-[#16C75B]',
      };
    case 'pending':
      return {
        label: 'Pendente',
        chargeLabel: 'Pagamento pendente',
        cls: 'border-[#FFC800]/40 bg-[#FFC800]/15 text-[#FFC800]',
      };
    case 'overdue':
      return {
        label: 'Vencida',
        chargeLabel: 'Pagamento pendente',
        cls: 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#FCA5A5]',
      };
    case 'failed':
    case 'chargeback':
      return {
        label: 'Recusada',
        chargeLabel: 'Pagamento recusado',
        cls: 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#FCA5A5]',
      };
    case 'refunded':
      return {
        label: 'Estornada',
        chargeLabel: 'Pagamento estornado',
        cls: 'border-[#3B82F6]/40 bg-[#3B82F6]/15 text-[#93C5FD]',
      };
    default:
      return {
        label: 'Cancelada',
        chargeLabel: 'Cancelada',
        cls: 'border-[#383838] bg-[#242424] text-[#B5B5B5]',
      };
  }
}

export function PaymentManagementModal({
  open,
  onClose,
  subscription,
  billing,
}: PaymentManagementModalProps) {
  const [activeTab, setActiveTab] = useState<PaymentTab>('payment_method');
  const [showMethodSelector, setShowMethodSelector] = useState(false);
  const [updatingMethod, setUpdatingMethod] = useState(false);
  const [busyInvoiceId, setBusyInvoiceId] = useState<string | null>(null);
  const [expandedChargeId, setExpandedChargeId] = useState<string | null>(null);
  const contentScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
  }, [activeTab, open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        billing.clearFeedback();
        onClose();
      }
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, billing]);

  if (!open) return null;

  const delinquency = evaluateDelinquency(subscription);
  const effectiveStatus = delinquency.effectiveStatus;
  const statusMeta = SUBSCRIPTION_STATUS_META[effectiveStatus];

  const supportHref = buildSupportChannelUrl(subscription.support, {
    tenantName: subscription.tenantName,
    planName: subscription.plan.name,
    statusLabel: statusMeta.shortLabel,
  });

  // Banner de status dinâmico (Verde: Ativa | Amarelo: Aguardando | Vermelho: Em atraso / Suspensa)
  const bannerConfig =
    effectiveStatus === 'active'
      ? {
          wrap: 'border-[#16C75B]/35 bg-gradient-to-r from-[#0E2F1C] via-[#0E2718] to-[#0C1D12]',
          iconWrap: 'bg-[#16C75B] text-white',
          Icon: Check,
          title: 'Pagamento em dia',
          subtitle: 'Sua assinatura está ativa e todos os serviços estão disponíveis.',
        }
      : effectiveStatus === 'awaiting_payment' || effectiveStatus === 'payment_pending'
        ? {
            wrap: 'border-[#FFC800]/40 bg-gradient-to-r from-[#2D240B] via-[#221B0A] to-[#17130A]',
            iconWrap: 'bg-[#FFC800] text-[#080808]',
            Icon: AlertTriangle,
            title: 'Aguardando pagamento',
            subtitle:
              delinquency.alertMessage ||
              'Existe uma fatura aguardando confirmação de pagamento.',
          }
        : {
            wrap: 'border-[#EF4444]/40 bg-gradient-to-r from-[#341111] via-[#261010] to-[#1A0D0D]',
            iconWrap: 'bg-[#EF4444] text-white',
            Icon: ShieldAlert,
            title: effectiveStatus === 'suspended' ? 'Assinatura suspensa' : 'Pagamento em atraso',
            subtitle:
              delinquency.alertMessage ||
              'Regularize o pagamento para manter todos os serviços ativos.',
          };

  const BannerIcon = bannerConfig.Icon;

  async function handleSelectMethod(type: SubscriptionPaymentMethodType) {
    setUpdatingMethod(true);
    try {
      const res = await billing.updateMethod(type);
      if (res.ok) {
        setShowMethodSelector(false);
      }
    } finally {
      setUpdatingMethod(false);
    }
  }

  function handleClose() {
    billing.clearFeedback();
    setShowMethodSelector(false);
    onClose();
  }

  const navItems: Array<{ id: PaymentTab; label: string; icon: typeof CreditCard }> = [
    { id: 'payment_method', label: 'Forma de Pagamento', icon: CreditCard },
    { id: 'invoices', label: 'Faturas', icon: FileText },
    { id: 'history', label: 'Histórico de Cobranças', icon: History },
  ];

  const isPix = subscription.paymentMethod.type === 'pix';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gerenciar Pagamento"
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 backdrop-blur-xs sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="animate-scale-in relative flex h-[min(88dvh,700px)] w-full max-w-[980px] flex-col overflow-hidden rounded-2xl border border-[#2A2A2A] bg-[#0D0D0D] shadow-2xl shadow-black/90 md:grid md:h-[min(560px,88dvh)] md:grid-cols-[248px_minmax(0,1fr)]">
        {/* Acentos gráficos amarelos nos cantos inferiores (fiel à referência) */}
        <svg
          viewBox="0 0 120 36"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-0 z-20 h-6 w-24 opacity-90"
        >
          <path d="M0 36L0 14L68 36H0Z" fill="#FFC800" />
          <path d="M0 36L28 24L96 36H0Z" fill="#F4B900" fillOpacity="0.65" />
        </svg>
        <svg
          viewBox="0 0 120 44"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-0 z-20 h-8 w-24 opacity-90"
        >
          <path d="M120 44V8L78 44H120Z" fill="#FFC800" />
          <path d="M120 44L96 22L54 44H120Z" fill="#F4B900" fillOpacity="0.65" />
        </svg>

        {/* Botão Fechar (canto superior direito) */}
        <button
          type="button"
          onClick={handleClose}
          aria-label="Fechar janela"
          className="absolute right-5 top-4 z-30 flex h-8 w-8 items-center justify-center rounded-lg text-[#9E9E9E] transition hover:bg-[#1E1E1E] hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>

        {/* ==================== SIDEBAR ESQUERDA ==================== */}
        <aside className="flex shrink-0 flex-col justify-between border-b border-[#1E1E1E] bg-[#101010] p-4 sm:p-5 md:h-full md:min-h-0 md:overflow-y-auto md:border-b-0 md:border-r">
          <div>
            {/* Logo oficial + Título */}
            <div className="flex flex-col items-center text-center">
              <img
                src={BRAND_FALLBACK_IMAGES.logo}
                alt="Lanchonete Martins"
                className="h-12 w-auto object-contain sm:h-14"
              />
              <h2 className="font-display mt-3 text-base font-extrabold leading-tight text-white">
                Gerenciamento
                <br className="hidden md:inline" /> de Pagamento
              </h2>
              <p className="mt-1.5 hidden text-[11.5px] leading-relaxed text-[#9C9C9C] md:block">
                Aqui você pode gerenciar sua assinatura e consultar seus pagamentos.
              </p>
            </div>

            {/* Navegação exclusiva das 3 áreas */}
            <nav
              aria-label="Áreas de pagamento"
              className="mt-4 flex gap-1.5 overflow-x-auto pb-1 md:mt-6 md:flex-col md:gap-1.5 md:overflow-visible md:pb-0"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      billing.clearFeedback();
                    }}
                    className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-bold transition-all duration-150 md:w-full md:text-[13px] ${
                      active
                        ? 'bg-[#FFC800] text-[#080808] shadow-md shadow-[#FFC800]/20'
                        : 'text-[#CFCFCF] hover:bg-[#1A1A1A] hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-[#080808]' : 'text-[#A5A5A5]'
                      }`}
                    />
                    <span className="whitespace-nowrap">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Card inferior de Suporte na sidebar (visível no desktop) */}
          <div className="mt-6 hidden rounded-2xl border border-[#242424] bg-[#141414] p-4 md:block">
            <div className="flex items-center gap-2.5">
              <Headphones className="h-6 w-6 shrink-0 text-[#FFC800]" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-white">Precisa de ajuda?</p>
                <p className="text-[11px] text-[#A5A5A5]">Fale com nosso suporte.</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (supportHref) {
                  window.open(supportHref, '_blank', 'noopener,noreferrer');
                }
              }}
              disabled={!supportHref}
              className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-full border border-[#FFC800]/75 bg-[#1B1810]/60 px-3 py-2 text-xs font-extrabold text-[#FFC800] transition hover:bg-[#FFC800] hover:text-[#080808] disabled:opacity-50"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>Entrar em Contato</span>
            </button>
          </div>
        </aside>

        {/* ==================== ÁREA PRINCIPAL DIREITA ==================== */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#0D0D0D]">
          <div
            ref={contentScrollRef}
            className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 pb-4 sm:p-7 sm:pb-5"
          >
            {/* Feedback de operação (sucesso / erro / aviso) */}
            {billing.actionFeedback && (
              <div
                role="status"
                className={`rounded-xl border px-4 py-3 text-xs font-medium ${
                  billing.actionFeedback.type === 'success'
                    ? 'border-[#16C75B]/40 bg-[#16C75B]/15 text-[#BBF7D0]'
                    : billing.actionFeedback.type === 'error'
                      ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#FECACA]'
                      : 'border-[#FFC800]/40 bg-[#FFC800]/10 text-[#FDE68A]'
                }`}
              >
                {billing.actionFeedback.text}
              </div>
            )}

            {/* ==================== ABA 1: FORMA DE PAGAMENTO ==================== */}
            {activeTab === 'payment_method' && (
              <>
                {/* Cabeçalho da aba */}
                <div className="flex items-start gap-3.5 pr-8">
                  <CreditCard className="mt-0.5 h-8 w-8 shrink-0 text-[#FFC800]" />
                  <div>
                    <h3 className="font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                      Forma de Pagamento
                    </h3>
                    <p className="mt-0.5 text-xs text-[#A5A5A5] sm:text-[13.5px]">
                      Veja e gerencie sua forma de pagamento atual.
                    </p>
                  </div>
                </div>

                {/* Banner de status + Próximo vencimento */}
                <div
                  className={`flex flex-col gap-4 rounded-2xl border px-5 py-4 sm:flex-row sm:items-center sm:justify-between ${bannerConfig.wrap}`}
                >
                  <div className="flex items-center gap-3.5">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${bannerConfig.iconWrap}`}
                    >
                      <BannerIcon className="h-5 w-5 stroke-[2.75]" />
                    </span>
                    <div>
                      <p className="text-base font-extrabold text-white">{bannerConfig.title}</p>
                      <p className="mt-0.5 text-xs text-[#D4D4D4]">{bannerConfig.subtitle}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 border-t border-white/10 pt-3 sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
                    <Calendar className="h-6 w-6 shrink-0 text-[#FFC800]" />
                    <div>
                      <p className="text-[11px] font-medium text-[#C5C5C5]">Próximo vencimento</p>
                      <p className="text-lg font-extrabold tabular-nums text-white">
                        {formatDateBR(subscription.dueDate ?? subscription.nextBillingAt)}
                      </p>
                      <p className="text-[11px] text-[#A5A5A5]">
                        {subscription.plan.name} • {formatCurrencyBR(subscription.plan.price)}/mês
                      </p>
                    </div>
                  </div>
                </div>

                {/* Card 1: Sua Forma de Pagamento */}
                <section className="rounded-2xl border border-[#262626] bg-[#161616] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <CreditCard className="h-5 w-5 text-[#FFC800]" />
                      <h4 className="font-display text-sm font-extrabold text-white sm:text-[15px]">
                        Sua Forma de Pagamento
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowMethodSelector((v) => !v)}
                      className="rounded-lg border border-[#303030] bg-[#1E1E1E] px-3 py-1.5 text-xs font-bold text-[#E5E5E5] transition hover:border-[#FFC800]/60 hover:text-[#FFC800]"
                    >
                      {showMethodSelector ? 'Fechar opções' : 'Gerenciar Forma de Pagamento'}
                    </button>
                  </div>

                  {/* Caixa interna do método principal */}
                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#242424] bg-[#111111] p-3.5">
                    <div className="flex items-center gap-3.5">
                      <span className="flex h-12 w-16 shrink-0 items-center justify-center rounded-xl border border-[#262626] bg-[#181818]">
                        {isPix ? (
                          <PixLogoIcon className="h-7 w-7" />
                        ) : (
                          <CreditCard className="h-6 w-6 text-[#FFC800]" />
                        )}
                      </span>
                      <div>
                        <p className="text-base font-extrabold text-white">
                          {subscription.paymentMethod.label}
                        </p>
                        <p className="text-xs text-[#A5A5A5]">
                          {isPix
                            ? 'Pagamento instantâneo e seguro'
                            : 'Pagamento no cartão com taxas repassadas no checkout'}
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#16C75B]/45 bg-[#16C75B]/15 px-3.5 py-1 text-xs font-extrabold text-[#16C75B]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Ativo
                    </span>
                  </div>

                  {/* Seletor para alterar a forma de pagamento preferencial */}
                  {showMethodSelector && (
                    <div className="mt-3.5 rounded-xl border border-[#262626] bg-[#121212] p-3.5">
                      <p className="text-xs font-semibold text-[#D4D4D4]">
                        Escolha sua forma de pagamento preferencial para as próximas cobranças:
                      </p>
                      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <button
                          type="button"
                          disabled={updatingMethod}
                          onClick={() => void handleSelectMethod('pix')}
                          className={`flex items-center justify-between rounded-xl border px-3.5 py-3 text-left transition ${
                            isPix
                              ? 'border-[#FFC800] bg-[#FFC800]/10'
                              : 'border-[#2A2A2A] bg-[#181818] hover:border-[#FFC800]/50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <PixLogoIcon className="h-5 w-5 shrink-0" />
                            <div>
                              <p className="text-xs font-bold text-white">Pix (Sem taxa)</p>
                              <p className="text-[11px] text-[#A5A5A5]">
                                {formatCurrencyBR(subscription.plan.price)} exatos
                              </p>
                            </div>
                          </div>
                          {isPix && <Check className="h-4 w-4 text-[#FFC800]" />}
                        </button>

                        <button
                          type="button"
                          disabled={updatingMethod}
                          onClick={() => void handleSelectMethod('credit_card')}
                          className={`flex items-center justify-between rounded-xl border px-3.5 py-3 text-left transition ${
                            !isPix
                              ? 'border-[#FFC800] bg-[#FFC800]/10'
                              : 'border-[#2A2A2A] bg-[#181818] hover:border-[#FFC800]/50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <CreditCard className="h-5 w-5 shrink-0 text-[#FFC800]" />
                            <div>
                              <p className="text-xs font-bold text-white">Cartão de Crédito</p>
                              <p className="text-[11px] text-[#A5A5A5]">
                                Taxas do cartão no pagamento
                              </p>
                            </div>
                          </div>
                          {!isPix && <Check className="h-4 w-4 text-[#FFC800]" />}
                        </button>
                      </div>
                    </div>
                  )}
                </section>

                {/* Card 2: Faturas (atalho direto) */}
                <section className="flex flex-col gap-3 rounded-2xl border border-[#262626] bg-[#161616] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3.5">
                    <FileText className="h-5 w-5 shrink-0 text-[#FFC800]" />
                    <div>
                      <h4 className="font-display text-sm font-extrabold text-white sm:text-[15px]">
                        Faturas
                      </h4>
                      <p className="text-xs text-[#A5A5A5]">
                        Acesse suas faturas e comprovantes de pagamento.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('invoices')}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-[#323232] bg-[#1D1D1D] px-4 py-2 text-xs font-bold text-white transition hover:border-[#FFC800]/60 hover:text-[#FFC800]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Ver Faturas
                  </button>
                </section>

                {/* Card 3: Histórico de Cobranças (atalho direto) */}
                <section className="flex flex-col gap-3 rounded-2xl border border-[#262626] bg-[#161616] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3.5">
                    <History className="h-5 w-5 shrink-0 text-[#FFC800]" />
                    <div>
                      <h4 className="font-display text-sm font-extrabold text-white sm:text-[15px]">
                        Histórico de Cobranças
                      </h4>
                      <p className="text-xs text-[#A5A5A5]">
                        Consulte o histórico de suas cobranças e pagamentos.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('history')}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-[#323232] bg-[#1D1D1D] px-4 py-2 text-xs font-bold text-white transition hover:border-[#FFC800]/60 hover:text-[#FFC800]"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    Ver Histórico
                  </button>
                </section>
              </>
            )}

            {/* ==================== ABA 2: FATURAS ==================== */}
            {activeTab === 'invoices' && (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
                  <div className="flex items-start gap-3.5">
                    <FileText className="mt-0.5 h-8 w-8 shrink-0 text-[#FFC800]" />
                    <div>
                      <h3 className="font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                        Faturas
                      </h3>
                      <p className="mt-0.5 text-xs text-[#A5A5A5] sm:text-[13.5px]">
                        Consulte e acesse suas faturas de assinatura.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void billing.refreshBilling()}
                    disabled={billing.isLoading}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#303030] bg-[#1B1B1B] px-3.5 py-2 text-xs font-bold text-white transition hover:border-[#FFC800]/60 hover:text-[#FFC800] disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${billing.isLoading ? 'animate-spin' : ''}`} />
                    Atualizar
                  </button>
                </div>

                {billing.error ? (
                  <div className="rounded-2xl border border-[#EF4444]/35 bg-[#EF4444]/10 px-4 py-3 text-xs text-[#FECACA]">
                    {billing.error}
                  </div>
                ) : billing.isLoading && billing.invoices.length === 0 ? (
                  <div className="space-y-3">
                    <div className="skeleton-shimmer h-20 rounded-2xl" />
                    <div className="skeleton-shimmer h-20 rounded-2xl" />
                  </div>
                ) : billing.invoices.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-[#262626] bg-[#161616] px-6 py-12 text-center">
                    <FileText className="h-10 w-10 text-[#525252]" />
                    <p className="mt-3 text-sm font-bold text-white">Nenhuma fatura emitida</p>
                    <p className="mt-1 text-xs text-[#A5A5A5]">
                      Quando suas faturas forem geradas, elas aparecerão listadas aqui.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {billing.invoices.map((inv) => {
                      const badge = getInvoiceBadge(inv.status);
                      const canPay =
                        inv.status === 'pending' || inv.status === 'overdue' || inv.status === 'failed';
                      const isBusy = busyInvoiceId === inv.id;

                      return (
                        <div
                          key={inv.id}
                          className="flex flex-col gap-3 rounded-2xl border border-[#262626] bg-[#161616] p-4 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-extrabold text-white">
                                {inv.referenceCode}
                              </span>
                              <span
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </div>
                            <p className="text-xs text-[#CFCFCF]">
                              Referência: <strong>{formatMonthPeriodBR(inv.dueDate)}</strong>
                            </p>
                            <p className="text-[11.5px] text-[#A5A5A5]">
                              Emissão: {formatDateBR(inv.createdAt)} • Vencimento:{' '}
                              <strong className="text-[#E5E5E5]">{formatDateBR(inv.dueDate)}</strong>
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2.5 sm:justify-end">
                            <span className="text-base font-extrabold tabular-nums text-white">
                              {formatCurrencyBR(inv.amount)}
                            </span>

                            {inv.receiptUrl && (
                              <a
                                href={inv.receiptUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-xl border border-[#303030] bg-[#1E1E1E] px-3 py-1.5 text-xs font-bold text-white transition hover:border-[#FFC800]/60 hover:text-[#FFC800]"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Comprovante
                              </a>
                            )}

                            {canPay && (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    setBusyInvoiceId(inv.id);
                                    try {
                                      await billing.startCheckout(inv.id);
                                    } finally {
                                      setBusyInvoiceId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-3.5 py-1.5 text-xs font-extrabold text-[#080808] transition hover:bg-[#F4B900] disabled:opacity-60"
                                >
                                  {isBusy ? 'Abrindo...' : 'Pagar Fatura'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    setBusyInvoiceId(inv.id);
                                    try {
                                      await billing.verifyInvoicePayment(inv.id);
                                    } finally {
                                      setBusyInvoiceId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded-xl border border-[#303030] bg-[#1E1E1E] px-2.5 py-1.5 text-xs font-semibold text-[#D4D4D4] transition hover:border-[#FFC800]/60 hover:text-white disabled:opacity-60"
                                >
                                  <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                                  Verificar
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* ==================== ABA 3: HISTÓRICO DE COBRANÇAS ==================== */}
            {activeTab === 'history' && (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
                  <div className="flex items-start gap-3.5">
                    <History className="mt-0.5 h-8 w-8 shrink-0 text-[#FFC800]" />
                    <div>
                      <h3 className="font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                        Histórico de Cobranças
                      </h3>
                      <p className="mt-0.5 text-xs text-[#A5A5A5] sm:text-[13.5px]">
                        Acompanhe todas as cobranças realizadas na sua assinatura.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void billing.refreshBilling()}
                    disabled={billing.isLoading}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#303030] bg-[#1B1B1B] px-3.5 py-2 text-xs font-bold text-white transition hover:border-[#FFC800]/60 hover:text-[#FFC800] disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${billing.isLoading ? 'animate-spin' : ''}`} />
                    Atualizar
                  </button>
                </div>

                {billing.invoices.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-[#262626] bg-[#161616] px-6 py-12 text-center">
                    <History className="h-10 w-10 text-[#525252]" />
                    <p className="mt-3 text-sm font-bold text-white">Nenhuma cobrança registrada</p>
                    <p className="mt-1 text-xs text-[#A5A5A5]">
                      O histórico cronológico das cobranças da sua assinatura aparecerá aqui.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {billing.invoices.map((inv) => {
                      const badge = getInvoiceBadge(inv.status);
                      const isExpanded = expandedChargeId === inv.id;
                      const methodLabel =
                        inv.paymentMethod === 'credit_card' ? 'Cartão de Crédito' : 'Pix';

                      return (
                        <div
                          key={inv.id}
                          className="overflow-hidden rounded-2xl border border-[#262626] bg-[#161616]"
                        >
                          <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-white">
                                  Assinatura {subscription.plan.name} — {formatMonthPeriodBR(inv.dueDate)}
                                </span>
                                <span
                                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${badge.cls}`}
                                >
                                  {badge.chargeLabel}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-[#A5A5A5]">
                                Data: {formatDateBR(inv.paidAt ?? inv.dueDate)} • Forma:{' '}
                                <strong className="text-[#E5E5E5]">{methodLabel}</strong>
                              </p>
                            </div>

                            <div className="flex items-center justify-between gap-3 sm:justify-end">
                              <span className="text-sm font-extrabold tabular-nums text-white">
                                {formatCurrencyBR(inv.amount)}
                              </span>
                              <button
                                type="button"
                                onClick={() => setExpandedChargeId(isExpanded ? null : inv.id)}
                                className="inline-flex items-center gap-1 rounded-xl border border-[#303030] bg-[#1E1E1E] px-3 py-1.5 text-xs font-semibold text-[#D4D4D4] transition hover:border-[#FFC800]/60 hover:text-white"
                              >
                                Detalhes
                                {isExpanded ? (
                                  <ChevronUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="border-t border-[#222222] bg-[#121212] px-4 py-3 text-xs text-[#B5B5B5]">
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                <p>
                                  <span className="text-[#8E8E8E]">Identificação:</span>{' '}
                                  <strong className="text-white">{inv.referenceCode}</strong>
                                </p>
                                <p>
                                  <span className="text-[#8E8E8E]">Vencimento:</span>{' '}
                                  <strong className="text-white">{formatDateBR(inv.dueDate)}</strong>
                                </p>
                                <p>
                                  <span className="text-[#8E8E8E]">Forma de pagamento:</span>{' '}
                                  <strong className="text-white">{methodLabel}</strong>
                                </p>
                                <p>
                                  <span className="text-[#8E8E8E]">Situação:</span>{' '}
                                  <strong className="text-white">{badge.chargeLabel}</strong>
                                </p>
                              </div>
                              {inv.paidAt && (
                                <p className="mt-2 text-[#16C75B]">
                                  Confirmado em {formatDateBR(inv.paidAt)}
                                </p>
                              )}
                              {inv.receiptUrl && (
                                <a
                                  href={inv.receiptUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-2.5 inline-flex items-center gap-1.5 font-bold text-[#FFC800] hover:underline"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                  Abrir comprovante de pagamento
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Rodapé informativo discreto (fixo na base da área direita) */}
          <div className="flex shrink-0 items-center gap-2 border-t border-[#1E1E1E] bg-[#0D0D0D] px-5 py-3.5 text-xs text-[#9E9E9E] sm:px-7">
            <Info className="h-4 w-4 shrink-0 text-[#A5A5A5]" />
            <span>
              As cobranças são processadas com segurança pelo nosso parceiro de pagamentos.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
