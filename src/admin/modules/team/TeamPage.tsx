import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Minus,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import { useState } from 'react';
import { AdminModal } from '../../components/ui/AdminModal';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import type { AdminModuleId, AdminRole, AdminUser, PermissionAction } from '../../types';
import { formatPhoneBR } from '../../utils/datetime';
import {
  ACTION_LABELS,
  MODULE_LABELS,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
} from '../../utils/permissions';

const ALL_MODULES = Object.keys(MODULE_LABELS) as AdminModuleId[];
const ALL_ACTIONS: PermissionAction[] = [
  'view',
  'create',
  'edit',
  'delete',
  'approve',
  'admin',
];

function cryptoRandomInt(maxExclusive: number): number {
  const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  let val = 0;
  do {
    window.crypto.getRandomValues(buf);
    val = buf[0];
  } while (val >= limit);
  return val % maxExclusive;
}

function generateStrongPassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*?';
  const all = upper + lower + digits + symbols;

  const chars: string[] = [
    upper[cryptoRandomInt(upper.length)],
    lower[cryptoRandomInt(lower.length)],
    digits[cryptoRandomInt(digits.length)],
    symbols[cryptoRandomInt(symbols.length)],
  ];

  while (chars.length < length) {
    chars.push(all[cryptoRandomInt(all.length)]);
  }

  // Fisher-Yates criptograficamente seguro
  for (let i = chars.length - 1; i > 0; i--) {
    const j = cryptoRandomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
}

export function TeamPage() {
  const {
    teamMembers,
    saveTeamMember,
    updateTeamMember,
    deleteTeamMember,
    toggleTeamMemberActive,
    resetTeamMemberPassword,
    showFloatingToast,
  } = useAdminStore();
  const { user, can, permissionMatrix } = useAdminAuth();

  const [selectedRoleTab, setSelectedRoleTab] = useState<AdminRole>('manager');

  // Modal Novo Funcionário (com e-mail + senha inicial + função)
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<AdminRole>('attendant');
  const [modalError, setModalError] = useState<string | null>(null);
  const [savingMember, setSavingMember] = useState(false);

  // Modal Editar Funcionário
  const [editTarget, setEditTarget] = useState<AdminUser | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<AdminRole>('attendant');
  const [editActive, setEditActive] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Modal Excluir Funcionário
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingMember, setDeletingMember] = useState(false);

  // Modal Redefinir Senha de Funcionário
  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [savingReset, setSavingReset] = useState(false);

  const activeOwnersCount = teamMembers.filter((m) => m.role === 'owner' && m.active).length;

  function isCurrentUser(member: AdminUser): boolean {
    if (!user) return false;
    return Boolean(
      (member.authUserId && member.authUserId === user.id) ||
        member.email.toLowerCase() === user.email.toLowerCase()
    );
  }

  function isLastActiveOwner(member: AdminUser): boolean {
    return member.role === 'owner' && member.active && activeOwnersCount <= 1;
  }

  const showFeedback = (text: string, isError = false) => {
    showFloatingToast(text, isError, { durationMs: 5000 });
  };

  function openNewMemberModal() {
    setName('');
    setEmail('');
    setPhone('');
    setPassword('');
    setShowPassword(false);
    setRole('attendant');
    setModalError(null);
    setModalOpen(true);
  }

  async function handleSaveMember() {
    setModalError(null);
    if (!name.trim() || !email.trim()) {
      setModalError('Informe o nome e o e-mail de acesso do funcionário.');
      return;
    }
    if (password.length < 8) {
      setModalError('A senha inicial precisa ter pelo menos 8 caracteres.');
      return;
    }

    setSavingMember(true);
    const res = await saveTeamMember({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      role,
      active: true,
      password,
    });
    setSavingMember(false);

    if (!res.ok) {
      setModalError(res.message);
      return;
    }

    setModalOpen(false);
    showFeedback(res.message, false);
  }

  function openEditModal(member: AdminUser) {
    const formattedPhone = member.phone ? formatPhoneBR(member.phone) : '';
    setEditTarget(member);
    setEditName(member.name);
    setEditEmail(member.email);
    setEditPhone(formattedPhone === '—' ? '' : formattedPhone);
    setEditRole(member.role);
    setEditActive(member.active);
    setEditError(null);
  }

  async function handleConfirmEdit() {
    if (!editTarget) return;
    setEditError(null);

    if (!editName.trim() || !editEmail.trim() || !editEmail.includes('@')) {
      setEditError('Informe um nome e um e-mail de acesso válidos.');
      return;
    }

    const phoneDigits = editPhone.replace(/\D/g, '');
    if (editPhone.trim() && phoneDigits.length < 10) {
      setEditError('Informe um telefone com DDD válido (ex: (34) 99999-9999) ou deixe em branco.');
      return;
    }

    setSavingEdit(true);
    const res = await updateTeamMember(editTarget.id, {
      name: editName.trim(),
      email: editEmail.trim().toLowerCase(),
      phone: editPhone.trim(),
      role: editRole,
      active: editActive,
    });
    setSavingEdit(false);

    if (!res.ok) {
      setEditError(res.message);
      return;
    }

    setEditTarget(null);
    showFeedback(res.message, false);
  }

  function openDeleteModal(member: AdminUser) {
    setDeleteTarget(member);
    setDeleteError(null);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleteError(null);

    setDeletingMember(true);
    const res = await deleteTeamMember(deleteTarget.id);
    setDeletingMember(false);

    if (!res.ok) {
      setDeleteError(res.message);
      return;
    }

    setDeleteTarget(null);
    showFeedback(res.message, false);
  }

  function openResetModal(member: AdminUser) {
    setResetTarget(member);
    setResetPassword('');
    setShowResetPassword(false);
    setResetError(null);
  }

  async function handleConfirmResetPassword() {
    if (!resetTarget) return;
    setResetError(null);
    if (resetPassword.length < 8) {
      setResetError('A nova senha precisa ter pelo menos 8 caracteres.');
      return;
    }

    setSavingReset(true);
    const res = await resetTeamMemberPassword(resetTarget.id, resetPassword);
    setSavingReset(false);

    if (!res.ok) {
      setResetError(res.message);
      return;
    }

    setResetTarget(null);
    showFeedback(`Senha de ${resetTarget.name} atualizada com sucesso!`);
  }

  const editRoleOrStatusLocked = editTarget
    ? isCurrentUser(editTarget) || isLastActiveOwner(editTarget)
    : false;

  return (
    <div className="space-y-5">
      {/* 4 Perfis de Acesso */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(['owner', 'manager', 'attendant', 'kitchen'] as AdminRole[]).map((r) => (
          <div key={r} className="rounded-2xl border border-[#262626] bg-[#161616] p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-extrabold text-[#FFC800]">
                {ROLE_LABELS[r]}
              </h3>
              <span className="rounded-full bg-[#222] px-2 py-0.5 text-[10px] font-bold text-white">
                {teamMembers.filter((m) => m.role === r && m.active).length} ativos
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A5A5A5]">
              {ROLE_DESCRIPTIONS[r]}
            </p>
          </div>
        ))}
      </div>

      {/* Cadastro de Equipe */}
      <div className="rounded-2xl border border-[#262626] bg-[#161616] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-white">Equipe com Acesso</h3>
            <p className="text-xs text-[#9C9C9C]">
              Cadastre funcionários com e-mail, senha inicial e função direto por aqui.
            </p>
          </div>
          {can('team', 'create') && (
            <button
              type="button"
              onClick={openNewMemberModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-4 py-2 text-xs font-extrabold text-[#080808] transition hover:bg-[#F4B900]"
            >
              <Plus className="h-4 w-4" />
              Adicionar Funcionário
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#242424] text-[11px] font-semibold text-[#8E8E8E]">
                <th className="pb-2.5 pr-3">Membro</th>
                <th className="pb-2.5 pr-3">E-mail de acesso</th>
                <th className="pb-2.5 pr-3">Telefone</th>
                <th className="pb-2.5 pr-3">Função</th>
                <th className="pb-2.5 pr-3">Situação</th>
                <th className="pb-2.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#202020]">
              {teamMembers.map((member) => {
                const self = isCurrentUser(member);
                const soleOwner = isLastActiveOwner(member);
                const canToggleStatus = can('team', 'edit') && (!member.active || (!self && !soleOwner));
                const canDelete = can('team', 'delete') && !self && !soleOwner;

                return (
                  <tr key={member.id}>
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FFC800]/15 text-xs font-extrabold text-[#FFC800]">
                          {member.avatarInitials}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-white">{member.name}</span>
                          {self && (
                            <span className="rounded-full border border-[#2E2E2E] bg-[#202020] px-2 py-0.5 text-[10px] font-semibold text-[#A5A5A5]">
                              Você
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-[#CFCFCF]">{member.email}</td>
                    <td className="py-3 pr-3 tabular-nums text-[#A5A5A5]">
                      {member.phone ? formatPhoneBR(member.phone) : '—'}
                    </td>
                    <td className="py-3 pr-3">
                      <span className="rounded-full bg-[#FFC800]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#FFC800]">
                        {ROLE_LABELS[member.role]}
                      </span>
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          member.active
                            ? 'bg-[#16C75B]/15 text-[#22E06B]'
                            : 'bg-[#EF4444]/15 text-[#F87171]'
                        }`}
                      >
                        {member.active ? (
                          <UserCheck className="h-3 w-3" />
                        ) : (
                          <UserX className="h-3 w-3" />
                        )}
                        {member.active ? 'Ativo' : 'Desativado'}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      {(can('team', 'edit') || can('team', 'delete')) && (
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {can('team', 'edit') && (
                            <button
                              type="button"
                              onClick={() => openEditModal(member)}
                              title={`Editar dados de ${member.name}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#2C2C2C] bg-[#1E1E1E] px-2.5 py-1 text-[11px] font-semibold text-[#D4D4D4] transition hover:border-[#FFC800] hover:text-[#FFC800]"
                            >
                              <Pencil className="h-3 w-3" />
                              Editar
                            </button>
                          )}
                          {can('team', 'edit') && (
                            <button
                              type="button"
                              onClick={() => openResetModal(member)}
                              title={`Alterar senha de ${member.name}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#2C2C2C] bg-[#1E1E1E] px-2.5 py-1 text-[11px] font-semibold text-[#D4D4D4] transition hover:border-[#FFC800] hover:text-[#FFC800]"
                            >
                              <KeyRound className="h-3 w-3" />
                              Senha
                            </button>
                          )}
                          {canToggleStatus && (
                            <button
                              type="button"
                              onClick={() => {
                                const res = toggleTeamMemberActive(member.id);
                                showFeedback(res.message, !res.ok);
                              }}
                              className="rounded-lg border border-[#2C2C2C] bg-[#1E1E1E] px-2.5 py-1 text-[11px] font-semibold text-[#D4D4D4] transition hover:border-[#FFC800] hover:text-white"
                            >
                              {member.active ? 'Desativar' : 'Reativar'}
                            </button>
                          )}
                          {can('team', 'delete') && (
                            <button
                              type="button"
                              disabled={!canDelete}
                              onClick={() => canDelete && openDeleteModal(member)}
                              title={
                                self
                                  ? 'Você não pode excluir sua própria conta'
                                  : soleOwner
                                    ? 'Mantenha pelo menos um Proprietário ativo'
                                    : `Excluir ${member.name}`
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                                canDelete
                                  ? 'border-[#EF4444]/30 bg-[#EF4444]/10 text-[#F87171] hover:border-[#EF4444] hover:bg-[#EF4444]/20 hover:text-red-200'
                                  : 'cursor-not-allowed border-[#242424] bg-[#171717] text-[#555555]'
                              }`}
                            >
                              <Trash2 className="h-3 w-3" />
                              Excluir
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* O que cada função pode fazer */}
      <div className="space-y-4 rounded-2xl border border-[#262626] bg-[#161616] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#FFC800]" />
            <div>
              <h3 className="font-display text-base font-bold text-white">
                O que cada função pode fazer
              </h3>
              <p className="text-xs text-[#9C9C9C]">
                Permissões oficiais aplicadas automaticamente pelo servidor para cada função da equipe.
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-[#282828] bg-[#101010] p-1 text-xs font-semibold">
            {(['owner', 'manager', 'attendant', 'kitchen'] as AdminRole[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setSelectedRoleTab(r)}
                className={`rounded-lg px-3 py-1 transition ${
                  selectedRoleTab === r
                    ? 'bg-[#FFC800] font-bold text-[#080808]'
                    : 'text-[#A5A5A5] hover:text-white'
                }`}
              >
                {ROLE_LABELS[r]}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#242424] text-[11px] font-semibold text-[#8E8E8E]">
                <th className="py-2.5 pr-4">Área do Painel</th>
                {ALL_ACTIONS.map((act) => (
                  <th key={act} className="px-2 py-2.5 text-center">
                    {ACTION_LABELS[act]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#202020]">
              {ALL_MODULES.map((mod) => {
                const allowed = permissionMatrix[selectedRoleTab]?.[mod] ?? [];
                return (
                  <tr key={mod} className="hover:bg-[#1B1B1B]">
                    <td className="py-2.5 pr-4 font-semibold text-white">{MODULE_LABELS[mod]}</td>
                    {ALL_ACTIONS.map((act) => {
                      const checked = allowed.includes(act);
                      return (
                        <td key={act} className="px-2 py-2.5 text-center">
                          {checked ? (
                            <span
                              title="Permitido pelo servidor"
                              aria-label={`${ROLE_LABELS[selectedRoleTab]} - ${MODULE_LABELS[mod]} - ${ACTION_LABELS[act]}: Permitido`}
                              className="inline-flex items-center justify-center text-[#16C75B]"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </span>
                          ) : (
                            <span
                              title="Bloqueado"
                              aria-label={`${ROLE_LABELS[selectedRoleTab]} - ${MODULE_LABELS[mod]} - ${ACTION_LABELS[act]}: Não permitido`}
                              className="inline-flex items-center justify-center text-[#4A4A4A]"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <p className="inline-flex items-center gap-1.5 text-[11px] text-[#8E8E8E]">
          <Lock className="h-3.5 w-3.5 text-[#FFC800]" />
          Apenas o Proprietário pode criar, editar, excluir, alterar senhas ou desativar funcionários.
        </p>
      </div>

      {/* Modal Adicionar Funcionário (Cadastro Completo) */}
      <AdminModal
        open={modalOpen}
        onClose={() => !savingMember && setModalOpen(false)}
        title="Cadastrar Novo Funcionário"
        subtitle="Cria o login e a senha imediatamente para acessar o painel da lanchonete."
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={savingMember}
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-[#2E2E2E] bg-[#1A1A1A] px-4 py-2 text-xs text-[#D4D4D4] disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={savingMember}
              onClick={() => void handleSaveMember()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-5 py-2 text-xs font-extrabold text-[#080808] hover:bg-[#F4B900] disabled:opacity-50"
            >
              {savingMember && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {savingMember ? 'Criando acesso...' : 'Criar Acesso'}
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                Nome completo *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Camila Souza"
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                Telefone / WhatsApp
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(34) 99999-9999"
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
              E-mail de acesso *
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="funcionario@email.com"
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="block text-xs font-semibold text-[#CFCFCF]">
                Senha inicial * (mínimo 8 caracteres)
              </label>
              <button
                type="button"
                onClick={() => {
                  const gen = generateStrongPassword();
                  setPassword(gen);
                  setShowPassword(true);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FFC800] hover:underline"
              >
                <Sparkles className="h-3 w-3" />
                Gerar senha segura
              </button>
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Digite ou gere uma senha"
                  className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] py-2 pl-3 pr-9 text-xs text-white focus:border-[#FFC800] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7A7A7A] hover:text-white"
                >
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              {password && (
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(password);
                    showFeedback('Senha copiada para enviar ao funcionário!');
                  }}
                  title="Copiar senha"
                  className="inline-flex items-center gap-1 rounded-xl border border-[#2C2C2C] bg-[#181818] px-3 py-2 text-xs font-semibold text-[#FFC800] hover:border-[#FFC800]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copiar
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Função *</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as AdminRole)}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
            >
              <option value="attendant">Atendente — Pedidos, WhatsApp e clientes</option>
              <option value="kitchen">Cozinha — Somente painel de preparo de pedidos</option>
              <option value="manager">Gerente — Operação, cardápio, estoque e financeiro</option>
              <option value="owner">Proprietário — Acesso total ao painel</option>
            </select>
            <p className="mt-1.5 text-[11px] text-[#8E8E8E]">{ROLE_DESCRIPTIONS[role]}</p>
          </div>

          {modalError && (
            <div className="flex items-start gap-2 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 p-3 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
              <span>{modalError}</span>
            </div>
          )}
        </div>
      </AdminModal>

      {/* Modal Editar Funcionário */}
      <AdminModal
        open={Boolean(editTarget)}
        onClose={() => !savingEdit && setEditTarget(null)}
        title={`Editar Funcionário — ${editTarget?.name ?? ''}`}
        subtitle="Atualize nome, telefone/WhatsApp, e-mail de acesso, função ou situação."
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={savingEdit}
              onClick={() => setEditTarget(null)}
              className="rounded-xl border border-[#2E2E2E] bg-[#1A1A1A] px-4 py-2 text-xs text-[#D4D4D4] disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={savingEdit}
              onClick={() => void handleConfirmEdit()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-5 py-2 text-xs font-extrabold text-[#080808] hover:bg-[#F4B900] disabled:opacity-50"
            >
              {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {savingEdit ? 'Salvando...' : 'Salvar Alterações'}
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                Nome completo *
              </label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Ex: Camila Souza"
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                Telefone / WhatsApp
              </label>
              <input
                type="text"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                placeholder="(34) 99999-9999"
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
              E-mail de acesso *
            </label>
            <input
              type="email"
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
              placeholder="funcionario@email.com"
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Função *</label>
              <select
                value={editRole}
                disabled={editRoleOrStatusLocked}
                onChange={(e) => setEditRole(e.target.value as AdminRole)}
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="attendant">Atendente — Pedidos e WhatsApp</option>
                <option value="kitchen">Cozinha — Preparo de pedidos</option>
                <option value="manager">Gerente — Operação e financeiro</option>
                <option value="owner">Proprietário — Acesso total</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                Situação do acesso
              </label>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] p-1">
                <button
                  type="button"
                  disabled={editRoleOrStatusLocked}
                  onClick={() => setEditActive(true)}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                    editActive
                      ? 'bg-[#16C75B]/20 text-[#22E06B]'
                      : 'text-[#8E8E8E] hover:text-white'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Ativo
                </button>
                <button
                  type="button"
                  disabled={editRoleOrStatusLocked}
                  onClick={() => setEditActive(false)}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                    !editActive
                      ? 'bg-[#EF4444]/20 text-[#F87171]'
                      : 'text-[#8E8E8E] hover:text-white'
                  }`}
                >
                  <UserX className="h-3.5 w-3.5" />
                  Desativado
                </button>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[#8E8E8E]">
            {editRoleOrStatusLocked
              ? editTarget && isCurrentUser(editTarget)
                ? 'Por segurança, você não pode alterar sua própria função de Proprietário nem desativar o próprio acesso.'
                : 'Por segurança, mantenha pelo menos um Proprietário ativo no painel.'
              : ROLE_DESCRIPTIONS[editRole]}
          </p>

          {editError && (
            <div className="flex items-start gap-2 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 p-3 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
              <span>{editError}</span>
            </div>
          )}
        </div>
      </AdminModal>

      {/* Modal Confirmar Exclusão de Funcionário */}
      <AdminModal
        open={Boolean(deleteTarget)}
        onClose={() => !deletingMember && setDeleteTarget(null)}
        title="Excluir Funcionário"
        subtitle="Esta ação remove o cadastro e o acesso ao painel permanentemente."
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={deletingMember}
              onClick={() => setDeleteTarget(null)}
              className="rounded-xl border border-[#2E2E2E] bg-[#1A1A1A] px-4 py-2 text-xs text-[#D4D4D4] disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deletingMember}
              onClick={() => void handleConfirmDelete()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#EF4444] px-5 py-2 text-xs font-extrabold text-white transition hover:bg-red-600 disabled:opacity-50"
            >
              {deletingMember && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {deletingMember ? 'Excluindo...' : 'Excluir Funcionário'}
            </button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EF4444]/15 text-[#EF4444]">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="space-y-1.5 text-xs leading-relaxed text-[#D4D4D4]">
              <p>
                Tem certeza que deseja excluir{' '}
                <strong className="text-white">{deleteTarget?.name}</strong> da equipe?
              </p>
              <p className="text-[#9C9C9C]">
                O acesso por e-mail/senha e código via WhatsApp será revogado imediatamente e não
                poderá ser desfeito.
              </p>
            </div>
          </div>

          {deleteTarget && (
            <div className="rounded-xl border border-[#262626] bg-[#0E0E0E] p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-white">{deleteTarget.name}</span>
                <span className="rounded-full bg-[#FFC800]/15 px-2 py-0.5 text-[10px] font-bold text-[#FFC800]">
                  {ROLE_LABELS[deleteTarget.role]}
                </span>
              </div>
              <p className="mt-1 text-[#A5A5A5]">{deleteTarget.email}</p>
              {deleteTarget.phone && (
                <p className="mt-0.5 tabular-nums text-[#8E8E8E]">
                  {formatPhoneBR(deleteTarget.phone)}
                </p>
              )}
            </div>
          )}

          {deleteError && (
            <div className="flex items-start gap-2 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 p-3 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
              <span>{deleteError}</span>
            </div>
          )}
        </div>
      </AdminModal>

      {/* Modal Alterar Senha de Funcionário */}
      <AdminModal
        open={Boolean(resetTarget)}
        onClose={() => !savingReset && setResetTarget(null)}
        title={`Alterar senha — ${resetTarget?.name ?? ''}`}
        subtitle={resetTarget?.email}
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={savingReset}
              onClick={() => setResetTarget(null)}
              className="rounded-xl border border-[#2E2E2E] bg-[#1A1A1A] px-4 py-2 text-xs text-[#D4D4D4]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={savingReset}
              onClick={() => void handleConfirmResetPassword()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-5 py-2 text-xs font-extrabold text-[#080808] hover:bg-[#F4B900] disabled:opacity-50"
            >
              {savingReset && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {savingReset ? 'Salvando...' : 'Salvar Nova Senha'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-[#CFCFCF]">
              Nova senha (mín. 8 caracteres)
            </label>
            <button
              type="button"
              onClick={() => {
                setResetPassword(generateStrongPassword());
                setShowResetPassword(true);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FFC800] hover:underline"
            >
              <Sparkles className="h-3 w-3" />
              Gerar senha
            </button>
          </div>
          <div className="relative">
            <input
              type={showResetPassword ? 'text' : 'password'}
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="Digite a nova senha"
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] py-2 pl-3 pr-9 text-xs text-white focus:border-[#FFC800] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowResetPassword((v) => !v)}
              aria-label={showResetPassword ? 'Ocultar senha' : 'Mostrar senha'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7A7A7A] hover:text-white"
            >
              {showResetPassword ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {resetError && (
            <div className="flex items-start gap-2 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 p-3 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
              <span>{resetError}</span>
            </div>
          )}
        </div>
      </AdminModal>
    </div>
  );
}
