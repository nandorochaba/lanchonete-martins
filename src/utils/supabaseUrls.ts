/**
 * Resolve a URL de uma Supabase Edge Function a partir de variável explícita
 * ou derivando de `VITE_SUPABASE_URL`. Nunca usa URL hardcoded de produção
 * como fallback silencioso (fail-closed em ambientes sem `.env`).
 */
export function resolveEdgeFunctionUrl(
  explicitUrl: string | undefined,
  functionSlug: string
): string {
  const direct = explicitUrl?.trim();
  if (direct) return direct.replace(/\/+$/, '');

  const supabaseBase = (import.meta.env?.VITE_SUPABASE_URL as string | undefined)?.trim();
  if (supabaseBase) {
    return `${supabaseBase.replace(/\/+$/, '')}/functions/v1/${functionSlug}`;
  }

  return '';
}

export function assertEdgeFunctionUrl(url: string, label: string): string {
  if (!url) {
    throw new Error(
      `Configuração de ambiente ausente (${label}). Defina VITE_SUPABASE_URL no ambiente.`
    );
  }
  return url;
}
