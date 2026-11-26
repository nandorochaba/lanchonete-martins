import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BRAND_FALLBACK_IMAGES } from '../../../data/fallbackImages';
import { useAdminAuth } from '../../contexts/AdminAuthContext';

type LoginScreenMode = 'login' | 'forgot' | 'recovery';

export function AdminLoginPage() {
  const {
    loginWithSupabase,
    requestPasswordReset,
    updatePassword,
    isPasswordRecovery,
    clearPasswordRecovery,
  } = useAdminAuth();
  const navigate = useNavigate();

  const [screenMode, setScreenMode] = useState<LoginScreenMode>(() =>
    isPasswordRecovery ? 'recovery' : 'login'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isPasswordRecovery) {
      setScreenMode('recovery');
      setError(null);
    }
  }, [isPasswordRecovery]);

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!email.trim() || !password) {
      setError('Informe seu e-mail e sua senha para entrar.');
      return;
    }

    setSubmitting(true);
    const result = await loginWithSupabase(email, password);
    setSubmitting(false);

    if (result.error) {
      setError(result.error);
      return;
    }
    navigate('/admin', { replace: true });
  }

  async function handleForgotSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!email.trim()) {
      setError('Digite o e-mail da sua conta para receber o link de recuperação.');
      return;
    }

    setSubmitting(true);
    const result = await requestPasswordReset(email);
    setSubmitting(false);

    if (result.error) {
      setError(result.error);
      return;
    }

    setSuccessMsg(
      'Enviamos as instruções para o seu e-mail! Abra o link recebido (verifique também a caixa de spam) para criar uma nova senha.'
    );
  }

  async function handleRecoverySubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (newPassword.length < 8) {
      setError('A nova senha deve ter pelo menos 8 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('As senhas digitadas não coincidem.');
      return;
    }

    setSubmitting(true);
    const result = await updatePassword(newPassword);
    setSubmitting(false);

    if (result.error) {
      setError(result.error);
      return;
    }

    navigate('/admin', { replace: true });
  }

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center bg-[#080808] px-4 py-10 text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-56 bg-[radial-gradient(ellipse_at_top,rgba(255,200,0,0.12),transparent_65%)]"
      />

      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <img
            src={BRAND_FALLBACK_IMAGES.logo}
            alt="Lanchonete Martins"
            className="h-20 w-auto object-contain"
          />
          <p className="mt-2 font-display text-sm font-semibold text-[#FFC800]">
            Painel Administrativo
          </p>
          <p className="text-xs text-[#8E8E8E]">Sabor e qualidade em um só lugar!</p>
        </div>

        <div className="rounded-2xl border border-[#242424] bg-[#141414] p-6 shadow-2xl shadow-black/80">
          {screenMode === 'login' && (
            <>
              <div className="mb-5">
                <h1 className="font-display text-lg font-bold text-white">Entrar no Painel</h1>
                <p className="mt-0.5 text-xs text-[#9C9C9C]">
                  Acesse com seu e-mail e senha da Lanchonete Martins
                </p>
              </div>

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="admin-email"
                    className="mb-1.5 block text-xs font-semibold text-[#D4D4D4]"
                  >
                    E-mail
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A7A7A]" />
                    <input
                      id="admin-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="seuemail@exemplo.com"
                      className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] py-2.5 pl-10 pr-3 text-sm text-white placeholder-[#5E5E5E] transition focus:border-[#FFC800] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="admin-password"
                      className="block text-xs font-semibold text-[#D4D4D4]"
                    >
                      Senha
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setSuccessMsg(null);
                        setScreenMode('forgot');
                      }}
                      className="text-xs font-semibold text-[#FFC800] transition hover:underline"
                    >
                      Esqueci minha senha
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A7A7A]" />
                    <input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] py-2.5 pl-10 pr-10 text-sm text-white placeholder-[#5E5E5E] transition focus:border-[#FFC800] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7A7A7A] transition hover:text-white"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="flex items-start gap-2 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 p-3 text-xs text-red-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-[#FFC800] py-2.5 text-sm font-extrabold text-[#080808] transition hover:bg-[#F4B900] disabled:opacity-60"
                >
                  {submitting ? 'Entrando...' : 'Entrar no Painel'}
                </button>
              </form>
            </>
          )}

          {screenMode === 'forgot' && (
            <>
              <div className="mb-5">
                <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFC800]/15 text-[#FFC800]">
                  <KeyRound className="h-5 w-5" />
                </div>
                <h1 className="font-display text-lg font-bold text-white">Recuperar Senha</h1>
                <p className="mt-0.5 text-xs text-[#9C9C9C]">
                  Digite o e-mail da sua conta para receber um link e cadastrar uma nova senha.
                </p>
              </div>

              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="reset-email"
                    className="mb-1.5 block text-xs font-semibold text-[#D4D4D4]"
                  >
                    E-mail cadastrado
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A7A7A]" />
                    <input
                      id="reset-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="seuemail@exemplo.com"
                      className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] py-2.5 pl-10 pr-3 text-sm text-white placeholder-[#5E5E5E] transition focus:border-[#FFC800] focus:outline-none"
                    />
                  </div>
                </div>

                {error && (
                  <div className="flex items-start gap-2 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 p-3 text-xs text-red-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
                    <span>{error}</span>
                  </div>
                )}

                {successMsg && (
                  <div className="flex items-start gap-2 rounded-xl border border-[#16C75B]/35 bg-[#16C75B]/15 p-3 text-xs text-emerald-200">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22E06B]" />
                    <span>{successMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-[#FFC800] py-2.5 text-sm font-extrabold text-[#080808] transition hover:bg-[#F4B900] disabled:opacity-60"
                >
                  {submitting ? 'Enviando...' : 'Enviar link de recuperação'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSuccessMsg(null);
                    setScreenMode('login');
                  }}
                  className="flex w-full items-center justify-center gap-1.5 pt-1 text-xs font-semibold text-[#A5A5A5] transition hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Voltar para o login
                </button>
              </form>
            </>
          )}

          {screenMode === 'recovery' && (
            <>
              <div className="mb-5">
                <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFC800]/15 text-[#FFC800]">
                  <KeyRound className="h-5 w-5" />
                </div>
                <h1 className="font-display text-lg font-bold text-white">Criar Nova Senha</h1>
                <p className="mt-0.5 text-xs text-[#9C9C9C]">
                  Escolha uma nova senha com pelo menos 8 caracteres para acessar o painel.
                </p>
              </div>

              <form onSubmit={handleRecoverySubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="new-password"
                    className="mb-1.5 block text-xs font-semibold text-[#D4D4D4]"
                  >
                    Nova senha
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A7A7A]" />
                    <input
                      id="new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Mínimo de 8 caracteres"
                      className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] py-2.5 pl-10 pr-10 text-sm text-white placeholder-[#5E5E5E] transition focus:border-[#FFC800] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      aria-label={showNewPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7A7A7A] transition hover:text-white"
                    >
                      {showNewPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="confirm-password"
                    className="mb-1.5 block text-xs font-semibold text-[#D4D4D4]"
                  >
                    Confirmar nova senha
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A7A7A]" />
                    <input
                      id="confirm-password"
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repita a nova senha"
                      className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] py-2.5 pl-10 pr-3 text-sm text-white placeholder-[#5E5E5E] transition focus:border-[#FFC800] focus:outline-none"
                    />
                  </div>
                </div>

                {error && (
                  <div className="flex items-start gap-2 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 p-3 text-xs text-red-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-[#FFC800] py-2.5 text-sm font-extrabold text-[#080808] transition hover:bg-[#F4B900] disabled:opacity-60"
                >
                  {submitting ? 'Salvando...' : 'Salvar Nova Senha'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    clearPasswordRecovery();
                    setError(null);
                    setScreenMode('login');
                  }}
                  className="flex w-full items-center justify-center gap-1.5 pt-1 text-xs font-semibold text-[#A5A5A5] transition hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Voltar para o login
                </button>
              </form>
            </>
          )}
        </div>

        <div className="text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9C9C9C] transition hover:text-[#FFC800]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao Cardápio Digital
          </Link>
        </div>
      </div>
    </div>
  );
}
