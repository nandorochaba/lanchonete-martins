import { AlertTriangle, X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';

interface AdminModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: ReactNode;
  footer?: ReactNode;
}

const SIZE_MAP = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-3xl',
  xl: 'max-w-5xl',
};

export function AdminModal({
  open,
  onClose,
  title,
  subtitle,
  size = 'md',
  children,
  footer,
}: AdminModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`animate-scale-in flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-2xl border border-[#2A2A2A] bg-[#141414] shadow-2xl shadow-black/80 ${SIZE_MAP[size]}`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#242424] px-5 py-4">
          <div>
            <h2 id="admin-modal-title" className="font-display text-lg font-bold text-white">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#A5A5A5]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="rounded-lg p-1.5 text-[#A5A5A5] transition hover:bg-[#222222] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div className="flex items-center justify-end gap-2.5 border-t border-[#242424] bg-[#111111] px-5 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

interface AdminDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AdminDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: AdminDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs animate-fade-in"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-slide-in-right flex h-full w-full max-w-xl flex-col border-l border-[#262626] bg-[#121212] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#242424] px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#A5A5A5]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel lateral"
            className="rounded-lg p-1.5 text-[#A5A5A5] transition hover:bg-[#222] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div className="border-t border-[#242424] bg-[#0F0F0F] px-5 py-3.5">{footer}</div>
        )}
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'warning' | 'danger' | 'primary';
  children?: ReactNode;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  variant = 'warning',
  children,
}: ConfirmDialogProps) {
  const btnStyle =
    variant === 'danger'
      ? 'bg-[#EF4444] text-white hover:bg-red-600'
      : 'bg-[#FFC800] text-[#080808] hover:bg-[#F4B900]';

  return (
    <AdminModal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#2E2E2E] bg-[#1A1A1A] px-4 py-2 text-sm font-medium text-[#D4D4D4] transition hover:bg-[#242424] hover:text-white"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className={`rounded-xl px-4 py-2 text-sm font-bold transition ${btnStyle}`}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            variant === 'danger'
              ? 'bg-[#EF4444]/15 text-[#EF4444]'
              : 'bg-[#FFC800]/15 text-[#FFC800]'
          }`}
        >
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div className="space-y-2">
          <p className="text-sm leading-relaxed text-[#D4D4D4]">{description}</p>
          {children}
        </div>
      </div>
    </AdminModal>
  );
}
