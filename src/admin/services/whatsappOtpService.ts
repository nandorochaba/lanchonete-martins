import { assertEdgeFunctionUrl, resolveEdgeFunctionUrl } from '../../utils/supabaseUrls';

const AUTH_OTP_BASE_URL = resolveEdgeFunctionUrl(
  import.meta.env.VITE_AUTH_OTP_URL as string | undefined,
  'martins-auth-otp'
);

export interface OtpRequestResponse {
  ok: boolean;
  cooldownSeconds?: number;
  message?: string;
  error?: string;
}

export interface OtpVerifyResponse {
  ok: boolean;
  tokenHash?: string;
  email?: string;
  remainingAttempts?: number;
  error?: string;
}

async function postOtpJson<T>(
  path: string,
  payload: Record<string, unknown>
): Promise<{ status: number; data: T | null; networkError: string | null }> {
  let baseUrl: string;
  try {
    baseUrl = assertEdgeFunctionUrl(AUTH_OTP_BASE_URL, 'martins-auth-otp');
  } catch {
    return {
      status: 0,
      data: null,
      networkError: 'O login por WhatsApp está temporariamente indisponível.',
    };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 18_000);
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const parsed = (await res.json().catch(() => null)) as T | null;
    return { status: res.status, data: parsed, networkError: null };
  } catch {
    return {
      status: 0,
      data: null,
      networkError: 'Não foi possível conectar ao servidor. Verifique sua internet e tente novamente.',
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function requestWhatsAppLoginCode(identifier: string): Promise<OtpRequestResponse> {
  const cleaned = identifier.trim();
  if (!cleaned) {
    return { ok: false, error: 'Informe seu número de WhatsApp ou e-mail cadastrado.' };
  }

  const { status, data, networkError } = await postOtpJson<{
    ok?: boolean;
    cooldown_seconds?: number;
    message?: string;
    error?: string;
  }>('/request', { identifier: cleaned });

  if (networkError) return { ok: false, error: networkError };

  if (status >= 400 || !data?.ok) {
    return {
      ok: false,
      cooldownSeconds: data?.cooldown_seconds,
      error: data?.error || 'Não foi possível enviar o código agora. Tente novamente em instantes.',
    };
  }

  return {
    ok: true,
    cooldownSeconds: data.cooldown_seconds ?? 45,
    message:
      data.message ||
      'Se este WhatsApp ou e-mail estiver autorizado na equipe, enviamos um código de 6 dígitos no WhatsApp.',
  };
}

export async function verifyWhatsAppLoginCode(
  identifier: string,
  code: string
): Promise<OtpVerifyResponse> {
  const cleanedId = identifier.trim();
  const digits = code.replace(/\D/g, '');
  if (!cleanedId) {
    return { ok: false, error: 'Informe seu WhatsApp ou e-mail.' };
  }
  if (digits.length !== 6) {
    return { ok: false, error: 'Digite o código completo de 6 dígitos enviado no WhatsApp.' };
  }

  const { status, data, networkError } = await postOtpJson<{
    ok?: boolean;
    token_hash?: string;
    email?: string;
    remaining_attempts?: number;
    error?: string;
  }>('/verify', { identifier: cleanedId, code: digits });

  if (networkError) return { ok: false, error: networkError };

  if (status >= 400 || !data?.ok || !data.token_hash) {
    return {
      ok: false,
      remainingAttempts: data?.remaining_attempts,
      error: data?.error || 'Código inválido ou expirado. Confira os 6 dígitos ou peça um novo código.',
    };
  }

  return {
    ok: true,
    tokenHash: data.token_hash,
    email: data.email,
  };
}
