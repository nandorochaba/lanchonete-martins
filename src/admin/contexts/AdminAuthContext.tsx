import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { getSupabaseClient, isSupabaseConfigured } from '../services/supabaseClient';
import type { AdminModuleId, AdminRole, AdminUser, PermissionAction } from '../types';
import {
  DEFAULT_PERMISSION_MATRIX,
  hasPermission,
  type RolePermissionMatrix,
} from '../utils/permissions';

interface AdminAuthContextValue {
  user: AdminUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isPasswordRecovery: boolean;
  supabaseAuthReady: boolean;
  permissionMatrix: RolePermissionMatrix;
  can: (module: AdminModuleId, action: PermissionAction) => boolean;
  loginWithSupabase: (email: string, password: string) => Promise<{ error: string | null }>;
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
  clearPasswordRecovery: () => void;
  updateRolePermission: (
    role: AdminRole,
    module: AdminModuleId,
    action: PermissionAction,
    enabled: boolean
  ) => void;
  logout: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | undefined>(undefined);

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function parseValidRole(raw: unknown): AdminRole | null {
  if (raw === 'owner' || raw === 'manager' || raw === 'attendant' || raw === 'kitchen') {
    return raw;
  }
  return null;
}

function detectRecoveryFromUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const search = new URLSearchParams(window.location.search);
  const hash = window.location.hash.toLowerCase();
  return search.get('recuperar') === '1' || hash.includes('type=recovery');
}

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(() =>
    detectRecoveryFromUrl()
  );
  const [permissionMatrix, setPermissionMatrix] = useState<RolePermissionMatrix>(() =>
    structuredClone(DEFAULT_PERMISSION_MATRIX)
  );

  const supabaseAuthReady = isSupabaseConfigured();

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
          const sessionUser = data.session?.user;
          if (active && sessionUser) {
            const valid = applySessionUser(sessionUser);
            if (!valid) {
              await client.auth.signOut().catch(() => {});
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
        setIsPasswordRecovery(true);
      }

      if (event === 'SIGNED_OUT' || !session?.user) {
        setUser(null);
        return;
      }

      const valid = applySessionUser(session.user);
      if (!valid) {
        void client.auth.signOut().catch(() => {});
        setUser(null);
      }
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const loginWithSupabase = useCallback(async (email: string, password: string) => {
    const client = getSupabaseClient();
    if (!client) {
      return {
        error: 'O acesso administrativo está temporariamente indisponível. Tente novamente.',
      };
    }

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
      await client.auth.signOut().catch(() => {});
      return {
        error: 'Esta conta não tem permissão para acessar o painel da Lanchonete Martins.',
      };
    }

    setIsPasswordRecovery(false);
    return { error: null };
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

    setIsPasswordRecovery(false);
    return { error: null };
  }, []);

  const clearPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false);
  }, []);

  const updateRolePermission = useCallback(
    (role: AdminRole, module: AdminModuleId, action: PermissionAction, enabled: boolean) => {
      if (role === 'owner') return;
      setPermissionMatrix((prev) => {
        const current = new Set(prev[role][module] ?? []);
        if (enabled) current.add(action);
        else current.delete(action);
        return {
          ...prev,
          [role]: {
            ...prev[role],
            [module]: Array.from(current),
          },
        };
      });
    },
    []
  );

  const logout = useCallback(async () => {
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut().catch(() => {});
    }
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
      supabaseAuthReady,
      permissionMatrix,
      can,
      loginWithSupabase,
      requestPasswordReset,
      updatePassword,
      clearPasswordRecovery,
      updateRolePermission,
      logout,
    }),
    [
      user,
      isLoading,
      isPasswordRecovery,
      supabaseAuthReady,
      permissionMatrix,
      can,
      loginWithSupabase,
      requestPasswordReset,
      updatePassword,
      clearPasswordRecovery,
      updateRolePermission,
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
