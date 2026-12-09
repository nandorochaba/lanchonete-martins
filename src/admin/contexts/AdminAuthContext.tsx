import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { getSupabaseClient, isSupabaseConfigured } from '../services/supabaseClient';
import {
  requestWhatsAppLoginCode,
  verifyWhatsAppLoginCode,
} from '../services/whatsappOtpService';
import type { AdminModuleId, AdminRole, AdminUser, PermissionAction } from '../types';
import {
  DEFAULT_PERMISSION_MATRIX,
  hasPermission,
  type RolePermissionMatrix,
} from '../utils/permissions';
import {
  ADMIN_LAST_ACTIVE_STORAGE_KEY,
  clearAdminLastActiveAt,
  hasAdminSessionTimedOut,
  touchAdminLastActiveAt,
} from '../utils/sessionTimeout';

interface AdminAuthContextValue {
  user: AdminUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isPasswordRecovery: boolean;
  sessionExpiredMessage: string | null;
  supabaseAuthReady: boolean;
  permissionMatrix: RolePermissionMatrix;
  can: (module: AdminModuleId, action: PermissionAction) => boolean;
  loginWithSupabase: (email: string, password: string) => Promise<{ error: string | null }>;
  requestWhatsAppOtp: (
    identifier: string
  ) => Promise<{ error: string | null; message?: string; cooldownSeconds?: number }>;
  verifyWhatsAppOtp: (identifier: string, code: string) => Promise<{ error: string | null }>;
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
  clearPasswordRecovery: () => void;
  clearSessionExpiredMessage: () => void;
  logout: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | undefined>(undefined);

const SESSION_EXPIRED_NOTICE =
  'Sua sessão expirou após 1 hora fora do painel. Faça login novamente com seu e-mail e senha.';
const ACTIVE_HEARTBEAT_INTERVAL_MS = 60 * 1000;
const ACTIVITY_THROTTLE_MS = 30 * 1000;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const ADMIN_UNAUTHORIZED_EVENT = 'martins:admin-unauthorized';

function parseValidRole(raw: unknown): AdminRole | null {
  if (raw === 'owner' || raw === 'manager' || raw === 'attendant' || raw === 'kitchen') {
    return raw;
  }
  return null;
}

async function signOutSupabaseSafely(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  try {
    await client.auth.signOut();
  } catch {
    await client.auth.signOut({ scope: 'local' }).catch(() => {});
  }
}

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(null);
  const freshLoginInProgressRef = useRef(false);
  const permissionMatrix: RolePermissionMatrix = DEFAULT_PERMISSION_MATRIX;

  const supabaseAuthReady = isSupabaseConfigured();

  const expireSessionByTimeout = useCallback(async (showNotice = true) => {
    clearAdminLastActiveAt();
    await signOutSupabaseSafely();
    setIsPasswordRecovery(false);
    setUser(null);
    if (showNotice) {
      setSessionExpiredMessage(SESSION_EXPIRED_NOTICE);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const client = getSupabaseClient();

    function applySessionUser(sessionUser: {
      id: string;
      email?: string;
      phone?: string;
      app_metadata?: Record<string, unknown>;
      last_sign_in_at?: string;
      created_at?: string;
    }): boolean {
      const role = parseValidRole(sessionUser.app_metadata?.role);
      if (!role) return false;

      const displayName =
        (typeof sessionUser.app_metadata?.display_name === 'string' &&
          sessionUser.app_metadata.display_name.trim()) ||
        sessionUser.email?.split('@')[0] ||
        'Administrador';

      setUser({
        id: sessionUser.id,
        name: displayName,
        email: sessionUser.email ?? '',
        phone: sessionUser.phone ?? '',
        role,
        active: true,
        avatarInitials: getInitials(displayName),
        authMode: 'supabase',
        lastLoginAt: sessionUser.last_sign_in_at ?? new Date().toISOString(),
        createdAt: sessionUser.created_at ?? new Date().toISOString(),
      });
      return true;
    }

    async function bootstrap() {
      try {
        if (client) {
          const { data } = await client.auth.getSession();
          if (active && data.session?.access_token) {
            // Se passou >= 1 hora fora do painel (ou não há carimbo válido), revoga a sessão
            if (!freshLoginInProgressRef.current && hasAdminSessionTimedOut()) {
              await expireSessionByTimeout(true);
              return;
            }

            // Valida a sessão diretamente no servidor Supabase Auth (não confia apenas no cache local)
            const { data: userRes, error: userErr } = await client.auth.getUser();
            const verifiedUser = !userErr ? userRes.user : null;
            if (active && verifiedUser) {
              const valid = applySessionUser(verifiedUser);
              if (valid) {
                touchAdminLastActiveAt();
              } else {
                clearAdminLastActiveAt();
                await signOutSupabaseSafely();
                setUser(null);
              }
            } else if (active) {
              clearAdminLastActiveAt();
              await signOutSupabaseSafely();
              setUser(null);
            }
          }
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void bootstrap();

    if (!client) {
      return () => {
        active = false;
      };
    }

    const { data: subscription } = client.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (event === 'PASSWORD_RECOVERY') {
        touchAdminLastActiveAt();
        setSessionExpiredMessage(null);
        setIsPasswordRecovery(true);
      }

      if (event === 'SIGNED_OUT' || !session?.user) {
        setUser(null);
        return;
      }

      // Garante que uma sessão restaurada/renovada em background não burle o timeout de 1 hora
      if (
        event !== 'PASSWORD_RECOVERY' &&
        !freshLoginInProgressRef.current &&
        hasAdminSessionTimedOut()
      ) {
        void expireSessionByTimeout(true);
        return;
      }

      const valid = applySessionUser(session.user);
      if (valid) {
        if (freshLoginInProgressRef.current) {
          touchAdminLastActiveAt();
          setSessionExpiredMessage(null);
        }
      } else {
        clearAdminLastActiveAt();
        void signOutSupabaseSafely();
        setUser(null);
      }
    });

    const handleUnauthorized = () => {
      if (!active) return;
      clearAdminLastActiveAt();
      void signOutSupabaseSafely();
      setIsPasswordRecovery(false);
      setUser(null);
    };
    window.addEventListener(ADMIN_UNAUTHORIZED_EVENT, handleUnauthorized);

    return () => {
      active = false;
      window.removeEventListener(ADMIN_UNAUTHORIZED_EVENT, handleUnauthorized);
      subscription.subscription.unsubscribe();
    };
  }, [expireSessionByTimeout]);

  // Monitora presença no painel: congela o carimbo ao sair/fechar e exige login se voltar após >= 1 hora
  useEffect(() => {
    if (!user) return;

    let lastTouchMs = Date.now();
    touchAdminLastActiveAt(lastTouchMs);

    const touchIfVisible = (force = false) => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      // Protege contra suspensão do SO / congelamento de aba no celular: nunca renova se já passou >= 1h
      if (hasAdminSessionTimedOut(now)) {
        void expireSessionByTimeout(true);
        return;
      }
      if (force || now - lastTouchMs >= ACTIVITY_THROTTLE_MS) {
        lastTouchMs = now;
        touchAdminLastActiveAt(now);
      }
    };

    const verifyNotExpiredOrTouch = () => {
      const now = Date.now();
      if (hasAdminSessionTimedOut(now)) {
        void expireSessionByTimeout(true);
        return;
      }
      lastTouchMs = now;
      touchAdminLastActiveAt(now);
    };

    const handleActivity = () => {
      touchIfVisible(false);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        // Registra o instante exato em que o usuário saiu/minimizou o painel
        const now = Date.now();
        lastTouchMs = now;
        touchAdminLastActiveAt(now);
        return;
      }
      // Ao voltar ao painel, verifica se ficou ausente por 1 hora ou mais
      verifyNotExpiredOrTouch();
    };

    const handleFocus = () => {
      if (document.visibilityState === 'visible') {
        verifyNotExpiredOrTouch();
      }
    };

    const handlePageHide = () => {
      // Registra o instante exato em que a aba/navegador foi fechado
      touchAdminLastActiveAt(Date.now());
    };

    const handleStorageSync = (event: StorageEvent) => {
      if (event.key === ADMIN_LAST_ACTIVE_STORAGE_KEY && event.newValue === null) {
        setUser(null);
      }
    };

    const heartbeatId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        verifyNotExpiredOrTouch();
      }
    }, ACTIVE_HEARTBEAT_INTERVAL_MS);

    window.addEventListener('pointerdown', handleActivity, { passive: true });
    window.addEventListener('keydown', handleActivity, { passive: true });
    window.addEventListener('touchstart', handleActivity, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    window.addEventListener('storage', handleStorageSync);

    return () => {
      window.clearInterval(heartbeatId);
      window.removeEventListener('pointerdown', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      window.removeEventListener('touchstart', handleActivity);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      window.removeEventListener('storage', handleStorageSync);
    };
  }, [user, expireSessionByTimeout]);

  const loginWithSupabase = useCallback(async (email: string, password: string) => {
    const client = getSupabaseClient();
    if (!client) {
      return {
        error: 'O acesso administrativo está temporariamente indisponível. Tente novamente.',
      };
    }

    freshLoginInProgressRef.current = true;
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes('invalid login credentials')) {
          return { error: 'E-mail ou senha incorretos. Confira seus dados e tente novamente.' };
        }
        if (msg.includes('banned') || msg.includes('disabled')) {
          return { error: 'Este acesso foi desativado. Fale com o proprietário da lanchonete.' };
        }
        return { error: 'Não foi possível entrar agora. Verifique sua conexão e tente novamente.' };
      }

      const role = parseValidRole(data.user?.app_metadata?.role);
      if (!role) {
        clearAdminLastActiveAt();
        await signOutSupabaseSafely();
        return {
          error: 'Esta conta não tem permissão para acessar o painel da Lanchonete Martins.',
        };
      }

      touchAdminLastActiveAt();
      setSessionExpiredMessage(null);
      setIsPasswordRecovery(false);
      return { error: null };
    } finally {
      freshLoginInProgressRef.current = false;
    }
  }, []);

  const requestWhatsAppOtp = useCallback(async (identifier: string) => {
    const res = await requestWhatsAppLoginCode(identifier);
    if (!res.ok) {
      return {
        error: res.error || 'Não foi possível enviar o código no WhatsApp agora.',
        cooldownSeconds: res.cooldownSeconds,
      };
    }
    return {
      error: null,
      message: res.message,
      cooldownSeconds: res.cooldownSeconds ?? 45,
    };
  }, []);

  const verifyWhatsAppOtp = useCallback(async (identifier: string, code: string) => {
    const client = getSupabaseClient();
    if (!client) {
      return {
        error: 'O acesso administrativo está temporariamente indisponível. Tente novamente.',
      };
    }

    const res = await verifyWhatsAppLoginCode(identifier, code);
    if (!res.ok || !res.tokenHash) {
      return {
        error: res.error || 'Código inválido ou expirado. Confira os 6 dígitos e tente novamente.',
      };
    }

    freshLoginInProgressRef.current = true;
    try {
      const { data, error } = await client.auth.verifyOtp({
        token_hash: res.tokenHash,
        type: 'magiclink',
      });

      if (error || !data?.user) {
        return {
          error: 'Não foi possível validar sua sessão agora. Solicite um novo código e tente novamente.',
        };
      }

      const role = parseValidRole(data.user.app_metadata?.role);
      if (!role) {
        clearAdminLastActiveAt();
        await signOutSupabaseSafely();
        return {
          error: 'Esta conta não tem permissão para acessar o painel da Lanchonete Martins.',
        };
      }

      touchAdminLastActiveAt();
      setSessionExpiredMessage(null);
      setIsPasswordRecovery(false);
      return { error: null };
    } finally {
      freshLoginInProgressRef.current = false;
    }
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const client = getSupabaseClient();
    if (!client) {
      return { error: 'O serviço de recuperação está indisponível no momento.' };
    }

    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      return { error: 'Informe um endereço de e-mail válido.' };
    }

    const redirectTo = `${window.location.origin}/admin/login?recuperar=1`;
    const { error } = await client.auth.resetPasswordForEmail(trimmed, { redirectTo });
    if (error) {
      return {
        error: 'Não foi possível enviar o e-mail de recuperação agora. Aguarde alguns instantes e tente novamente.',
      };
    }
    return { error: null };
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    const client = getSupabaseClient();
    if (!client) {
      return { error: 'Não foi possível atualizar a senha neste momento.' };
    }
    if (newPassword.length < 8) {
      return { error: 'A nova senha precisa ter pelo menos 8 caracteres.' };
    }

    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) {
      return {
        error: 'Não foi possível salvar a nova senha. Solicite um novo link de recuperação.',
      };
    }

    touchAdminLastActiveAt();
    setSessionExpiredMessage(null);
    setIsPasswordRecovery(false);
    return { error: null };
  }, []);

  const clearPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false);
  }, []);

  const clearSessionExpiredMessage = useCallback(() => {
    setSessionExpiredMessage(null);
  }, []);

  const logout = useCallback(async () => {
    clearAdminLastActiveAt();
    await signOutSupabaseSafely();
    setSessionExpiredMessage(null);
    setIsPasswordRecovery(false);
    setUser(null);
  }, []);

  const can = useCallback(
    (module: AdminModuleId, action: PermissionAction) => {
      if (!user) return false;
      return hasPermission(user.role, module, action, permissionMatrix);
    },
    [user, permissionMatrix]
  );

  const value = useMemo<AdminAuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      isPasswordRecovery,
      sessionExpiredMessage,
      supabaseAuthReady,
      permissionMatrix,
      can,
      loginWithSupabase,
      requestWhatsAppOtp,
      verifyWhatsAppOtp,
      requestPasswordReset,
      updatePassword,
      clearPasswordRecovery,
      clearSessionExpiredMessage,
      logout,
    }),
    [
      user,
      isLoading,
      isPasswordRecovery,
      sessionExpiredMessage,
      supabaseAuthReady,
      permissionMatrix,
      can,
      loginWithSupabase,
      requestWhatsAppOtp,
      verifyWhatsAppOtp,
      requestPasswordReset,
      updatePassword,
      clearPasswordRecovery,
      clearSessionExpiredMessage,
      logout,
    ]
  );

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth deve ser utilizado dentro de AdminAuthProvider.');
  }
  return ctx;
}
