import {
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  MapPin,
  Plus,
  Power,
  Save,
  Store,
  Trash2,
  Truck,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { formatPhoneInput } from '../../../utils/search';
import { AdminIntegrationBanner } from '../../components/ui/AdminEmptyState';
import { ConfirmDialog } from '../../components/ui/AdminModal';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import type { AdminStoreSettings } from '../../types';

export function StorePage() {
  const {
    mode,
    setMode,
    isLiveAuthenticated,
    storeSettings,
    toggleStoreOpen,
    updateStoreSettings,
    updateStorePix,
  } = useAdminStore();
  const { can } = useAdminAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = (() => {
    const aba = searchParams.get('aba');
    if (aba === 'pagamentos' || aba === 'payments') return 'payments' as const;
    if (aba === 'entrega' || aba === 'delivery') return 'delivery' as const;
    if (aba === 'public' || aba === 'informacoes') return 'public' as const;
    return 'hours' as const;
  })();

  const [tab, setTab] = useState<'hours' | 'delivery' | 'payments' | 'public'>(initialTab);
  const [form, setForm] = useState<AdminStoreSettings>(storeSettings);
  const [newNeighborhood, setNewNeighborhood] = useState('');
  const [newExcDate, setNewExcDate] = useState('');
  const [newExcLabel, setNewExcLabel] = useState('');
  const [bulkStoreOpen, setBulkStoreOpen] = useState('09:00');
  const [bulkStoreClose, setBulkStoreClose] = useState('23:00');
  const [bulkDeliveryOpen, setBulkDeliveryOpen] = useState('18:00');
  const [bulkDeliveryClose, setBulkDeliveryClose] = useState('23:00');
  const [pixTypeInput, setPixTypeInput] = useState(storeSettings.pixKeyType || 'Celular');
  const [pixKeyInput, setPixKeyInput] = useState('');
  const [showPixKey, setShowPixKey] = useState(false);
  const [savingPix, setSavingPix] = useState(false);
  const [pixFeedback, setPixFeedback] = useState<{ text: string; isError?: boolean } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  useEffect(() => {
    const aba = searchParams.get('aba');
    if (aba === 'pagamentos' || aba === 'payments') setTab('payments');
    else if (aba === 'entrega' || aba === 'delivery') setTab('delivery');
    else if (aba === 'public' || aba === 'informacoes') setTab('public');
  }, [searchParams]);

  useEffect(() => {
    setForm(storeSettings);
    if (storeSettings.pixKeyType) {
      setPixTypeInput(storeSettings.pixKeyType);
    }
    const firstOpenDay = storeSettings.businessHours.find((h) => !h.isClosed);
    if (firstOpenDay) {
      if (firstOpenDay.opensAt) setBulkStoreOpen(firstOpenDay.opensAt);
      if (firstOpenDay.closesAt) setBulkStoreClose(firstOpenDay.closesAt);
      if (firstOpenDay.deliveryOpensAt) setBulkDeliveryOpen(firstOpenDay.deliveryOpensAt);
      if (firstOpenDay.deliveryClosesAt) setBulkDeliveryClose(firstOpenDay.deliveryClosesAt);
    }
  }, [storeSettings]);

  async function handleSavePixKey(e: FormEvent) {
    e.preventDefault();
    setPixFeedback(null);
    if (!pixKeyInput.trim()) {
      setPixFeedback({ text: 'Digite a chave Pix que deseja cadastrar.', isError: true });
      return;
    }
    setSavingPix(true);
    const res = await updateStorePix(pixTypeInput, pixKeyInput);
    setSavingPix(false);
    setPixFeedback({ text: res.message, isError: !res.ok });
    if (res.ok) {
      setPixKeyInput('');
      setShowPixKey(false);
    }
  }

  function applyScheduleToAllDays() {
    setForm((prev) => ({
      ...prev,
      businessHours: prev.businessHours.map((h) =>
        h.isClosed
          ? h
          : {
              ...h,
              opensAt: bulkStoreOpen,
              closesAt: bulkStoreClose,
              deliveryOpensAt: bulkDeliveryOpen,
              deliveryClosesAt: bulkDeliveryClose,
            }
      ),
    }));
    showFeedback(
      `Horário aplicado em todos os dias abertos (Loja: ${bulkStoreOpen}–${bulkStoreClose} • Delivery: ${bulkDeliveryOpen}–${bulkDeliveryClose}). Clique em "Salvar Alterações da Loja" para confirmar.`
    );
  }

  const showFeedback = (text: string, isError = false) => {
    setFeedback({ text, isError });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  function handleSave() {
    const trimmedInsta = form.instagramUrl.trim();
    if (trimmedInsta) {
      let validInsta = false;
      try {
        const parsed = new URL(trimmedInsta);
        validInsta = parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        validInsta = false;
      }
      if (!validInsta) {
        showFeedback('Informe uma URL válida iniciando com https:// para o Instagram.', true);
        return;
      }
    }

    const rawDigits = form.whatsappPhone.replace(/\D/g, '');
    const local =
      rawDigits.startsWith('55') && (rawDigits.length === 12 || rawDigits.length === 13)
        ? rawDigits.slice(2)
        : rawDigits;
    const normalizedPhone = local.length === 10 || local.length === 11 ? `55${local}` : form.whatsappPhone;
    const res = updateStoreSettings({
      ...form,
      instagramUrl: trimmedInsta,
      whatsappPhone: normalizedPhone,
      phone: normalizedPhone,
    });
    showFeedback(res.message, !res.ok);
  }

  function addNeighborhood() {
    const val = newNeighborhood.trim();
    if (!val || form.deliveryNeighborhoods.includes(val)) return;
    setForm((prev) => ({
      ...prev,
      deliveryNeighborhoods: [...prev.deliveryNeighborhoods, val],
    }));
    setNewNeighborhood('');
  }

  function addException() {
    if (!newExcDate || !newExcLabel.trim()) return;
    setForm((prev) => ({
      ...prev,
      exceptions: [
        ...prev.exceptions,
        {
          id: `exc-${Date.now()}`,
          date: newExcDate,
          label: newExcLabel.trim(),
          isClosed: true,
          opensAt: null,
          closesAt: null,
        },
      ],
    }));
    setNewExcDate('');
    setNewExcLabel('');
  }

  const canEdit = can('store', 'edit');

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold ${
            feedback.isError
              ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-red-200'
              : 'border-[#16C75B]/40 bg-[#16C75B]/15 text-emerald-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {mode === 'live' && !isLiveAuthenticated && (
        <AdminIntegrationBanner
          isDemo={false}
          title="Entre na sua conta para alterar os dados da loja"
          description="Qualquer ajuste nos horários, taxa de entrega ou abertura da loja atualiza automaticamente o cardápio online e o atendimento no WhatsApp."
          onSwitchDemo={() => setMode('demo')}
        />
      )}

      {/* Card principal Abrir / Fechar Loja */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#262626] bg-[#161616] p-5">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFC800] text-[#080808]">
            <Store className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-extrabold text-white">{form.name}</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  storeSettings.isOpen
                    ? 'bg-[#16C75B] text-[#052911]'
                    : storeSettings.manualIsOpen && !storeSettings.withinBusinessHours
                      ? 'bg-[#FFC800]/20 text-[#FFC800] ring-1 ring-[#FFC800]/40'
                      : 'bg-[#EF4444]/20 text-[#F87171]'
                }`}
              >
                {storeSettings.isOpen
                  ? 'Aberta no Catálogo'
                  : storeSettings.manualIsOpen && !storeSettings.withinBusinessHours
                    ? 'Fora do horário'
                    : 'Fechada'}
              </span>
            </div>
            <p className="text-xs text-[#A5A5A5]">
              Horário de Brasília • Controle manual:{' '}
              <strong className="text-[#FFC800]">
                {storeSettings.manualIsOpen ? 'Aberta para pedidos' : 'Fechada'}
              </strong>
              {storeSettings.isOpen && storeSettings.deliveryOpenNow === false && (
                <span className="ml-1.5 text-amber-300">
                  • Apenas retirada no balcão até o início do delivery
                </span>
              )}
              {storeSettings.manualIsOpen && !storeSettings.withinBusinessHours && (
                <span className="ml-1.5 text-amber-300">
                  • Ajuste os horários abaixo se quiser abrir mais cedo
                </span>
              )}
            </p>
          </div>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold transition ${
              storeSettings.manualIsOpen
                ? 'bg-[#FFC800] text-[#080808] hover:bg-[#F4B900]'
                : 'bg-[#16C75B] text-[#052911] hover:bg-emerald-400'
            }`}
          >
            <Power className="h-4 w-4" />
            {storeSettings.manualIsOpen ? 'Fechar / Pausar Loja' : 'Abrir Loja Agora'}
          </button>
        )}
      </div>

      {/* Abas */}
      <div className="inline-flex flex-wrap rounded-xl border border-[#262626] bg-[#141414] p-1 text-xs font-semibold">
        {(
          [
            ['hours', 'Funcionamento & Horários', Clock],
            ['delivery', 'Entrega & Bairros', MapPin],
            ['payments', 'Pagamentos', CreditCard],
            ['public', 'Informações Públicas', Store],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              if (searchParams.get('aba')) setSearchParams({}, { replace: true });
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${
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

      {/* ABA HORÁRIOS */}
      {tab === 'hours' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-[#262626] bg-[#161616] p-5 lg:col-span-8">
            <div>
              <h3 className="font-display text-sm font-bold text-white">
                Horário da Loja e Horário de Delivery
              </h3>
              <p className="mt-0.5 text-xs text-[#A5A5A5]">
                Você pode abrir o cardápio em qualquer horário para{' '}
                <strong className="text-white">Retirada no balcão</strong> e definir um horário
                separado para o <strong className="text-[#FFC800]">Delivery (Entregas)</strong>.
                Antes do horário do delivery, o checkout trava automaticamente em Retirada no
                balcão; a partir dele, libera as duas opções.
              </p>
            </div>

            {/* Atalho rápido: aplicar em todos os dias */}
            {canEdit && (
              <div className="rounded-xl border border-[#FFC800]/25 bg-[#121212] p-3.5 text-xs">
                <p className="mb-2.5 font-bold text-[#FFC800]">
                  Atalho rápido — aplicar em todos os dias abertos
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#CFCFCF]">
                      <Store className="h-3.5 w-3.5 text-[#16C75B]" />
                      Horário da Loja (Balcão)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="time"
                        value={bulkStoreOpen}
                        onChange={(e) => setBulkStoreOpen(e.target.value)}
                        className="flex-1 rounded-lg border border-[#2C2C2C] bg-[#0B0B0B] px-2.5 py-1.5 text-xs text-white"
                      />
                      <span className="text-[#8E8E8E]">às</span>
                      <input
                        type="time"
                        value={bulkStoreClose}
                        onChange={(e) => setBulkStoreClose(e.target.value)}
                        className="flex-1 rounded-lg border border-[#2C2C2C] bg-[#0B0B0B] px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#CFCFCF]">
                      <Truck className="h-3.5 w-3.5 text-[#FFC800]" />
                      Horário de Delivery (Entregas)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="time"
                        value={bulkDeliveryOpen}
                        onChange={(e) => setBulkDeliveryOpen(e.target.value)}
                        className="flex-1 rounded-lg border border-[#2C2C2C] bg-[#0B0B0B] px-2.5 py-1.5 text-xs text-white"
                      />
                      <span className="text-[#8E8E8E]">às</span>
                      <input
                        type="time"
                        value={bulkDeliveryClose}
                        onChange={(e) => setBulkDeliveryClose(e.target.value)}
                        className="flex-1 rounded-lg border border-[#2C2C2C] bg-[#0B0B0B] px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={applyScheduleToAllDays}
                    className="rounded-lg border border-[#FFC800]/40 bg-[#FFC800]/15 px-3 py-1.5 text-[11px] font-extrabold text-[#FFC800] transition hover:bg-[#FFC800] hover:text-[#080808]"
                  >
                    Aplicar em todos os dias abertos
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              {form.businessHours.map((day) => (
                <div
                  key={day.weekday}
                  className="space-y-2.5 rounded-xl border border-[#242424] bg-[#111111] px-3.5 py-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-white">{day.dayName}</span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#CFCFCF]">
                      <input
                        type="checkbox"
                        checked={!day.isClosed}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            businessHours: prev.businessHours.map((h) =>
                              h.weekday === day.weekday
                                ? { ...h, isClosed: !e.target.checked }
                                : h
                            ),
                          }))
                        }
                        className="h-4 w-4 accent-[#FFC800]"
                      />
                      Aberto neste dia
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex w-20 shrink-0 items-center gap-1 text-[11px] font-semibold text-[#16C75B]">
                        <Store className="h-3 w-3" />
                        Loja:
                      </span>
                      <input
                        type="time"
                        disabled={day.isClosed}
                        value={day.opensAt ?? '18:00'}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            businessHours: prev.businessHours.map((h) =>
                              h.weekday === day.weekday ? { ...h, opensAt: e.target.value } : h
                            ),
                          }))
                        }
                        className="rounded-lg border border-[#2C2C2C] bg-[#0B0B0B] px-2.5 py-1.5 text-xs text-white disabled:opacity-40"
                      />
                      <span className="text-[#8E8E8E]">às</span>
                      <input
                        type="time"
                        disabled={day.isClosed}
                        value={day.closesAt ?? '23:00'}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            businessHours: prev.businessHours.map((h) =>
                              h.weekday === day.weekday ? { ...h, closesAt: e.target.value } : h
                            ),
                          }))
                        }
                        className="rounded-lg border border-[#2C2C2C] bg-[#0B0B0B] px-2.5 py-1.5 text-xs text-white disabled:opacity-40"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex w-20 shrink-0 items-center gap-1 text-[11px] font-semibold text-[#FFC800]">
                        <Truck className="h-3 w-3" />
                        Delivery:
                      </span>
                      <input
                        type="time"
                        disabled={day.isClosed}
                        value={day.deliveryOpensAt ?? day.opensAt ?? '18:00'}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            businessHours: prev.businessHours.map((h) =>
                              h.weekday === day.weekday
                                ? { ...h, deliveryOpensAt: e.target.value }
                                : h
                            ),
                          }))
                        }
                        className="rounded-lg border border-[#2C2C2C] bg-[#0B0B0B] px-2.5 py-1.5 text-xs text-white disabled:opacity-40"
                      />
                      <span className="text-[#8E8E8E]">às</span>
                      <input
                        type="time"
                        disabled={day.isClosed}
                        value={day.deliveryClosesAt ?? day.closesAt ?? '23:00'}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            businessHours: prev.businessHours.map((h) =>
                              h.weekday === day.weekday
                                ? { ...h, deliveryClosesAt: e.target.value }
                                : h
                            ),
                          }))
                        }
                        className="rounded-lg border border-[#2C2C2C] bg-[#0B0B0B] px-2.5 py-1.5 text-xs text-white disabled:opacity-40"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-[#262626] bg-[#161616] p-5 lg:col-span-4">
            <h3 className="font-display text-sm font-bold text-white">Exceções & Feriados</h3>
            <div className="space-y-2">
              {form.exceptions.map((ex) => (
                <div
                  key={ex.id}
                  className="flex items-center justify-between rounded-xl border border-[#262626] bg-[#111111] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-bold text-white">{ex.label}</p>
                    <p className="text-[11px] text-[#8E8E8E]">{ex.date} • Fechado</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        exceptions: prev.exceptions.filter((item) => item.id !== ex.id),
                      }))
                    }
                    className="text-[#8E8E8E] hover:text-[#F87171]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-[#242424] pt-3">
              <input
                type="date"
                value={newExcDate}
                onChange={(e) => setNewExcDate(e.target.value)}
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={newExcLabel}
                onChange={(e) => setNewExcLabel(e.target.value)}
                placeholder="Ex: Feriado Municipal"
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                onClick={addException}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#FFC800]/40 bg-[#FFC800]/10 px-3 py-1.5 text-xs font-bold text-[#FFC800]"
              >
                <Plus className="h-3.5 w-3.5" />
                Adicionar Exceção
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ABA ENTREGA */}
      {tab === 'delivery' && (
        <div className="rounded-2xl border border-[#262626] bg-[#161616] p-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                Taxa de Entrega (R$)
              </label>
              <input
                type="number"
                step="0.5"
                min={0}
                value={form.deliveryFee}
                onChange={(e) => setForm({ ...form, deliveryFee: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                Pedido Mínimo (R$)
              </label>
              <input
                type="number"
                step="1"
                min={0}
                value={form.minimumOrder}
                onChange={(e) => setForm({ ...form, minimumOrder: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                Entrega Estimada (min)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={form.deliveryEtaMin}
                  onChange={(e) => setForm({ ...form, deliveryEtaMin: Number(e.target.value) || 0 })}
                  className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
                />
                <span className="text-xs text-[#8E8E8E]">a</span>
                <input
                  type="number"
                  value={form.deliveryEtaMax}
                  onChange={(e) => setForm({ ...form, deliveryEtaMax: Number(e.target.value) || 0 })}
                  className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                Retirada Estimada (min)
              </label>
              <input
                type="number"
                value={form.pickupEtaMin}
                onChange={(e) => setForm({ ...form, pickupEtaMin: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6 text-xs">
            <label className="inline-flex items-center gap-2 text-white">
              <input
                type="checkbox"
                checked={form.acceptsDelivery}
                onChange={(e) => setForm({ ...form, acceptsDelivery: e.target.checked })}
                className="h-4 w-4 accent-[#FFC800]"
              />
              Aceitar Delivery
            </label>
            <label className="inline-flex items-center gap-2 text-white">
              <input
                type="checkbox"
                checked={form.acceptsPickup}
                onChange={(e) => setForm({ ...form, acceptsPickup: e.target.checked })}
                className="h-4 w-4 accent-[#FFC800]"
              />
              Aceitar Retirada no Balcão (Grátis)
            </label>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#CFCFCF]">
              Bairros Atendidos
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {form.deliveryNeighborhoods.map((nb) => (
                <span
                  key={nb}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#2E2E2E] bg-[#111111] px-3 py-1 text-xs text-white"
                >
                  {nb}
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        deliveryNeighborhoods: prev.deliveryNeighborhoods.filter((x) => x !== nb),
                      }))
                    }
                    className="text-[#8E8E8E] hover:text-[#F87171]"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="flex max-w-sm gap-2">
              <input
                type="text"
                value={newNeighborhood}
                onChange={(e) => setNewNeighborhood(e.target.value)}
                placeholder="Adicionar bairro..."
                className="flex-1 rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                onClick={addNeighborhood}
                className="rounded-xl bg-[#FFC800] px-3.5 py-2 text-xs font-bold text-[#080808]"
              >
                Adicionar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ABA PAGAMENTOS */}
      {tab === 'payments' && (
        <div className="space-y-5">
          {/* Formas de pagamento aceitas */}
          <div className="space-y-4 rounded-2xl border border-[#262626] bg-[#161616] p-5">
            <div>
              <h3 className="font-display text-sm font-bold text-white">
                Formas de Pagamento Aceitas no Catálogo
              </h3>
              <p className="mt-0.5 text-xs text-[#A5A5A5]">
                Ative ou desative as opções exibidas no checkout. Lembre de clicar em{' '}
                <strong className="text-white">Salvar Alterações da Loja</strong> após mudar as
                caixinhas abaixo.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#262626] bg-[#111111] p-4">
                <label className="flex cursor-pointer items-center justify-between text-sm font-bold text-white">
                  Pix (envio automático após confirmação)
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={form.paymentMethods.includes('pix')}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        paymentMethods: e.target.checked
                          ? Array.from(new Set([...prev.paymentMethods, 'pix']))
                          : prev.paymentMethods.filter((m) => m !== 'pix'),
                      }))
                    }
                    className="h-4 w-4 accent-[#FFC800]"
                  />
                </label>
                <p className="mt-2 text-xs text-[#A5A5A5]">
                  {storeSettings.pixKeyConfigured ? (
                    <>
                      Chave cadastrada ({storeSettings.pixKeyType}):{' '}
                      <strong className="text-[#FFC800]">{storeSettings.pixKeyMasked}</strong>
                    </>
                  ) : (
                    <span className="text-amber-300">Nenhuma chave Pix cadastrada ainda.</span>
                  )}
                </p>
              </div>

              <div className="rounded-xl border border-[#262626] bg-[#111111] p-4">
                <label className="flex cursor-pointer items-center justify-between text-sm font-bold text-white">
                  Dinheiro (na entrega ou retirada)
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={form.paymentMethods.includes('cash')}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        paymentMethods: e.target.checked
                          ? Array.from(new Set([...prev.paymentMethods, 'cash']))
                          : prev.paymentMethods.filter((m) => m !== 'cash'),
                      }))
                    }
                    className="h-4 w-4 accent-[#FFC800]"
                  />
                </label>
                <p className="mt-2 text-xs text-[#A5A5A5]">
                  Não envia chave Pix; solicita troco quando informado pelo cliente.
                </p>
              </div>
            </div>
          </div>

          {/* Cadastro / Alteração da Chave Pix */}
          <form
            onSubmit={handleSavePixKey}
            className="space-y-4 rounded-2xl border border-[#FFC800]/30 bg-[#161616] p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFC800] text-[#080808]">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-extrabold text-white">
                    Chave Pix do Estabelecimento
                  </h3>
                  <p className="mt-0.5 text-xs text-[#A5A5A5]">
                    Cadastre ou altere a chave Pix usada para receber os pedidos. Ela fica protegida
                    e é enviada automaticamente no WhatsApp apenas quando o cliente confirma um
                    pedido via Pix.
                  </p>
                </div>
              </div>

              {storeSettings.pixKeyConfigured && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#16C75B]/15 px-3 py-1 text-[11px] font-bold text-[#22E06B] ring-1 ring-[#16C75B]/35">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Ativa ({storeSettings.pixKeyType}): {storeSettings.pixKeyMasked}
                </span>
              )}
            </div>

            {pixFeedback && (
              <div
                role="status"
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                  pixFeedback.isError
                    ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-red-200'
                    : 'border-[#16C75B]/40 bg-[#16C75B]/15 text-emerald-200'
                }`}
              >
                {pixFeedback.text}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <label
                  htmlFor="pix-key-type"
                  className="mb-1.5 block text-xs font-semibold text-[#E5E5E5]"
                >
                  Tipo de chave Pix
                </label>
                <select
                  id="pix-key-type"
                  disabled={!canEdit || savingPix}
                  value={pixTypeInput}
                  onChange={(e) => {
                    setPixTypeInput(e.target.value);
                    setPixKeyInput('');
                    if (pixFeedback) setPixFeedback(null);
                  }}
                  className="w-full rounded-xl border border-[#2C2C2C] bg-[#0D0D0D] px-3 py-2.5 text-sm font-semibold text-white focus:border-[#FFC800] focus:outline-none disabled:opacity-50"
                >
                  <option value="Celular">Celular</option>
                  <option value="CPF">CPF</option>
                  <option value="CNPJ">CNPJ</option>
                  <option value="E-mail">E-mail</option>
                  <option value="Chave aleatória">Chave aleatória</option>
                </select>
              </div>

              <div className="sm:col-span-8">
                <label
                  htmlFor="pix-key-value"
                  className="mb-1.5 block text-xs font-semibold text-[#E5E5E5]"
                >
                  Nova chave Pix ({pixTypeInput})
                </label>
                <div className="relative">
                  <input
                    id="pix-key-value"
                    type={showPixKey ? 'text' : 'password'}
                    autoComplete="off"
                    disabled={!canEdit || savingPix}
                    value={pixKeyInput}
                    onChange={(e) => {
                      const val =
                        pixTypeInput === 'Celular'
                          ? formatPhoneInput(e.target.value)
                          : e.target.value;
                      setPixKeyInput(val);
                      if (pixFeedback) setPixFeedback(null);
                    }}
                    placeholder={
                      pixTypeInput === 'Celular'
                        ? '(34) 99931-4532'
                        : pixTypeInput === 'CPF'
                          ? '000.000.000-00'
                          : pixTypeInput === 'CNPJ'
                            ? '00.000.000/0001-00'
                            : pixTypeInput === 'E-mail'
                              ? 'financeiro@lanchonete.com.br'
                              : 'Cole a chave aleatória do seu banco'
                    }
                    className="w-full rounded-xl border border-[#2C2C2C] bg-[#0D0D0D] py-2.5 pl-3.5 pr-10 text-sm font-semibold text-white placeholder-[#666] focus:border-[#FFC800] focus:outline-none disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPixKey((prev) => !prev)}
                    aria-label={showPixKey ? 'Ocultar chave Pix' : 'Mostrar chave Pix'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8E8E8E] transition hover:text-[#FFC800]"
                  >
                    {showPixKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[#8E8E8E]">
                  <Lock className="h-3 w-3 text-[#FFC800]" />
                  Por segurança, a chave atual fica mascarada. Para alterar, digite a nova chave
                  acima e clique em Salvar Chave Pix.
                </p>
              </div>
            </div>

            {canEdit && (
              <div className="flex justify-end border-t border-[#242424] pt-3">
                <button
                  type="submit"
                  disabled={savingPix || !pixKeyInput.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#FFC800] px-5 py-2.5 text-xs font-extrabold text-[#080808] transition hover:bg-[#F4B900] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {savingPix ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  {savingPix ? 'Salvando chave...' : 'Salvar Chave Pix'}
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* ABA INFORMAÇÕES PÚBLICAS */}
      {tab === 'public' && (
        <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[#262626] bg-[#161616] p-5 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Nome da Loja</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Slogan</label>
            <input
              type="text"
              value={form.slogan}
              onChange={(e) => setForm({ ...form, slogan: e.target.value })}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
              WhatsApp Oficial do Catálogo
            </label>
            <input
              type="tel"
              value={formatPhoneInput(
                (() => {
                  const d = form.whatsappPhone.replace(/\D/g, '');
                  return d.startsWith('55') && d.length >= 12 ? d.slice(2) : d;
                })()
              )}
              onChange={(e) => {
                const formatted = formatPhoneInput(e.target.value);
                setForm({ ...form, whatsappPhone: formatted, phone: formatted });
              }}
              placeholder="(34) 99931-4532"
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs tabular-nums text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Instagram</label>
            <input
              type="text"
              value={form.instagramUrl}
              onChange={(e) => setForm({ ...form, instagramUrl: e.target.value })}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Endereço</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
              Mensagem exibida no catálogo
            </label>
            <input
              type="text"
              value={form.catalogBannerMessage}
              onChange={(e) => setForm({ ...form, catalogBannerMessage: e.target.value })}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white"
            />
          </div>
        </div>
      )}

      {canEdit && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-2 rounded-xl bg-[#FFC800] px-5 py-2.5 text-xs font-extrabold text-[#080808] hover:bg-[#F4B900]"
          >
            <Save className="h-4 w-4" />
            Salvar Alterações da Loja
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          const res = toggleStoreOpen(!storeSettings.manualIsOpen);
          if (!res.ok) showFeedback(res.message, true);
        }}
        title={storeSettings.manualIsOpen ? 'Fechar a lanchonete?' : 'Abrir a lanchonete?'}
        description={
          storeSettings.manualIsOpen
            ? 'Os clientes verão a loja como fechada no cardápio online e no atendimento pelo WhatsApp.'
            : 'O controle manual ficará liberado. A loja aparece aberta no catálogo dentro dos horários configurados.'
        }
        confirmLabel={storeSettings.manualIsOpen ? 'Confirmar Fechamento' : 'Confirmar Abertura'}
        variant={storeSettings.manualIsOpen ? 'danger' : 'primary'}
      />
    </div>
  );
}
