import {
  AlertTriangle,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  MessageCircle,
  PlusCircle,
  PowerOff,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  IS_KITCHEN_GROUP_MODE,
  KITCHEN_DISPATCH_MODE,
} from '../../../config/kitchenDispatchMode';
import { ConfirmDialog } from '../../components/ui/AdminModal';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import { adminBackendClient } from '../../services/adminBackendClient';
import type {
  KitchenDispatchConfig,
  WhatsAppChannelKey,
  WhatsAppGroupItem,
  WhatsAppInstanceStatus,
  WhatsAppQrPayload,
} from '../../types';
import { formatPhoneBR, formatTimeBR } from '../../utils/datetime';

const DEFAULT_KITCHEN_GROUP_NAME = 'Pedidos dos Clientes';

function sanitizeOwnerWhatsAppError(raw: string | null): string | null {
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (
    lower.includes('token') ||
    lower.includes('secret') ||
    lower.includes('evolution') ||
    lower.includes('apikey')
  ) {
    return 'A conexão deste celular ainda precisa ser finalizada na configuração da lanchonete.';
  }
  if (lower.includes('supabase') || lower.includes('jwt') || lower.includes('autentica')) {
    return 'Entre com sua conta da lanchonete para conectar e verificar este WhatsApp.';
  }
  if (
    lower.includes('fetch') ||
    lower.includes('abort') ||
    lower.includes('timeout') ||
    lower.includes('530') ||
    lower.includes('502') ||
    lower.includes('enotfound')
  ) {
    return 'Não foi possível comunicar com o serviço de WhatsApp agora. Tente atualizar em instantes.';
  }
  return raw;
}

function formatBrPhoneInput(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('55') && digits.length >= 12) {
    digits = digits.slice(2);
  }
  digits = digits.slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

function phonesMatchLoose(a: string | null | undefined, b: string | null | undefined): boolean {
  let da = String(a ?? '').replace(/\D/g, '');
  let db = String(b ?? '').replace(/\D/g, '');
  if (!da || !db) return false;
  if (da.length >= 12 && da.startsWith('55')) da = da.slice(2);
  if (db.length >= 12 && db.startsWith('55')) db = db.slice(2);
  if (da === db) return true;
  if ((da.length === 10 || da.length === 11) && (db.length === 10 || db.length === 11)) {
    return da.slice(0, 2) === db.slice(0, 2) && da.slice(-8) === db.slice(-8);
  }
  return false;
}

interface ChannelCardMeta {
  key: WhatsAppChannelKey;
  title: string;
  subtitle: string;
  accentBorder: string;
  iconBg: string;
  buttonBg: string;
  icon: typeof MessageCircle;
}

const CHANNEL_CARDS: ChannelCardMeta[] = [
  {
    key: 'attendance',
    title: 'WhatsApp de Atendimento',
    subtitle: IS_KITCHEN_GROUP_MODE
      ? 'Responsável pelo atendimento aos clientes e envio dos pedidos ao grupo da cozinha.'
      : 'Responsável pelas conversas e atendimento aos seus clientes.',
    accentBorder: 'border-[#FFC800]/30',
    iconBg: 'bg-[#FFC800] text-[#080808]',
    buttonBg: 'bg-[#FFC800] text-[#080808] hover:bg-[#F4B900]',
    icon: MessageCircle,
  },
  {
    key: 'kitchen',
    title: 'WhatsApp da Cozinha',
    subtitle: 'Responsável por receber os pedidos confirmados na cozinha.',
    accentBorder: 'border-[#16C75B]/30',
    iconBg: 'bg-[#16C75B] text-[#052911]',
    buttonBg: 'bg-[#16C75B] text-[#052911] hover:bg-emerald-400',
    icon: ChefHat,
  },
];

const VISIBLE_CHANNEL_CARDS = IS_KITCHEN_GROUP_MODE ? [CHANNEL_CARDS[0]] : CHANNEL_CARDS;

export function WhatsAppConnectionsPanel() {
  const { isLiveAuthenticated, showFloatingToast } = useAdminStore();
  const { user, can } = useAdminAuth();

  const canManage = can('store', 'edit') || can('assistant', 'edit');

  const [liveConnections, setLiveConnections] = useState<
    Record<WhatsAppChannelKey, WhatsAppInstanceStatus> | null
  >(null);
  const [kitchenConfig, setKitchenConfig] = useState<KitchenDispatchConfig | null>(null);

  const [loadingStatus, setLoadingStatus] = useState(false);
  const [busyChannel, setBusyChannel] = useState<WhatsAppChannelKey | null>(null);
  const [qrByChannel, setQrByChannel] = useState<
    Partial<Record<WhatsAppChannelKey, WhatsAppQrPayload>>
  >({});
  const [confirmDisconnect, setConfirmDisconnect] = useState<WhatsAppChannelKey | null>(null);

  // Estado de criação / vínculo do Grupo da Cozinha (modo 'group')
  const [groupNameInput, setGroupNameInput] = useState(DEFAULT_KITCHEN_GROUP_NAME);
  const [participantPhoneInput, setParticipantPhoneInput] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [loadingInviteLink, setLoadingInviteLink] = useState(false);
  const [testingGroup, setTestingGroup] = useState(false);
  const [savingGroup, setSavingGroup] = useState(false);
  const [confirmUnlinkGroup, setConfirmUnlinkGroup] = useState(false);

  // Seletor opcional recolhível ("Já tenho um grupo criado")
  const [showExistingPicker, setShowExistingPicker] = useState(false);
  const [groups, setGroups] = useState<WhatsAppGroupItem[]>([]);
  const [groupsLoaded, setGroupsLoaded] = useState(false);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [groupSearch, setGroupSearch] = useState('');
  const [selectedExistingJid, setSelectedExistingJid] = useState('');
  const [selectedExistingName, setSelectedExistingName] = useState('');

  const hasSyncedModeRef = useRef(false);
  const hasPrefilledPhoneRef = useRef(false);

  const showFeedback = useCallback(
    (text: string, isError = false) => {
      showFloatingToast(text, isError, { durationMs: 5000 });
    },
    [showFloatingToast]
  );

  // Preenche sugestão de 1º participante com o telefone da proprietária (se diferente do WhatsApp de Atendimento)
  useEffect(() => {
    if (!IS_KITCHEN_GROUP_MODE || hasPrefilledPhoneRef.current) return;
    if (!user?.phone) return;
    const attendancePhone = liveConnections?.attendance?.connectedPhone;
    if (attendancePhone && phonesMatchLoose(user.phone, attendancePhone)) return;
    hasPrefilledPhoneRef.current = true;
    setParticipantPhoneInput(formatBrPhoneInput(user.phone));
  }, [user?.phone, liveConnections?.attendance?.connectedPhone]);

  // Se o WhatsApp de Atendimento conectar com o mesmo número pré-preenchido, limpa para evitar erro de auto-adição
  useEffect(() => {
    const attendancePhone = liveConnections?.attendance?.connectedPhone;
    if (attendancePhone && participantPhoneInput && phonesMatchLoose(participantPhoneInput, attendancePhone)) {
      setParticipantPhoneInput('');
    }
  }, [liveConnections?.attendance?.connectedPhone, participantPhoneInput]);

  const refreshConnections = useCallback(
    async (silent = false) => {
      if (!isLiveAuthenticated) return;
      if (!silent) setLoadingStatus(true);
      try {
        const res = await adminBackendClient.getWhatsAppInstances(KITCHEN_DISPATCH_MODE);
        if (res.ok && res.instances) {
          setLiveConnections(res.instances);
          if (res.kitchen_config) {
            setKitchenConfig(res.kitchen_config);
            if (
              canManage &&
              res.kitchen_config.mode !== KITCHEN_DISPATCH_MODE &&
              !hasSyncedModeRef.current
            ) {
              hasSyncedModeRef.current = true;
              void adminBackendClient
                .saveKitchenGroup({ mode: KITCHEN_DISPATCH_MODE })
                .then((saved) => {
                  if (saved.ok && saved.kitchen_config) {
                    setKitchenConfig(saved.kitchen_config);
                  }
                })
                .catch(() => {
                  // Mantém execução silenciosa caso o modo esteja fixado no backend
                });
            }
          }

          // Se algum canal acabou de conectar, limpa eventual QR aberto
          setQrByChannel((prev) => {
            let changed = false;
            const next = { ...prev };
            for (const ch of ['attendance', 'kitchen'] as WhatsAppChannelKey[]) {
              const st = res.instances[ch];
              if (st?.connected && st?.loggedIn && next[ch]) {
                delete next[ch];
                changed = true;
              }
            }
            return changed ? next : prev;
          });
        }
      } catch (err) {
        if (!silent) {
          showFeedback(
            sanitizeOwnerWhatsAppError(err instanceof Error ? err.message : null) ||
              'Não foi possível verificar a conexão do WhatsApp agora. Tente novamente.',
            true
          );
        }
      } finally {
        if (!silent) setLoadingStatus(false);
      }
    },
    [isLiveAuthenticated, canManage, showFeedback]
  );

  const loadExistingGroups = useCallback(
    async (silent = false) => {
      if (!isLiveAuthenticated || !IS_KITCHEN_GROUP_MODE) return;
      setLoadingGroups(true);
      try {
        const res = await adminBackendClient.getWhatsAppGroups();
        if (res.ok) {
          setGroups(Array.isArray(res.groups) ? res.groups : []);
          setGroupsLoaded(true);
          if (!silent && !res.connected) {
            showFeedback(
              res.message ||
                'Conecte o WhatsApp de Atendimento ao lado primeiro para listar seus grupos.',
              true
            );
          }
        }
      } catch (err) {
        if (!silent) {
          showFeedback(
            sanitizeOwnerWhatsAppError(err instanceof Error ? err.message : null) ||
              'Não foi possível carregar os grupos agora. Tente novamente em instantes.',
            true
          );
        }
      } finally {
        setLoadingGroups(false);
      }
    },
    [isLiveAuthenticated, showFeedback]
  );

  // Carrega status inicial e mantém sincronizado a cada 15s (detecta desconexões pelo celular)
  useEffect(() => {
    if (!isLiveAuthenticated) return;
    void refreshConnections(false);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshConnections(true);
      }
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [isLiveAuthenticated, refreshConnections]);

  const isAttendanceConnected = Boolean(
    liveConnections?.attendance?.connected && liveConnections?.attendance?.loggedIn
  );

  // Verifica automaticamente a cada 4 segundos enquanto houver QR Code aberto
  const hasPendingAttendanceQr = Boolean(
    qrByChannel.attendance && !(qrByChannel.attendance.connected && qrByChannel.attendance.loggedIn)
  );
  const hasPendingKitchenQr = Boolean(
    !IS_KITCHEN_GROUP_MODE &&
      qrByChannel.kitchen &&
      !(qrByChannel.kitchen.connected && qrByChannel.kitchen.loggedIn)
  );

  useEffect(() => {
    if (!isLiveAuthenticated) return;
    const activeChannels: WhatsAppChannelKey[] = [];
    if (hasPendingAttendanceQr) activeChannels.push('attendance');
    if (hasPendingKitchenQr) activeChannels.push('kitchen');
    if (activeChannels.length === 0) return;

    const timer = window.setInterval(() => {
      for (const ch of activeChannels) {
        void adminBackendClient
          .pollWhatsAppQr(ch)
          .then((res) => {
            if (res.connected && res.loggedIn) {
              setQrByChannel((prev) => {
                const next = { ...prev };
                delete next[ch];
                return next;
              });
              showFeedback(
                `WhatsApp de ${ch === 'attendance' ? 'Atendimento' : 'Cozinha'} conectado com sucesso!`
              );
              void refreshConnections(true);
            } else if (res.qrBase64 || res.qrCode) {
              setQrByChannel((prev) => ({ ...prev, [ch]: res }));
            }
          })
          .catch(() => {
            // Mantém verificação silenciosa até conectar
          });
      }
    }, 4000);

    return () => window.clearInterval(timer);
  }, [
    isLiveAuthenticated,
    hasPendingAttendanceQr,
    hasPendingKitchenQr,
    refreshConnections,
    showFeedback,
  ]);

  async function handleConnectQr(channel: WhatsAppChannelKey) {
    const channelLabel = channel === 'attendance' ? 'Atendimento' : 'Cozinha';

    if (!isLiveAuthenticated) {
      showFeedback('Entre com sua conta da lanchonete para conectar o WhatsApp via QR Code.', true);
      return;
    }

    setBusyChannel(channel);
    try {
      const res = await adminBackendClient.connectWhatsAppInstance(channel);
      if (res.connected && res.loggedIn) {
        setQrByChannel((prev) => {
          const next = { ...prev };
          delete next[channel];
          return next;
        });
        showFeedback(`O WhatsApp de ${channelLabel} já está conectado.`);
        await refreshConnections(true);
      } else if (res.qrBase64 || res.qrCode) {
        setQrByChannel((prev) => ({ ...prev, [channel]: res }));
        showFeedback('QR Code pronto! Aponte a câmera do celular para conectar.');
      } else {
        showFeedback(
          'Não foi possível exibir o QR Code agora. Clique em "Conectar via QR Code" novamente.',
          true
        );
      }
    } catch (err) {
      showFeedback(
        sanitizeOwnerWhatsAppError(err instanceof Error ? err.message : null) ||
          'Não foi possível gerar o QR Code agora. Tente novamente em instantes.',
        true
      );
    } finally {
      setBusyChannel(null);
    }
  }

  async function handleDisconnect(channel: WhatsAppChannelKey) {
    const channelLabel = channel === 'attendance' ? 'Atendimento' : 'Cozinha';

    if (!isLiveAuthenticated) {
      showFeedback('Entre com sua conta da lanchonete para desconectar este aparelho.', true);
      return;
    }

    setBusyChannel(channel);
    try {
      await adminBackendClient.disconnectWhatsAppInstance(channel);
      setQrByChannel((prev) => {
        const next = { ...prev };
        delete next[channel];
        return next;
      });
      if (channel === 'attendance' && IS_KITCHEN_GROUP_MODE) {
        setGroups([]);
        setGroupsLoaded(false);
        setShowExistingPicker(false);
      }
      showFeedback(
        `WhatsApp de ${channelLabel} desconectado. Clique em "Conectar via QR Code" para vincular um novo celular.`
      );
      await refreshConnections(true);
    } catch (err) {
      showFeedback(
        sanitizeOwnerWhatsAppError(err instanceof Error ? err.message : null) ||
          'Não foi possível desconectar agora. Tente novamente.',
        true
      );
    } finally {
      setBusyChannel(null);
    }
  }

  async function handleCreateKitchenGroup() {
    if (!isLiveAuthenticated) {
      showFeedback('Entre com sua conta da lanchonete para criar o grupo da cozinha.', true);
      return;
    }
    if (!isAttendanceConnected) {
      showFeedback('Conecte o WhatsApp de Atendimento ao lado primeiro para criar o grupo.', true);
      return;
    }
    const cleanName = groupNameInput.trim() || DEFAULT_KITCHEN_GROUP_NAME;
    const digits = participantPhoneInput.replace(/\D/g, '');
    if (digits.length < 10) {
      showFeedback(
        'Informe um WhatsApp com DDD (ex.: seu celular ou de alguém da cozinha) para iniciar o grupo.',
        true
      );
      return;
    }

    setCreatingGroup(true);
    try {
      const res = await adminBackendClient.createKitchenGroup({
        groupName: cleanName,
        participantPhone: participantPhoneInput,
      });
      if (res.ok && res.kitchen_config) {
        setKitchenConfig(res.kitchen_config);
        setShowExistingPicker(false);
        setSelectedExistingJid('');
        setSelectedExistingName('');
        showFeedback(
          `Grupo "${res.kitchen_config.groupName || cleanName}" criado e vinculado com sucesso!`
        );
      }
    } catch (err) {
      showFeedback(
        sanitizeOwnerWhatsAppError(err instanceof Error ? err.message : null) ||
          'Não foi possível criar o grupo da cozinha agora. Tente novamente.',
        true
      );
    } finally {
      setCreatingGroup(false);
    }
  }

  async function handleLinkExistingGroup() {
    if (!isLiveAuthenticated || !selectedExistingJid) return;
    setSavingGroup(true);
    try {
      const res = await adminBackendClient.saveKitchenGroup({
        mode: 'group',
        groupJid: selectedExistingJid,
        groupName: selectedExistingName || DEFAULT_KITCHEN_GROUP_NAME,
      });
      if (res.ok && res.kitchen_config) {
        setKitchenConfig(res.kitchen_config);
        setShowExistingPicker(false);
        setSelectedExistingJid('');
        setSelectedExistingName('');
        showFeedback(
          `Grupo "${res.kitchen_config.groupName || DEFAULT_KITCHEN_GROUP_NAME}" vinculado com sucesso!`
        );
      }
    } catch (err) {
      showFeedback(
        sanitizeOwnerWhatsAppError(err instanceof Error ? err.message : null) ||
          'Não foi possível vincular o grupo agora. Tente novamente.',
        true
      );
    } finally {
      setSavingGroup(false);
    }
  }

  async function handleFetchInviteLink() {
    if (!isLiveAuthenticated) return;
    if (!isAttendanceConnected) {
      showFeedback('Conecte o WhatsApp de Atendimento para gerar o link de convite.', true);
      return;
    }
    setLoadingInviteLink(true);
    try {
      const res = await adminBackendClient.getKitchenGroupInviteLink();
      if (res.ok && res.kitchen_config) {
        setKitchenConfig(res.kitchen_config);
        if (res.inviteUrl) {
          void navigator.clipboard?.writeText(res.inviteUrl);
          showFeedback('Link de convite gerado e copiado!');
        }
      }
    } catch (err) {
      showFeedback(
        sanitizeOwnerWhatsAppError(err instanceof Error ? err.message : null) ||
          'Não foi possível gerar o link de convite agora.',
        true
      );
    } finally {
      setLoadingInviteLink(false);
    }
  }

  async function handleTestKitchenGroup() {
    if (!isLiveAuthenticated) {
      showFeedback('Entre com sua conta da lanchonete para enviar uma mensagem de teste.', true);
      return;
    }
    if (!kitchenConfig?.groupJid) {
      showFeedback('Crie ou vincule o grupo da cozinha antes de testar o envio.', true);
      return;
    }
    if (!isAttendanceConnected) {
      showFeedback('Conecte o WhatsApp de Atendimento antes de testar o envio no grupo.', true);
      return;
    }

    setTestingGroup(true);
    try {
      const res = await adminBackendClient.testKitchenGroup(kitchenConfig.groupJid);
      if (res.ok) {
        showFeedback(
          `Mensagem de teste enviada para "${kitchenConfig.groupName || DEFAULT_KITCHEN_GROUP_NAME}"!`
        );
      } else {
        showFeedback(
          sanitizeOwnerWhatsAppError(res.error ?? null) ||
            'Não foi possível enviar a mensagem de teste para o grupo.',
          true
        );
      }
    } catch (err) {
      showFeedback(
        sanitizeOwnerWhatsAppError(err instanceof Error ? err.message : null) ||
          'Não foi possível enviar a mensagem de teste agora. Tente novamente.',
        true
      );
    } finally {
      setTestingGroup(false);
    }
  }

  async function handleUnlinkKitchenGroup() {
    if (!isLiveAuthenticated) return;
    setSavingGroup(true);
    try {
      const res = await adminBackendClient.saveKitchenGroup({
        mode: 'group',
        groupJid: null,
        groupName: null,
      });
      if (res.ok && res.kitchen_config) {
        setKitchenConfig(res.kitchen_config);
        setSelectedExistingJid('');
        setSelectedExistingName('');
        showFeedback('Vínculo com o grupo da cozinha removido.');
      }
    } catch (err) {
      showFeedback(
        sanitizeOwnerWhatsAppError(err instanceof Error ? err.message : null) ||
          'Não foi possível remover o grupo agora. Tente novamente.',
        true
      );
    } finally {
      setSavingGroup(false);
    }
  }

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) => g.name.toLowerCase().includes(q) || g.jid.toLowerCase().includes(q)
    );
  }, [groups, groupSearch]);

  const isInitialLoading = isLiveAuthenticated && liveConnections === null;
  const hasSavedGroup = Boolean(kitchenConfig?.groupJid);

  return (
    <div className="space-y-5">
      {!isLiveAuthenticated && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FFC800]/30 bg-[#FFC800]/10 px-4 py-3.5 text-xs">
          <div className="space-y-0.5">
            <p className="font-bold text-white">Entre com sua conta para conectar o WhatsApp</p>
            <p className="text-[#CFCFCF]">
              Faça login com seu e-mail e senha da lanchonete para ler o QR Code dos aparelhos.
            </p>
          </div>
          <Link
            to="/admin/login"
            className="rounded-xl bg-[#FFC800] px-3.5 py-2 font-extrabold text-[#080808] hover:bg-[#F4B900]"
          >
            Fazer login
          </Link>
        </div>
      )}

      {/* Cabeçalho simples */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-white">Conexões do WhatsApp</h2>
          <p className="text-xs text-[#9C9C9C]">
            {IS_KITCHEN_GROUP_MODE
              ? 'Conecte o WhatsApp de Atendimento e crie o grupo da cozinha para receber os pedidos confirmados.'
              : 'Conecte cada celular usando o QR Code abaixo. Cada aparelho funciona de forma independente.'}
          </p>
        </div>

        <button
          type="button"
          disabled={loadingStatus}
          onClick={() => void refreshConnections(false)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#2A2A2A] bg-[#161616] px-3.5 py-2 text-xs font-semibold text-white transition hover:border-[#FFC800] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
          Atualizar status
        </button>
      </div>

      {/* Dois cartões principais: Atendimento + (Grupo da Cozinha OU WhatsApp da Cozinha) */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        {VISIBLE_CHANNEL_CARDS.map((card) => {
          const Icon = card.icon;
          const status = liveConnections?.[card.key] ?? null;
          const isConnected = Boolean(status?.connected && status?.loggedIn);
          const activeQr = qrByChannel[card.key];
          const isBusy = busyChannel === card.key;
          const friendlyError = sanitizeOwnerWhatsAppError(status?.error ?? null);

          return (
            <section
              key={card.key}
              className={`flex flex-col justify-between rounded-3xl border bg-[#161616] p-6 shadow-lg shadow-black/25 ${card.accentBorder}`}
            >
              <div className="space-y-5">
                {/* Topo do balão */}
                <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl shadow-md ${card.iconBg}`}
                    >
                      <Icon className="h-6 w-6" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-lg font-extrabold text-white">
                        {card.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#A5A5A5]">{card.subtitle}</p>
                    </div>
                  </div>

                  {/* Status real */}
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${
                      isInitialLoading
                        ? 'bg-[#262626] text-[#CFCFCF] ring-1 ring-[#3A3A3A]'
                        : isConnected
                          ? 'bg-[#16C75B]/20 text-[#22E06B] ring-1 ring-[#16C75B]/40'
                          : activeQr
                            ? 'bg-[#FFC800]/20 text-[#FFC800] ring-1 ring-[#FFC800]/40'
                            : 'bg-[#EF4444]/15 text-[#F87171] ring-1 ring-[#EF4444]/35'
                    }`}
                  >
                    {isInitialLoading ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Verificando...
                      </>
                    ) : isConnected ? (
                      <>
                        <Wifi className="h-3.5 w-3.5" />
                        Conectado
                      </>
                    ) : activeQr ? (
                      <>
                        <QrCode className="h-3.5 w-3.5" />
                        Aguardando leitura
                      </>
                    ) : (
                      <>
                        <WifiOff className="h-3.5 w-3.5" />
                        Desconectado
                      </>
                    )}
                  </span>
                </div>

                {/* Informações essenciais para o proprietário */}
                <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#242424] bg-[#111111] p-4 sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] font-medium text-[#8E8E8E]">Número conectado</p>
                    <p className="mt-1 text-sm font-bold tabular-nums text-white">
                      {isInitialLoading
                        ? 'Verificando...'
                        : isConnected && status?.connectedPhone
                          ? formatPhoneBR(status.connectedPhone)
                          : 'Nenhum número conectado'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-[#8E8E8E]">Última verificação</p>
                    <p className="mt-1 text-sm font-semibold tabular-nums text-[#CFCFCF]">
                      {status?.checkedAt ? formatTimeBR(status.checkedAt) : '--:--'}
                    </p>
                  </div>
                </div>

                {/* Aviso amigável caso haja pendência */}
                {friendlyError && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                    <span>{friendlyError}</span>
                  </div>
                )}

                {/* Área do QR Code */}
                {activeQr && !isConnected && (
                  <div className="rounded-2xl border border-[#FFC800]/35 bg-[#0D0D0D] p-4">
                    <div className="flex flex-col items-center gap-4 sm:flex-row">
                      <div className="flex shrink-0 flex-col items-center rounded-2xl bg-white p-3 shadow-lg">
                        {activeQr.qrBase64 ? (
                          <img
                            src={activeQr.qrBase64}
                            alt={`QR Code ${card.title}`}
                            className="h-44 w-44 object-contain"
                          />
                        ) : (
                          <div className="flex h-44 w-44 flex-col items-center justify-center gap-2 text-center text-[#111]">
                            <Loader2 className="h-7 w-7 animate-spin text-[#B88900]" />
                            <span className="text-[11px] font-bold">Preparando QR Code...</span>
                          </div>
                        )}
                      </div>

                      <div className="flex-1 space-y-2.5 text-xs">
                        <div className="flex items-center gap-1.5 font-bold text-[#FFC800]">
                          <Smartphone className="h-4 w-4" />
                          <span>Escaneie com o celular agora</span>
                        </div>

                        <ol className="space-y-1.5 text-[12px] leading-relaxed text-[#CFCFCF]">
                          <li>
                            1. Abra o WhatsApp no celular{' '}
                            <strong className="text-white">
                              {card.key === 'attendance' ? 'do Atendimento' : 'da Cozinha'}
                            </strong>
                            .
                          </li>
                          <li>
                            2. Toque em <strong className="text-white">Menu (⋮)</strong> ou{' '}
                            <strong className="text-white">Configurações</strong> →{' '}
                            <strong className="text-white">Aparelhos conectados</strong>.
                          </li>
                          <li>
                            3. Toque em <strong className="text-white">Conectar aparelho</strong> e
                            aponte a câmera para o código.
                          </li>
                        </ol>

                        {activeQr.pairingCode && (
                          <div className="flex items-center justify-between rounded-xl border border-[#2A2A2A] bg-[#161616] px-3 py-2">
                            <span className="text-[11px] text-[#A5A5A5]">
                              Código alternativo:{' '}
                              <strong className="font-mono text-white">
                                {activeQr.pairingCode}
                              </strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(activeQr.pairingCode ?? '');
                                showFeedback('Código copiado!');
                              }}
                              className="text-[#FFC800] hover:underline"
                              aria-label="Copiar código"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}

                        <p className="inline-flex items-center gap-1.5 text-[11px] text-[#8E8E8E]">
                          <Loader2 className="h-3 w-3 animate-spin text-[#FFC800]" />
                          Aguardando leitura — atualiza automaticamente ao conectar.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Ações do balão */}
              {canManage && (
                <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-[#242424] pt-4">
                  <button
                    type="button"
                    disabled={isBusy || isInitialLoading}
                    onClick={() => void handleConnectQr(card.key)}
                    className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition disabled:opacity-50 ${card.buttonBg}`}
                  >
                    {isBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <QrCode className="h-4 w-4" />
                    )}
                    {isConnected
                      ? 'Reconectar'
                      : activeQr
                        ? 'Atualizar QR Code'
                        : 'Conectar via QR Code'}
                  </button>

                  {isConnected && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDisconnect(card.key)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-2.5 text-xs font-bold text-[#F87171] transition hover:bg-[#EF4444] hover:text-white disabled:opacity-50"
                    >
                      <PowerOff className="h-4 w-4" />
                      Desconectar
                    </button>
                  )}
                </div>
              )}
            </section>
          );
        })}

        {/* Cartão 2 no modo Grupo da Cozinha (1 instância — Criar Grupo da Cozinha) */}
        {IS_KITCHEN_GROUP_MODE && (
          <section className="flex flex-col justify-between rounded-3xl border border-[#16C75B]/30 bg-[#161616] p-6 shadow-lg shadow-black/25">
            <div className="space-y-5">
              {/* Topo do balão */}
              <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#16C75B] text-[#052911] shadow-md">
                    <Users className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-extrabold text-white">
                      Grupo da Cozinha
                    </h3>
                    <p className="mt-0.5 text-xs text-[#A5A5A5]">
                      Os pedidos confirmados são enviados para este grupo usando o WhatsApp de
                      Atendimento.
                    </p>
                  </div>
                </div>

                {/* Status real */}
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${
                    isInitialLoading
                      ? 'bg-[#262626] text-[#CFCFCF] ring-1 ring-[#3A3A3A]'
                      : hasSavedGroup
                        ? 'bg-[#16C75B]/20 text-[#22E06B] ring-1 ring-[#16C75B]/40'
                        : 'bg-[#FFC800]/20 text-[#FFC800] ring-1 ring-[#FFC800]/40'
                  }`}
                >
                  {isInitialLoading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Verificando...
                    </>
                  ) : hasSavedGroup ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Vinculado
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Pendente
                    </>
                  )}
                </span>
              </div>

              {/* Resumo do grupo */}
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#242424] bg-[#111111] p-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#8E8E8E]">
                    {hasSavedGroup ? 'Grupo ativo' : 'Grupo da cozinha'}
                  </p>
                  <p className="mt-1 truncate text-sm font-bold text-white">
                    {isInitialLoading
                      ? 'Verificando...'
                      : kitchenConfig?.groupName ||
                        (kitchenConfig?.groupJid ? DEFAULT_KITCHEN_GROUP_NAME : 'Nenhum grupo criado')}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-[#8E8E8E]">Canal de envio</p>
                  <p className="mt-1 text-sm font-semibold text-[#CFCFCF]">
                    WhatsApp de Atendimento
                  </p>
                </div>
              </div>

              {/* Estado 1: Nenhum grupo vinculado -> Formulário direto para criar grupo */}
              {!hasSavedGroup && !isInitialLoading && canManage && (
                <div className="space-y-3">
                  <div className="space-y-3 rounded-2xl border border-[#242424] bg-[#111111] p-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="kitchen-group-name"
                          className="mb-1.5 block text-[11px] font-semibold text-[#CFCFCF]"
                        >
                          Nome do grupo
                        </label>
                        <input
                          id="kitchen-group-name"
                          type="text"
                          maxLength={80}
                          value={groupNameInput}
                          onChange={(e) => setGroupNameInput(e.target.value)}
                          placeholder={DEFAULT_KITCHEN_GROUP_NAME}
                          className="w-full rounded-xl border border-[#2A2A2A] bg-[#0B0B0B] px-3 py-2.5 text-xs text-white placeholder-[#555] focus:border-[#16C75B] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="kitchen-group-participant"
                          className="mb-1.5 block text-[11px] font-semibold text-[#CFCFCF]"
                        >
                          1º participante (WhatsApp com DDD)
                        </label>
                        <input
                          id="kitchen-group-participant"
                          type="tel"
                          value={participantPhoneInput}
                          onChange={(e) =>
                            setParticipantPhoneInput(formatBrPhoneInput(e.target.value))
                          }
                          placeholder="(34) 99999-9999"
                          className="w-full rounded-xl border border-[#2A2A2A] bg-[#0B0B0B] px-3 py-2.5 text-xs tabular-nums text-white placeholder-[#555] focus:border-[#16C75B] focus:outline-none"
                        />
                      </div>
                    </div>

                    <p className="text-[11px] leading-relaxed text-[#9C9C9C]">
                      {isAttendanceConnected
                        ? 'O WhatsApp exige 1 participante inicial (seu celular pessoal ou alguém da cozinha). Depois de criar, você recebe o link para convidar o restante da equipe.'
                        : 'Conecte o WhatsApp de Atendimento ao lado primeiro e clique em "Criar Grupo da Cozinha". Depois de criar, você recebe o link para convidar a equipe.'}
                    </p>

                    <p className="inline-flex items-center gap-1.5 text-[11px] text-[#22E06B]">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />A IA nunca responde mensagens
                      dentro de grupos — apenas envia os pedidos confirmados.
                    </p>
                  </div>

                  {/* Opção secundária discreta caso já exista um grupo criado no celular */}
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !showExistingPicker;
                        setShowExistingPicker(next);
                        if (next && isAttendanceConnected && !groupsLoaded) {
                          void loadExistingGroups(true);
                        }
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8E8E8E] transition hover:text-white"
                    >
                      {showExistingPicker ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                      Já tenho um grupo criado — escolher da lista
                    </button>

                    {showExistingPicker && (
                      <div className="mt-2.5 space-y-2.5 rounded-2xl border border-[#242424] bg-[#111111] p-3.5">
                        {!isAttendanceConnected ? (
                          <p className="text-xs text-[#A5A5A5]">
                            Conecte o WhatsApp de Atendimento ao lado para carregar os grupos do
                            aparelho.
                          </p>
                        ) : (
                          <>
                            <div className="flex items-center gap-2">
                              <div className="relative flex-1">
                                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7A7A7A]" />
                                <input
                                  type="text"
                                  value={groupSearch}
                                  onChange={(e) => setGroupSearch(e.target.value)}
                                  placeholder="Buscar grupo existente..."
                                  className="w-full rounded-xl border border-[#2A2A2A] bg-[#0B0B0B] py-2 pl-9 pr-3 text-xs text-white placeholder-[#555] focus:border-[#16C75B] focus:outline-none"
                                />
                              </div>
                              <button
                                type="button"
                                disabled={loadingGroups}
                                onClick={() => void loadExistingGroups(false)}
                                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#2A2A2A] bg-[#161616] px-3 py-2 text-xs font-semibold text-white transition hover:border-[#16C75B] disabled:opacity-50"
                              >
                                <RefreshCw
                                  className={`h-3.5 w-3.5 ${loadingGroups ? 'animate-spin' : ''}`}
                                />
                                Atualizar
                              </button>
                            </div>

                            {loadingGroups ? (
                              <div className="flex items-center justify-center gap-2 py-5 text-xs text-[#A5A5A5]">
                                <Loader2 className="h-4 w-4 animate-spin text-[#16C75B]" />
                                Carregando grupos...
                              </div>
                            ) : filteredGroups.length > 0 ? (
                              <div className="max-h-44 space-y-1.5 overflow-y-auto overscroll-contain pr-1">
                                {filteredGroups.map((g) => {
                                  const isSelected = selectedExistingJid === g.jid;
                                  return (
                                    <button
                                      key={g.jid}
                                      type="button"
                                      onClick={() => {
                                        setSelectedExistingJid(g.jid);
                                        setSelectedExistingName(g.name);
                                      }}
                                      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                                        isSelected
                                          ? 'border-[#16C75B] bg-[#16C75B]/15 text-white'
                                          : 'border-[#242424] bg-[#0D0D0D] text-[#D4D4D4] hover:border-[#3A3A3A]'
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <p className="truncate text-xs font-bold text-white">
                                          {g.name}
                                        </p>
                                        <p className="text-[10px] text-[#8E8E8E]">
                                          {g.participantsCount > 0
                                            ? `${g.participantsCount} participante${g.participantsCount === 1 ? '' : 's'}`
                                            : 'Grupo WhatsApp'}
                                        </p>
                                      </div>
                                      {isSelected && (
                                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22E06B]" />
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            ) : (
                              <p className="py-2 text-xs text-[#8E8E8E]">
                                {groupsLoaded
                                  ? 'Nenhum grupo encontrado neste WhatsApp.'
                                  : 'Clique em Atualizar para listar os grupos do WhatsApp.'}
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Estado 2: Grupo já criado/vinculado -> Link de convite + resumo */}
              {hasSavedGroup && !isInitialLoading && (
                <div className="space-y-3 rounded-2xl border border-[#16C75B]/25 bg-[#111111] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-white">Link de convite da equipe</p>
                      <p className="mt-0.5 text-[11px] text-[#9C9C9C]">
                        Envie este link para os funcionários da cozinha entrarem no grupo.
                      </p>
                    </div>
                  </div>

                  {kitchenConfig?.inviteUrl ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#242424] bg-[#0B0B0B] px-3 py-2">
                      <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[#CFCFCF]">
                        {kitchenConfig.inviteUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(kitchenConfig.inviteUrl ?? '');
                          showFeedback('Link de convite copiado!');
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#16C75B]/15 px-2.5 py-1 text-[11px] font-bold text-[#22E06B] transition hover:bg-[#16C75B] hover:text-[#052911]"
                      >
                        <Copy className="h-3 w-3" />
                        Copiar
                      </button>
                      <a
                        href={kitchenConfig.inviteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#2A2A2A] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:border-[#16C75B]"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Abrir
                      </a>
                    </div>
                  ) : (
                    canManage && (
                      <button
                        type="button"
                        disabled={!isAttendanceConnected || loadingInviteLink}
                        onClick={() => void handleFetchInviteLink()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#16C75B]/40 bg-[#16C75B]/10 px-3.5 py-2 text-xs font-bold text-[#22E06B] transition hover:bg-[#16C75B] hover:text-[#052911] disabled:opacity-50"
                      >
                        {loadingInviteLink ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Link2 className="h-3.5 w-3.5" />
                        )}
                        Gerar link de convite
                      </button>
                    )
                  )}

                  <p className="inline-flex items-center gap-1.5 text-[11px] text-[#22E06B]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />A IA nunca responde mensagens
                    enviadas dentro do grupo — apenas dispara os pedidos confirmados.
                  </p>
                </div>
              )}
            </div>

            {/* Ações do balão Grupo da Cozinha */}
            {canManage && (
              <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-[#242424] pt-4">
                {!hasSavedGroup ? (
                  showExistingPicker && selectedExistingJid ? (
                    <button
                      type="button"
                      disabled={savingGroup}
                      onClick={() => void handleLinkExistingGroup()}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#16C75B] px-4 py-2.5 text-xs font-extrabold text-[#052911] transition hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {savingGroup ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      Vincular Grupo Selecionado
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={creatingGroup || isInitialLoading}
                      onClick={() => void handleCreateKitchenGroup()}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#16C75B] px-4 py-2.5 text-xs font-extrabold text-[#052911] transition hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {creatingGroup ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <PlusCircle className="h-4 w-4" />
                      )}
                      {creatingGroup ? 'Criando grupo...' : 'Criar Grupo da Cozinha'}
                    </button>
                  )
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={!isAttendanceConnected || testingGroup || savingGroup}
                      onClick={() => void handleTestKitchenGroup()}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#16C75B] px-4 py-2.5 text-xs font-extrabold text-[#052911] transition hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {testingGroup ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      Enviar mensagem de teste
                    </button>

                    <button
                      type="button"
                      disabled={savingGroup || testingGroup}
                      onClick={() => setConfirmUnlinkGroup(true)}
                      aria-label="Remover grupo da cozinha"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-2.5 text-xs font-bold text-[#F87171] transition hover:bg-[#EF4444] hover:text-white disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                      Remover
                    </button>
                  </>
                )}
              </div>
            )}
          </section>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmDisconnect)}
        onClose={() => setConfirmDisconnect(null)}
        onConfirm={() => {
          if (confirmDisconnect) void handleDisconnect(confirmDisconnect);
        }}
        title={`Desconectar ${
          confirmDisconnect === 'attendance' ? 'WhatsApp de Atendimento' : 'WhatsApp da Cozinha'
        }?`}
        description={
          confirmDisconnect === 'attendance'
            ? IS_KITCHEN_GROUP_MODE
              ? 'O atendimento automático aos clientes e o envio de pedidos ao grupo da cozinha ficarão pausados até você conectar o celular novamente pelo QR Code.'
              : 'O atendimento automático aos clientes ficará pausado até que você conecte o celular novamente pelo QR Code.'
            : 'A cozinha deixará de receber os pedidos neste celular até que você leia um novo QR Code.'
        }
        confirmLabel="Sim, desconectar"
        variant="danger"
      />

      <ConfirmDialog
        open={confirmUnlinkGroup}
        onClose={() => setConfirmUnlinkGroup(false)}
        onConfirm={() => {
          void handleUnlinkKitchenGroup();
        }}
        title="Remover vínculo do Grupo da Cozinha?"
        description="Os novos pedidos confirmados deixarão de ser enviados para este grupo até que você crie ou vincule outro grupo."
        confirmLabel="Sim, remover"
        variant="danger"
      />
    </div>
  );
}
