const OPERATIONAL_TZ = 'America/Sao_Paulo';

export function getOperationalClock(now = new Date()): {
  time: string;
  date: string;
  dateIso: string;
  weekday: number;
  greeting: string;
} {
  const time = new Intl.DateTimeFormat('pt-BR', {
    timeZone: OPERATIONAL_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);

  const date = new Intl.DateTimeFormat('pt-BR', {
    timeZone: OPERATIONAL_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(now);

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: OPERATIONAL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const dateIso = `${get('year')}-${get('month')}-${get('day')}`;
  const hour = Number(get('hour')) || 0;

  let greeting = 'Boa noite';
  if (hour >= 5 && hour < 12) greeting = 'Bom dia';
  else if (hour >= 12 && hour < 18) greeting = 'Boa tarde';

  const weekdayName = new Intl.DateTimeFormat('en-US', {
    timeZone: OPERATIONAL_TZ,
    weekday: 'short',
  }).format(now);
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  return {
    time,
    date,
    dateIso,
    weekday: weekdayMap[weekdayName] ?? now.getDay(),
    greeting,
  };
}

export function formatTimeBR(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: OPERATIONAL_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
}

export function formatDateBR(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--/--/----';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: OPERATIONAL_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatDateTimeBR(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: OPERATIONAL_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
}

export function getElapsedMinutes(iso: string, nowMs = Date.now()): number {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 0;
  return Math.max(0, Math.floor((nowMs - ts) / 60_000));
}

export function formatElapsedTimer(iso: string, nowMs = Date.now()): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '00:00';
  const totalSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatPhoneBR(raw: string | null | undefined): string {
  if (!raw) return '—';
  const digits = raw.replace(/\D/g, '');
  const local = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return raw;
}

export function maskPhoneLGPD(raw: string | null | undefined): string {
  const formatted = formatPhoneBR(raw);
  if (formatted === '—') return formatted;
  return formatted.replace(/(\(\d{2}\)\s)\d{4,5}(-\d{4})/, '$1•••••$2');
}
