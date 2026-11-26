import { AlertTriangle, Database, Inbox, RefreshCw, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';

export function AdminEmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#2C2C2C] bg-[#141414]/60 px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#282828] bg-[#1B1B1B] text-[#FFC800]">
        {icon ?? <Inbox className="h-6 w-6" />}
      </div>
      <h3 className="font-display text-base font-bold text-white">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[#A5A5A5]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function AdminIntegrationBanner({
  title,
  description,
  onSwitchDemo,
  isDemo,
}: {
  title: string;
  description: string;
  onSwitchDemo?: () => void;
  isDemo: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[#FFC800]/25 bg-[#FFC800]/[0.06] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC800]" />
        <div>
          <p className="text-xs font-bold text-[#FFC800]">{title}</p>
          <p className="mt-0.5 text-xs text-[#CFCFCF]">{description}</p>
        </div>
      </div>
      {!isDemo && onSwitchDemo && (
        <button
          type="button"
          onClick={onSwitchDemo}
          className="shrink-0 rounded-xl border border-[#FFC800]/40 bg-[#FFC800]/15 px-3 py-1.5 text-xs font-semibold text-[#FFC800] transition hover:bg-[#FFC800] hover:text-[#080808]"
        >
          Testar com dados de exemplo
        </button>
      )}
    </div>
  );
}

export function AdminConnectionError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-6 py-8 text-center">
      <WifiOff className="mb-2 h-8 w-8 text-[#F87171]" />
      <h3 className="font-display text-sm font-bold text-white">Sem conexão no momento</h3>
      <p className="mt-1 max-w-md text-xs text-red-200/80">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#FFC800] px-4 py-2 text-xs font-bold text-[#080808] transition hover:bg-[#F4B900]"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        Tentar novamente
      </button>
    </div>
  );
}

export function AdminSkeletonCards({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-32 rounded-2xl border border-[#242424] bg-[#161616] p-4"
        >
          <div className="skeleton-shimmer h-4 w-24 rounded-md" />
          <div className="skeleton-shimmer mt-4 h-8 w-32 rounded-md" />
          <div className="skeleton-shimmer mt-3 h-3 w-20 rounded-md" />
        </div>
      ))}
    </div>
  );
}

export function AdminPermissionDenied({ moduleName }: { moduleName: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-[#262626] bg-[#161616] px-6 py-16 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EF4444]/15 text-[#EF4444]">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h2 className="font-display text-lg font-bold text-white">Acesso restrito</h2>
      <p className="mt-1 max-w-md text-sm text-[#A5A5A5]">
        Seu perfil de acesso não tem permissão para abrir a área de <strong>{moduleName}</strong>.
        Caso precise, solicite liberação ao proprietário.
      </p>
    </div>
  );
}
