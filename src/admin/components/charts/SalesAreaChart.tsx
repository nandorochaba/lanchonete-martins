import { useId, useMemo, useState } from 'react';
import { formatBRL } from '../../../utils/currency';
import type { SalesSeriesPoint } from '../../types';

interface SalesAreaChartProps {
  data: SalesSeriesPoint[];
  height?: number;
}

export function SalesAreaChart({ data, height = 240 }: SalesAreaChartProps) {
  const gradId = useId();
  const glowId = useId();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const viewWidth = 760;
  const viewHeight = height;
  const padLeft = 56;
  const padRight = 22;
  const padTop = 18;
  const padBottom = 42;
  const plotW = viewWidth - padLeft - padRight;
  const plotH = viewHeight - padTop - padBottom;

  const { maxVal, yTicks, points, linePath, areaPath, xLabelStep } = useMemo(() => {
    const rawMax = Math.max(...data.map((d) => d.revenue), 0);
    const step = rawMax <= 600 ? 200 : rawMax <= 1500 ? 500 : Math.ceil(rawMax / 3 / 250) * 250;
    const ceiling = Math.max(step * 3, Math.ceil(rawMax / step) * step);
    const ticks = [0, step, step * 2, ceiling];

    const pts = data.map((d, i) => {
      const ratioX = data.length > 1 ? i / (data.length - 1) : 0.5;
      const ratioY = ceiling > 0 ? d.revenue / ceiling : 0;
      return {
        ...d,
        x: padLeft + ratioX * plotW,
        y: padTop + plotH - ratioY * plotH,
      };
    });

    const line = pts
      .map((p, i) => {
        if (i === 0) return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
        const prev = pts[i - 1];
        const cx = ((prev.x + p.x) / 2).toFixed(1);
        return `C ${cx} ${prev.y.toFixed(1)}, ${cx} ${p.y.toFixed(1)}, ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      })
      .join(' ');

    const area =
      pts.length > 0
        ? `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
        : '';

    const labelStep = data.length <= 10 ? 1 : data.length <= 31 ? 5 : 14;

    return {
      maxVal: ceiling,
      yTicks: ticks,
      points: pts,
      linePath: line,
      areaPath: area,
      xLabelStep: labelStep,
    };
  }, [data, plotH, plotW]);

  if (data.length === 0) {
    return (
      <div
        style={{ minHeight: height }}
        className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#2A2A2A] bg-[#121212] p-6 text-center"
      >
        <p className="text-sm font-semibold text-white">Nenhuma venda registrada no período</p>
        <p className="mt-1 text-xs text-[#8E8E8E]">
          Assim que pedidos confirmados forem registrados no banco, o faturamento diário aparecerá aqui.
        </p>
      </div>
    );
  }

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : null;
  const showMarkers = data.length <= 14;

  return (
    <div className="relative w-full select-none">
      <svg
        viewBox={`0 0 ${viewWidth} ${viewHeight}`}
        className="h-auto w-full overflow-visible"
        role="img"
        aria-label="Gráfico de evolução de vendas por dia"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFC800" stopOpacity="0.46" />
            <stop offset="65%" stopColor="#FFC800" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#FFC800" stopOpacity="0.0" />
          </linearGradient>
          <filter id={glowId} x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Linhas horizontais e eixo Y */}
        {yTicks.map((tick) => {
          const y = padTop + plotH - (tick / maxVal) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={viewWidth - padRight}
                y2={y}
                stroke="#262626"
                strokeWidth="1"
              />
              <text
                x={padLeft - 12}
                y={y + 4}
                textAnchor="end"
                fill="#8E8E8E"
                fontSize="11"
                fontWeight="500"
              >
                {tick.toLocaleString('pt-BR')}
              </text>
            </g>
          );
        })}

        {/* Linhas verticais sutis nos marcadores visíveis */}
        {points.map((p, i) => {
          if (i % xLabelStep !== 0 && i !== points.length - 1) return null;
          return (
            <line
              key={`grid-x-${p.dateKey}`}
              x1={p.x}
              y1={padTop}
              x2={p.x}
              y2={padTop + plotH}
              stroke="#1E1E1E"
              strokeWidth="1"
            />
          );
        })}

        {/* Preenchimento em gradiente amarelo */}
        <path d={areaPath} fill={`url(#${gradId})`} />

        {/* Curva principal amarela */}
        <path
          d={linePath}
          fill="none"
          stroke="#FFC800"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Guia vertical ao passar o mouse */}
        {activePoint && (
          <line
            x1={activePoint.x}
            y1={padTop}
            x2={activePoint.x}
            y2={padTop + plotH}
            stroke="#FFC800"
            strokeOpacity="0.4"
            strokeDasharray="4 4"
            strokeWidth="1.2"
          />
        )}

        {/* Pontos e áreas interativas de hover */}
        {points.map((p, i) => {
          const isHovered = hoveredIdx === i;
          const hitWidth = Math.max(12, plotW / Math.max(points.length, 1));
          return (
            <g key={p.dateKey}>
              {(showMarkers || isHovered) && (
                <>
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={isHovered ? 8 : 5.5}
                    fill="#FFC800"
                    fillOpacity={isHovered ? 0.28 : 0.16}
                  />
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={isHovered ? 5 : 4}
                    fill="#FFC800"
                    stroke="#0A0A0A"
                    strokeWidth="1.5"
                    filter={isHovered ? `url(#${glowId})` : undefined}
                  />
                </>
              )}
              <rect
                x={p.x - hitWidth / 2}
                y={padTop}
                width={hitWidth}
                height={plotH + padBottom}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                onFocus={() => setHoveredIdx(i)}
                onBlur={() => setHoveredIdx(null)}
              />
            </g>
          );
        })}

        {/* Rótulos do eixo X */}
        {points.map((p, i) => {
          if (i % xLabelStep !== 0 && i !== points.length - 1) return null;
          return (
            <g key={`lbl-${p.dateKey}`} transform={`translate(${p.x}, ${padTop + plotH + 18})`}>
              <text
                textAnchor="middle"
                fill={hoveredIdx === i ? '#FFC800' : '#B5B5B5'}
                fontSize="11"
                fontWeight="600"
              >
                {p.label}
              </text>
              {data.length <= 10 && (
                <text
                  y="14"
                  textAnchor="middle"
                  fill="#7A7A7A"
                  fontSize="10"
                  fontWeight="500"
                >
                  {p.sublabel}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {/* Tooltip flutuante */}
      {activePoint && (
        <div
          style={{
            left: `${Math.min(Math.max((activePoint.x / viewWidth) * 100, 14), 86)}%`,
            top: `${Math.max((activePoint.y / viewHeight) * 100 - 10, 4)}%`,
          }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-xl border border-[#FFC800]/40 bg-[#111111]/95 px-3 py-2 shadow-xl shadow-black/70 backdrop-blur-md"
        >
          <p className="text-[11px] font-semibold text-[#A5A5A5]">
            {activePoint.label} ({activePoint.sublabel})
          </p>
          <p className="mt-0.5 text-sm font-extrabold tabular-nums text-[#FFC800]">
            {formatBRL(activePoint.revenue)}
          </p>
          <p className="text-[11px] text-[#D4D4D4]">{activePoint.orders} pedidos</p>
        </div>
      )}
    </div>
  );
}
