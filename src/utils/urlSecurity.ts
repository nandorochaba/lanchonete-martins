/**
 * Validadores centralizados de URLs externas, UUIDs e tokens recebidos por
 * query string, localStorage ou respostas de APIs/gateways.
 *
 * Previne Open Redirect, injeção de protocolo (javascript:/data:) e
 * envenenamento de links de comprovante/checkout/convite.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_GATEWAY_TOKEN_RE = /^[A-Za-z0-9._:-]{1,128}$/;
const SAFE_EMAIL_RE = /^[^\s@?&#/\\]+@[^\s@?&#/\\]+\.[^\s@?&#/\\]{2,}$/;

export const INFINITEPAY_ALLOWED_HOSTS = ['infinitepay.io'] as const;
export const WHATSAPP_ALLOWED_HOSTS = ['wa.me', 'api.whatsapp.com'] as const;
export const WHATSAPP_INVITE_ALLOWED_HOSTS = ['chat.whatsapp.com'] as const;

export function isValidUuid(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return UUID_RE.test(raw.trim());
}

export function sanitizeGatewayToken(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || !SAFE_GATEWAY_TOKEN_RE.test(trimmed)) return null;
  return trimmed;
}

export function isSafeEmail(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  return trimmed.length <= 160 && SAFE_EMAIL_RE.test(trimmed);
}

function hostMatchesAllowlist(hostname: string, allowedHosts: readonly string[]): boolean {
  const lower = hostname.toLowerCase();
  return allowedHosts.some((allowed) => {
    const clean = allowed.toLowerCase();
    return lower === clean || lower.endsWith(`.${clean}`);
  });
}

/**
 * Valida uma URL externa exigindo protocolo `https:` e, quando informado,
 * correspondência estrita contra uma lista de domínios permitidos.
 */
export function sanitizeExternalUrl(
  raw: string | null | undefined,
  allowedHosts?: readonly string[]
): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (allowedHosts && allowedHosts.length > 0 && !hostMatchesAllowlist(parsed.hostname, allowedHosts)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeInfinitePayUrl(raw: string | null | undefined): string | null {
  return sanitizeExternalUrl(raw, INFINITEPAY_ALLOWED_HOSTS);
}

export function sanitizeWhatsAppUrl(raw: string | null | undefined): string | null {
  return sanitizeExternalUrl(raw, WHATSAPP_ALLOWED_HOSTS);
}

export function sanitizeWhatsAppInviteUrl(raw: string | null | undefined): string | null {
  return sanitizeExternalUrl(raw, WHATSAPP_INVITE_ALLOWED_HOSTS);
}
