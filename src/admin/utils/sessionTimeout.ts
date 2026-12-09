/**
 * Controle de expiração de sessão administrativa após período ausente do painel.
 *
 * Regra de negócio: se o usuário fechar o painel (ou deixá-lo fora de foco/segundo
 * plano) e não retornar em até 1 hora, a sessão é encerrada e exige novo login.
 */

export const ADMIN_SESSION_AWAY_TIMEOUT_MS = 60 * 60 * 1000; // 1 hora
export const ADMIN_LAST_ACTIVE_STORAGE_KEY = 'martins:admin:last_active_at';
const MAX_CLOCK_SKEW_FUTURE_MS = 5 * 60 * 1000;

/**
 * Avalia de forma pura (fail-closed) se o carimbo de última atividade expirou.
 */
export function isAdminLastActiveExpired(
  rawValue: string | null | undefined,
  nowMs: number = Date.now(),
  timeoutMs: number = ADMIN_SESSION_AWAY_TIMEOUT_MS
): boolean {
  if (!rawValue) return true;
  const lastActiveMs = Number(rawValue);
  if (!Number.isFinite(lastActiveMs) || lastActiveMs <= 0) return true;
  if (lastActiveMs > nowMs + MAX_CLOCK_SKEW_FUTURE_MS) return true;
  return nowMs - lastActiveMs >= timeoutMs;
}

export function readAdminLastActiveRaw(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(ADMIN_LAST_ACTIVE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function touchAdminLastActiveAt(nowMs: number = Date.now()): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ADMIN_LAST_ACTIVE_STORAGE_KEY, String(nowMs));
  } catch {
    // Storage indisponível (ex.: aba privada restrita)
  }
}

export function clearAdminLastActiveAt(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ADMIN_LAST_ACTIVE_STORAGE_KEY);
  } catch {
    // Ignora falha de limpeza
  }
}

export function hasAdminSessionTimedOut(
  nowMs: number = Date.now(),
  timeoutMs: number = ADMIN_SESSION_AWAY_TIMEOUT_MS
): boolean {
  return isAdminLastActiveExpired(readAdminLastActiveRaw(), nowMs, timeoutMs);
}
