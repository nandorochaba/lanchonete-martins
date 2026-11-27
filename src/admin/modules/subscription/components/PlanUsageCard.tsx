import {
  BarChart2,
  Cpu,
  Database,
  MessageSquare,
  Users,
} from 'lucide-react';
import type { UsageAlertLevel, UsageMetricItem } from '../schemas/subscriptionSchema';
import { evaluateUsageMetric, formatUsageSummary } from '../utils/billingUtils';

interface PlanUsageCardProps {
  metrics: UsageMetricItem[];
  isLoading?: boolean;
}

const BAR_COLORS: Record<UsageAlertLevel, string> = {
  normal: 'bg-[#FFC800]',
  attention: 'bg-amber-400',
  warning: 'bg-orange-500',
  critical: 'bg-[#EF4444]',
  limit_reached: 'bg-[#EF4444]',
};

const ALERT_BADGE_CLASSES: Record<Exclude<UsageAlertLevel, 'normal'>, string> = {
  attention: 'bg-amber-500/15 text-amber-300 border border-amber-500/35',
  warning: 'bg-orange-500/15 text-orange-300 border border-orange-500/35',
  critical: 'bg-[#EF4444]/15 text-[#FCA5A5] border border-[#EF4444]/40',
  limit_reached: 'bg-[#EF4444]/25 text-white border border-[#EF4444]/60',
};

function getMetricIcon(resourceType: string) {
  if (resourceType === 'storage_bytes') return Database;
  if (resourceType === 'whatsapp_messages') return MessageSquare;
  if (resourceType === 'team_seats') return Users;
  return Cpu;
}

export function PlanUsageCard({ metrics, isLoading = false }: PlanUsageCardProps) {
  return (
    <section
      aria-label="Uso do plano"
      className="flex flex-col justify-between rounded-2xl border border-[#262626] bg-[#161616] p-5 shadow-lg shadow-black/30"
    >
      <div>
        {/* Cabeçalho */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart2 className="h-5 w-5 shrink-0 text-[#FFC800]" />
            <h3 className="font-display text-base font-extrabold text-white">Uso do Plano</h3>
          </div>
          <span className="rounded-full bg-[#FFC800] px-3 py-1 text-[11px] font-extrabold text-[#080808]">
            Uso atual
          </span>
        </div>

        {/* Lista de recursos consumidos */}
        {isLoading && metrics.length === 0 ? (
          <div className="mt-5 space-y-5">
            <div className="skeleton-shimmer h-12 rounded-xl" />
            <div className="skeleton-shimmer h-12 rounded-xl" />
          </div>
        ) : metrics.length === 0 ? (
          <p className="mt-5 text-xs text-[#8E8E8E]">
            Nenhuma métrica de consumo disponível no momento.
          </p>
        ) : (
          <div className="mt-5 space-y-5">
            {metrics.map((metric) => {
              const Icon = getMetricIcon(metric.resourceType);
              const evalInfo = evaluateUsageMetric(metric);
              // Garante visibilidade mínima da barrinha quando > 0% mas muito baixo (ex.: 2%)
              const visualWidth =
                metric.currentUsage > 0 ? Math.max(4, evalInfo.clampedPercent) : 0;

              return (
                <div key={metric.id} className="space-y-2">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FFC800]/12 text-[#FFC800]">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-xs font-medium text-[#B5B5B5]">{metric.label}</span>
                        {evalInfo.level !== 'normal' && evalInfo.alertLabel && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${ALERT_BADGE_CLASSES[evalInfo.level]}`}
                          >
                            {evalInfo.alertLabel}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-sm font-extrabold tabular-nums text-white">
                        {formatUsageSummary(metric)}
                      </p>
                    </div>
                  </div>

                  {/* Barra de progresso + percentual */}
                  <div className="flex items-center gap-3 pl-11">
                    <div
                      role="progressbar"
                      aria-label={`${metric.label}: ${evalInfo.percent}%`}
                      aria-valuenow={evalInfo.percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-2 flex-1 overflow-hidden rounded-full bg-[#2A2A2A]"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-500 ease-out ${BAR_COLORS[evalInfo.level]}`}
                        style={{ width: `${visualWidth}%` }}
                      />
                    </div>
                    <span className="w-9 text-right text-xs font-bold tabular-nums text-[#D4D4D4]">
                      {evalInfo.percent}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
