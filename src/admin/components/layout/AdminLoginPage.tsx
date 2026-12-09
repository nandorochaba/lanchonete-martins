import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BRAND_FALLBACK_IMAGES } from '../../../data/fallbackImages';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import './AdminLoginPage.css';

type LoginScreenMode = 'login' | 'forgot' | 'recovery';
type LoginAuthMethod = 'password' | 'whatsapp';

export function AdminLoginPage() {
  const {
    loginWithSupabase,
    requestWhatsAppOtp,
    verifyWhatsAppOtp,
    requestPasswordReset,
    updatePassword,
    isPasswordRecovery,
    sessionExpiredMessage,
    clearPasswordRecovery,
    clearSessionExpiredMessage,
  } = useAdminAuth();
  const navigate = useNavigate();

  const [screenMode, setScreenMode] = useState<LoginScreenMode>(() =>
    isPasswordRecovery ? 'recovery' : 'login'
  );
  // E-mail e senha é sempre a opção principal ao entrar no painel; código WhatsApp é segunda opção
  const [authMethod, setAuthMethod] = useState<LoginAuthMethod>('password');

  // Login com e-mail e senha
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Login com código via WhatsApp (segunda opção)
  const [otpIdentifier, setOtpIdentifier] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpStep, setOtpStep] = useState<'request' | 'verify'>('request');
  const [resendCooldown, setResendCooldown] = useState(0);

  // Recuperação de senha
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  const otpInputRef = useRef<HTMLInputElement | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isPasswordRecovery) {
      setScreenMode('recovery');
      setAuthMethod('password');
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

  const isWhatsAppSideActive = authMethod === 'whatsapp' && screenMode === 'login';

  useEffect(() => {
    if (otpStep === 'verify' && isWhatsAppSideActive) {
      otpInputRef.current?.focus();
    }
  }, [otpStep, isWhatsAppSideActive]);

  function openPasswordPanel() {
    if (screenMode === 'recovery') {
      clearPasswordRecovery();
    }
    setScreenMode('login');
    setAuthMethod('password');
    setError(null);
    setSuccessMsg(null);
  }

  function openWhatsAppPanel() {
    if (screenMode === 'recovery') {
      clearPasswordRecovery();
    }
    setScreenMode('login');
    setAuthMethod('whatsapp');
    setError(null);
    setSuccessMsg(null);
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    clearSessionExpiredMessage();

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
    clearSessionExpiredMessage();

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
      'Enviamos as instruções para o seu e-mail! Abra o link recebido (verifique também o spam) para criar uma nova senha.'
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

  const primaryTabIndex = isWhatsAppSideActive ? -1 : 0;
  const secondaryTabIndex = isWhatsAppSideActive ? 0 : -1;

  return (
    <main className="martins-auth-page">
      <div aria-hidden="true" className="martins-auth-ambient" />

      <section
        aria-label="Autenticação do Painel Administrativo Lanchonete Martins"
        className={`martins-auth-card${isWhatsAppSideActive ? ' is-active' : ''}`}
      >
        {/* ================================================================
            PAINEL 1 (Padrão — Direita Desktop / Base Mobile):
            E-mail e Senha | Recuperar Senha | Criar Nova Senha
           ================================================================ */}
        <div
          aria-hidden={isWhatsAppSideActive}
          className="martins-auth-form-box martins-auth-form-box--primary"
        >
          <div className="martins-auth-form-inner">
            {screenMode === 'login' && (
              <>
                <span className="martins-auth-eyebrow martins-auth-eyebrow--gold">
                  <Lock className="h-3.5 w-3.5" />
                  Painel Administrativo
                </span>
                <h1 className="martins-auth-title">Entrar com Senha</h1>
                <p className="martins-auth-subtitle">
                  Use seu e-mail e senha administrativos para acessar a gestão.
                </p>

                <form onSubmit={handleLoginSubmit} className="martins-auth-form">
                  {sessionExpiredMessage && !error && !isWhatsAppSideActive && (
                    <div role="status" className="martins-auth-alert martins-auth-alert--warning">
                      <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC800]" />
                      <span>{sessionExpiredMessage}</span>
                    </div>
                  )}

                  <div className="martins-auth-field">
                    <label htmlFor="admin-email" className="martins-auth-label">
                      E-mail
                    </label>
                    <div className="martins-auth-input-box">
                      <input
                        id="admin-email"
                        type="email"
                        autoComplete="email"
                        tabIndex={primaryTabIndex}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="seuemail@exemplo.com"
                        className="martins-auth-input"
                      />
                      <Mail className="martins-auth-input-icon h-[18px] w-[18px]" />
                    </div>
                  </div>

                  <div className="martins-auth-field">
                    <div className="martins-auth-label-row">
                      <label htmlFor="admin-password" className="martins-auth-label">
                        Senha
                      </label>
                      <button
                        type="button"
                        tabIndex={primaryTabIndex}
                        onClick={() => {
                          setError(null);
                          setSuccessMsg(null);
                          setScreenMode('forgot');
                        }}
                        className="martins-auth-text-btn"
                      >
                        Esqueci minha senha
                      </button>
                    </div>
                    <div className="martins-auth-input-box">
                      <input
                        id="admin-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        tabIndex={primaryTabIndex}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="martins-auth-input"
                      />
                      <button
                        type="button"
                        tabIndex={primaryTabIndex}
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        className="martins-auth-icon-btn"
                      >
                        {showPassword ? (
                          <EyeOff className="h-[18px] w-[18px]" />
                        ) : (
                          <Eye className="h-[18px] w-[18px]" />
                        )}
                      </button>
                    </div>
                  </div>

                  {error && !isWhatsAppSideActive && (
                    <div role="alert" className="martins-auth-alert martins-auth-alert--error">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    tabIndex={primaryTabIndex}
                    className="martins-auth-submit"
                  >
                    {submitting ? 'Entrando...' : 'Entrar no Painel'}
                  </button>
                </form>

                <div className="martins-auth-trust">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#FFC800]" />
                  <span>Acesso exclusivo para equipe autorizada</span>
                </div>
              </>
            )}

            {screenMode === 'forgot' && (
              <>
                <span className="martins-auth-eyebrow martins-auth-eyebrow--gold">
                  <KeyRound className="h-3.5 w-3.5" />
                  Recuperação
                </span>
                <h1 className="martins-auth-title">Recuperar Senha</h1>
                <p className="martins-auth-subtitle">
                  Informe seu e-mail cadastrado para receber o link de redefinição.
                </p>

                <form onSubmit={handleForgotSubmit} className="martins-auth-form">
                  <div className="martins-auth-field">
                    <label htmlFor="reset-email" className="martins-auth-label">
                      E-mail cadastrado
                    </label>
                    <div className="martins-auth-input-box">
                      <input
                        id="reset-email"
                        type="email"
                        autoComplete="email"
                        tabIndex={primaryTabIndex}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="seuemail@exemplo.com"
                        className="martins-auth-input"
                      />
                      <Mail className="martins-auth-input-icon h-[18px] w-[18px]" />
                    </div>
                  </div>

                  {error && (
                    <div role="alert" className="martins-auth-alert martins-auth-alert--error">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
                      <span>{error}</span>
                    </div>
                  )}

                  {successMsg && (
                    <div className="martins-auth-alert martins-auth-alert--success">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22E06B]" />
                      <span>{successMsg}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    tabIndex={primaryTabIndex}
                    className="martins-auth-submit"
                  >
                    {submitting ? 'Enviando...' : 'Enviar link de recuperação'}
                  </button>

                  <button
                    type="button"
                    tabIndex={primaryTabIndex}
                    onClick={() => {
                      setError(null);
                      setSuccessMsg(null);
                      setScreenMode('login');
                    }}
                    className="martins-auth-muted-btn w-full"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Voltar para o login
                  </button>
                </form>
              </>
            )}

            {screenMode === 'recovery' && (
              <>
                <span className="martins-auth-eyebrow martins-auth-eyebrow--gold">
                  <KeyRound className="h-3.5 w-3.5" />
                  Redefinição Segura
                </span>
                <h1 className="martins-auth-title">Criar Nova Senha</h1>
                <p className="martins-auth-subtitle">
                  Defina uma senha forte com pelo menos 8 caracteres para acessar o painel.
                </p>

                <form onSubmit={handleRecoverySubmit} className="martins-auth-form">
                  <div className="martins-auth-field">
                    <label htmlFor="new-password" className="martins-auth-label">
                      Nova senha
                    </label>
                    <div className="martins-auth-input-box">
                      <input
                        id="new-password"
                        type={showNewPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        tabIndex={primaryTabIndex}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Mínimo de 8 caracteres"
                        className="martins-auth-input"
                      />
                      <button
                        type="button"
                        tabIndex={primaryTabIndex}
                        onClick={() => setShowNewPassword((v) => !v)}
                        aria-label={showNewPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        className="martins-auth-icon-btn"
                      >
                        {showNewPassword ? (
                          <EyeOff className="h-[18px] w-[18px]" />
                        ) : (
                          <Eye className="h-[18px] w-[18px]" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="martins-auth-field">
                    <label htmlFor="confirm-password" className="martins-auth-label">
                      Confirmar nova senha
                    </label>
                    <div className="martins-auth-input-box">
                      <input
                        id="confirm-password"
                        type={showNewPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        tabIndex={primaryTabIndex}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repita a nova senha"
                        className="martins-auth-input"
                      />
                      <Lock className="martins-auth-input-icon h-[18px] w-[18px]" />
                    </div>
                  </div>

                  {error && (
                    <div role="alert" className="martins-auth-alert martins-auth-alert--error">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    tabIndex={primaryTabIndex}
                    className="martins-auth-submit"
                  >
                    {submitting ? 'Salvando...' : 'Salvar Nova Senha'}
                  </button>

                  <button
                    type="button"
                    tabIndex={primaryTabIndex}
                    onClick={openPasswordPanel}
                    className="martins-auth-muted-btn w-full"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Voltar para o login
                  </button>
                </form>
              </>
            )}
          </div>
        </div>

        {/* ================================================================
            PAINEL 2 (Segunda opção — Esquerda Desktop / Topo Mobile):
            Código WhatsApp (OTP 6 dígitos)
           ================================================================ */}
        <div
          aria-hidden={!isWhatsAppSideActive}
          className="martins-auth-form-box martins-auth-form-box--secondary"
        >
          <div className="martins-auth-form-inner">
            <span className="martins-auth-eyebrow martins-auth-eyebrow--whatsapp">
              <MessageCircle className="h-3.5 w-3.5" />
              Acesso Alternativo
            </span>
            <h1 className="martins-auth-title">Código WhatsApp</h1>
            <p className="martins-auth-subtitle">
              {otpStep === 'request'
                ? 'Receba um código temporário de 6 dígitos no seu WhatsApp.'
                : 'Digite o código enviado para o WhatsApp cadastrado na equipe.'}
            </p>

            {otpStep === 'request' ? (
              <form onSubmit={handleRequestOtpSubmit} className="martins-auth-form">
                <div className="martins-auth-field">
                  <label htmlFor="otp-identifier" className="martins-auth-label">
                    WhatsApp ou E-mail cadastrado
                  </label>
                  <div className="martins-auth-input-box">
                    <input
                      id="otp-identifier"
                      type="text"
                      autoComplete="tel"
                      tabIndex={secondaryTabIndex}
                      value={otpIdentifier}
                      onChange={(e) => setOtpIdentifier(e.target.value)}
                      placeholder="(34) 99931-4532 ou seu e-mail"
                      className="martins-auth-input"
                    />
                    <MessageCircle className="martins-auth-input-icon martins-auth-input-icon--whatsapp h-[18px] w-[18px]" />
                  </div>
                  <p className="martins-auth-helper">
                    O código é enviado diretamente para o WhatsApp autorizado da equipe Martins.
                  </p>
                </div>

                {error && isWhatsAppSideActive && (
                  <div role="alert" className="martins-auth-alert martins-auth-alert--error">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  tabIndex={secondaryTabIndex}
                  className="martins-auth-submit"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span>{submitting ? 'Enviando código...' : 'Enviar código no WhatsApp'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtpSubmit} className="martins-auth-form">
                {successMsg && isWhatsAppSideActive && (
                  <div className="martins-auth-alert martins-auth-alert--success">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22E06B]" />
                    <span>{successMsg}</span>
                  </div>
                )}

                <div className="martins-auth-field">
                  <div className="martins-auth-label-row">
                    <label htmlFor="otp-code" className="martins-auth-label">
                      Código de 6 dígitos
                    </label>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#8E8E8E]">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#22C55E]" />
                      Válido por 5 min
                    </span>
                  </div>
                  <input
                    ref={otpInputRef}
                    id="otp-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    tabIndex={secondaryTabIndex}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="martins-auth-input martins-auth-input--otp"
                  />
                </div>

                {error && isWhatsAppSideActive && (
                  <div role="alert" className="martins-auth-alert martins-auth-alert--error">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || otpCode.length !== 6}
                  tabIndex={secondaryTabIndex}
                  className="martins-auth-submit"
                >
                  {submitting ? 'Validando código...' : 'Confirmar e Entrar'}
                </button>

                <div className="martins-auth-label-row pt-0.5">
                  <button
                    type="button"
                    tabIndex={secondaryTabIndex}
                    onClick={() => {
                      setOtpStep('request');
                      setOtpCode('');
                      setError(null);
                      setSuccessMsg(null);
                    }}
                    className="martins-auth-muted-btn"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Trocar número
                  </button>

                  <button
                    type="button"
                    tabIndex={secondaryTabIndex}
                    disabled={submitting || resendCooldown > 0}
                    onClick={() => void handleRequestOtpSubmit()}
                    className="martins-auth-text-btn"
                  >
                    <RefreshCw className="h-3 w-3" />
                    {resendCooldown > 0 ? `Reenviar em ${resendCooldown}s` : 'Reenviar código'}
                  </button>
                </div>
              </form>
            )}

            <div className="martins-auth-trust">
              <ShieldCheck className="h-3.5 w-3.5 text-[#FFC800]" />
              <span>Ambiente protegido • Equipe Lanchonete Martins</span>
            </div>
          </div>
        </div>

        {/* ================================================================
            SOBREPOSIÇÃO CURVA DESLIZANTE (IDENTIDADE MARTINS GOLD)
           ================================================================ */}
        <div className="martins-auth-toggle-box">
          {/* Lado Esquerdo (Desktop) / Topo (Mobile) — visível no login padrão (E-mail e Senha) */}
          <div
            aria-hidden={isWhatsAppSideActive}
            className="martins-auth-toggle-panel martins-auth-toggle-left"
          >
            <div className="martins-auth-logo-badge">
              <img
                src={BRAND_FALLBACK_IMAGES.logo}
                alt="Lanchonete Martins"
                className="martins-auth-logo-img"
              />
            </div>
            <h2 className="martins-auth-toggle-title">
              {screenMode === 'recovery' ? 'Nova Senha' : 'Olá, bem-vindo!'}
            </h2>
            <p className="martins-auth-toggle-desc">
              {screenMode === 'recovery'
                ? 'Após salvar, você voltará direto para o painel da Lanchonete Martins.'
                : 'Prefere entrar sem senha recebendo um código no WhatsApp?'}
            </p>
            {screenMode === 'recovery' ? (
              <button
                type="button"
                tabIndex={primaryTabIndex}
                onClick={openPasswordPanel}
                className="martins-auth-outline-btn"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span>Voltar ao Login</span>
              </button>
            ) : (
              <button
                type="button"
                tabIndex={primaryTabIndex}
                onClick={openWhatsAppPanel}
                className="martins-auth-outline-btn"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span>Código WhatsApp</span>
              </button>
            )}
            <span className="martins-auth-toggle-tag">Sabor e qualidade em um só lugar</span>
          </div>

          {/* Lado Direito (Desktop) / Base (Mobile) — visível na segunda opção (Código WhatsApp) */}
          <div
            aria-hidden={!isWhatsAppSideActive}
            className="martins-auth-toggle-panel martins-auth-toggle-right"
          >
            <div className="martins-auth-logo-badge">
              <img
                src={BRAND_FALLBACK_IMAGES.logo}
                alt="Lanchonete Martins"
                className="martins-auth-logo-img"
              />
            </div>
            <h2 className="martins-auth-toggle-title">Bem-vindo de volta!</h2>
            <p className="martins-auth-toggle-desc">
              Prefere entrar com seu e-mail e senha administrativos?
            </p>
            <button
              type="button"
              tabIndex={secondaryTabIndex}
              onClick={openPasswordPanel}
              className="martins-auth-outline-btn"
            >
              <Mail className="h-4 w-4 shrink-0" />
              <span>E-mail e Senha</span>
            </button>
            <span className="martins-auth-toggle-tag">Painel Administrativo Martins</span>
          </div>
        </div>
      </section>

      <Link to="/" className="martins-auth-back-link">
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Voltar ao Cardápio Digital</span>
      </Link>
    </main>
  );
}
