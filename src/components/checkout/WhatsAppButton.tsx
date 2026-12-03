import { CheckCircle2, MessageCircle, Loader2 } from 'lucide-react';

interface WhatsAppButtonProps {
  label: string;
  onClick?: () => void;
  href?: string;
  icon?: 'whatsapp' | 'check';
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  className?: string;
}

export function WhatsAppButton({
  label,
  onClick,
  href,
  icon = 'whatsapp',
  disabled = false,
  loading = false,
  fullWidth = true,
  className = '',
}: WhatsAppButtonProps) {
  const isDisabled = disabled || loading;
  const Icon = icon === 'check' ? CheckCircle2 : MessageCircle;
  const baseClasses = `inline-flex h-12 items-center justify-center gap-2.5 rounded-xl bg-[#FFC400] px-5 text-sm font-extrabold text-[#090909] shadow-lg shadow-[#FFC400]/20 transition hover:bg-[#E5A900] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 sm:text-base ${
    fullWidth ? 'w-full' : ''
  } ${className}`;

  if (href && !isDisabled) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onClick}
        className={baseClasses}
      >
        <Icon className="h-5 w-5 stroke-[2.2]" />
        <span>{label}</span>
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isDisabled}
      className={baseClasses}
    >
      {loading ? (
        <Loader2 className="h-5 w-5 animate-spin stroke-[2.4]" />
      ) : (
        <Icon className="h-5 w-5 stroke-[2.2]" />
      )}
      <span>{label}</span>
    </button>
  );
}
