/**
 * Resolve a URL de uma Supabase Edge Function a partir de variável explícita
 * ou derivando de `VITE_SUPABASE_URL`. Nunca usa URL hardcoded de produção
 * como fallback silencioso (fail-closed em ambientes sem `.env`).
 */
function sanitizeFunctionBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const isLocalDev =
      Boolean(import.meta.env?.DEV) &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol !== 'https:' && !isLocalDev) {
      return '';
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function resolveEdgeFunctionUrl(
  explicitUrl: string | undefined,
  functionSlug: string
): string {
  const direct = explicitUrl ? sanitizeFunctionBaseUrl(explicitUrl) : '';
  if (direct) return direct;

  const supabaseBase = (import.meta.env?.VITE_SUPABASE_URL as string | undefined)?.trim();
  const safeBase = supabaseBase ? sanitizeFunctionBaseUrl(supabaseBase) : '';
  if (safeBase) {
    return `${safeBase}/functions/v1/${encodeURIComponent(functionSlug)}`;
  }

  return '';
}

export function assertEdgeFunctionUrl(url: string, label: string): string {
  if (!url) {
    throw new Error(
      `Configuração de ambiente ausente ou inválida (${label}). Defina VITE_SUPABASE_URL com HTTPS no ambiente.`
    );
  }
  return url;
}
