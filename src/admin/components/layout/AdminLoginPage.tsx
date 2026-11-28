import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BRAND_FALLBACK_IMAGES } from '../../../data/fallbackImages';
import { useAdminAuth } from '../../contexts/AdminAuthContext';

type LoginScreenMode = 'login' | 'forgot' | 'recovery';
type LoginAuthMethod = 'whatsapp' | 'password';

export function AdminLoginPage() {
  const {
    loginWithSupabase,
    requestWhatsAppOtp,
    verifyWhatsAppOtp,
    requestPasswordReset,
    updatePassword,
    isPasswordRecovery,
    clearPasswordRecovery,
  } = useAdminAuth();
  const navigate = useNavigate();

  const [screenMode, setScreenMode] = useState<LoginScreenMode>(() =>
    isPasswordRecovery ? 'recovery' : 'login'
  );
  const [authMethod, setAuthMethod] = useState<LoginAuthMethod>('whatsapp');

  // Login com e-mail e senha
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Login com código via WhatsApp
  const [otpIdentifier, setOtpIdentifier] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpStep, setOtpStep] = useState<'request' | 'verify'>('request');
  const [resendCooldown, setResendCooldown] = useState(0);

  // Recuperação de senha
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

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  function switchAuthMethod(method: LoginAuthMethod) {
    setAuthMethod(method);
    setError(null);
    setSuccessMsg(null);
  }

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

  async function handleRequestOtpSubmit(e?: FormEvent) {
    if (e) e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const trimmed = otpIdentifier.trim();
    if (!trimmed) {
      setError('Informe seu número de WhatsApp (com DDD) ou e-mail cadastrado.');
      return;
    }
    if (!trimmed.includes('@') && trimmed.replace(/\D/g, '').length < 10) {
      setError('Digite o número completo com DDD (ex.: 34 99931-4532) ou seu e-mail.');
      return;
    }

    setSubmitting(true);
    const result = await requestWhatsAppOtp(trimmed);
    setSubmitting(false);

    if (result.error) {
      if (result.cooldownSeconds && result.cooldownSeconds > 0) {
        setResendCooldown(result.cooldownSeconds);
      }
      setError(result.error);
      return;
    }

    setOtpStep('verify');
    setOtpCode('');
    setResendCooldown(result.cooldownSeconds ?? 45);
    setSuccessMsg(
      result.message ||
        'Se este WhatsApp ou e-mail estiver autorizado na equipe, enviamos um código de 6 dígitos no WhatsApp.'
    );
  }

  async function handleVerifyOtpSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const digits = otpCode.replace(/\D/g, '');
    if (digits.length !== 6) {
      setError('Digite o código completo de 6 dígitos recebido no WhatsApp.');
      return;
    }

    setSubmitting(true);
    const result = await verifyWhatsAppOtp(otpIdentifier, digits);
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
              <div className="mb-4">
                <h1 className="font-display text-lg font-bold text-white">Entrar no Painel</h1>
                <p className="mt-0.5 text-xs text-[#9C9C9C]">
                  Escolha como deseja autenticar seu acesso à Lanchonete Martins
                </p>
              </div>

              {/* Seletor de método de login */}
              <div
                role="tablist"
                aria-label="Método de autenticação"
                className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl border border-[#242424] bg-[#0D0D0D] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMethod === 'whatsapp'}
                  onClick={() => switchAuthMethod('whatsapp')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                    authMethod === 'whatsapp'
                      ? 'bg-[#FFC800] text-[#080808] shadow-sm'
                      : 'text-[#A5A5A5] hover:text-white'
                  }`}
                >
                  <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>Código WhatsApp</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMethod === 'password'}
                  onClick={() => switchAuthMethod('password')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                    authMethod === 'password'
                      ? 'bg-[#FFC800] text-[#080808] shadow-sm'
                      : 'text-[#A5A5A5] hover:text-white'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5 shrink-0" />
                  <span>E-mail e Senha</span>
                </button>
              </div>

              {authMethod === 'whatsapp' ? (
                otpStep === 'request' ? (
                  <form onSubmit={handleRequestOtpSubmit} className="space-y-4">
                    <div>
                      <label
                        htmlFor="otp-identifier"
                        className="mb-1.5 block text-xs font-semibold text-[#D4D4D4]"
                      >
                        WhatsApp ou E-mail cadastrado
                      </label>
                      <div className="relative">
                        <MessageCircle className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#22C55E]" />
                        <input
                          id="otp-identifier"
                          type="text"
                          autoComplete="tel"
                          value={otpIdentifier}
                          onChange={(e) => setOtpIdentifier(e.target.value)}
                          placeholder="(34) 99931-4532 ou seuemail@exemplo.com"
                          className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] py-2.5 pl-10 pr-3 text-base text-white placeholder-[#5E5E5E] transition focus:border-[#FFC800] focus:outline-none sm:text-sm"
                        />
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-[#8E8E8E]">
                        Enviaremos um código de 6 dígitos pelo WhatsApp oficial da{' '}
                        <span className="font-semibold text-[#BDBDBD]">Sanyr Tecnologia</span> para o
                        número cadastrado na equipe.
                      </p>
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
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FFC800] py-2.5 text-sm font-extrabold text-[#080808] transition hover:bg-[#F4B900] disabled:opacity-60"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>{submitting ? 'Enviando código...' : 'Enviar código no WhatsApp'}</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyOtpSubmit} className="space-y-4">
                    {successMsg && (
                      <div className="flex items-start gap-2 rounded-xl border border-[#16C75B]/35 bg-[#16C75B]/15 p-3 text-xs text-emerald-200">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22E06B]" />
                        <span>{successMsg}</span>
                      </div>
                    )}

                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <label
                          htmlFor="otp-code"
                          className="block text-xs font-semibold text-[#D4D4D4]"
                        >
                          Código de 6 dígitos
                        </label>
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#8E8E8E]">
                          <ShieldCheck className="h-3.5 w-3.5 text-[#22C55E]" />
                          Válido por 5 min
                        </span>
                      </div>
                      <input
                        id="otp-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        autoFocus
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="000000"
                        className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.45em] text-white placeholder-[#3D3D3D] transition focus:border-[#FFC800] focus:outline-none"
                      />
                    </div>

                    {error && (
                      <div className="flex items-start gap-2 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 p-3 text-xs text-red-200">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
                        <span>{error}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting || otpCode.length !== 6}
                      className="w-full rounded-xl bg-[#FFC800] py-2.5 text-sm font-extrabold text-[#080808] transition hover:bg-[#F4B900] disabled:opacity-50"
                    >
                      {submitting ? 'Validando código...' : 'Confirmar e Entrar'}
                    </button>

                    <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setOtpStep('request');
                          setOtpCode('');
                          setError(null);
                          setSuccessMsg(null);
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-[#A5A5A5] transition hover:text-white"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Trocar número
                      </button>

                      <button
                        type="button"
                        disabled={submitting || resendCooldown > 0}
                        onClick={() => void handleRequestOtpSubmit()}
                        className="inline-flex items-center gap-1 font-semibold text-[#FFC800] transition hover:underline disabled:text-[#6E6E6E] disabled:no-underline"
                      >
                        <RefreshCw className="h-3 w-3" />
                        {resendCooldown > 0
                          ? `Reenviar em ${resendCooldown}s`
                          : 'Reenviar código'}
                      </button>
                    </div>
                  </form>
                )
              ) : (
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
                        className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] py-2.5 pl-10 pr-3 text-base text-white placeholder-[#5E5E5E] transition focus:border-[#FFC800] focus:outline-none sm:text-sm"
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
                        className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] py-2.5 pl-10 pr-10 text-base text-white placeholder-[#5E5E5E] transition focus:border-[#FFC800] focus:outline-none sm:text-sm"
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
              )}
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
                      className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] py-2.5 pl-10 pr-3 text-base text-white placeholder-[#5E5E5E] transition focus:border-[#FFC800] focus:outline-none sm:text-sm"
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
                      className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] py-2.5 pl-10 pr-10 text-base text-white placeholder-[#5E5E5E] transition focus:border-[#FFC800] focus:outline-none sm:text-sm"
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
                      className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] py-2.5 pl-10 pr-3 text-base text-white placeholder-[#5E5E5E] transition focus:border-[#FFC800] focus:outline-none sm:text-sm"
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
