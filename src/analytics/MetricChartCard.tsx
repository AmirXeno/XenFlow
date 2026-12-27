import { useId } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
}

export interface ChartStatsSummary {
  minLabel: string;
  avgLabel: string;
  maxLabel: string;
  min: string;
  avg: string;
  max: string;
}

interface MetricChartCardProps {
  title: string;
  data: Record<string, string | number | null>[];
  series: ChartSeries[];
  unit: string;
  domain?: [number | 'auto', number | 'auto'];
  emptyMessage: string;
  hintMessage?: string;
  height?: number;
  fillHeight?: boolean;
  highlighted?: boolean;
  stats?: ChartStatsSummary;
  expanded?: boolean;
  onToggleExpand?: () => void;
  expandLabel?: string;
  collapseLabel?: string;
  action?: React.ReactNode;
}

export function MetricChartCard({
  title,
  data,
  series,
  unit,
  domain = ['auto', 'auto'],
  emptyMessage,
  hintMessage,
  height = 175,
  fillHeight = false,
  highlighted = false,
  stats,
  expanded = false,
  onToggleExpand,
  expandLabel = 'Expand',
  collapseLabel = 'Back to Grid',
  action,
}: MetricChartCardProps) {
  const uid = useId().replace(/:/g, '');
  const hasNumericPoint = data.some((row) =>
    series.some((s) => typeof row[s.key] === 'number' && Number.isFinite(row[s.key])),
  );

  const areaWrapperClass = fillHeight ? 'min-h-0 min-w-0 flex-1 w-full' : 'w-full';
  const areaWrapperStyle = fillHeight ? undefined : { height };

  return (
    <section
      className={`ws-card ff-chart flex min-w-0 min-h-0 flex-col p-3.5 ${fillHeight ? 'h-full' : ''} ${
        highlighted ? 'border-[var(--ws-border-strong)] shadow-[var(--ws-accent-glow)]' : ''
      }`}
    >
      <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <h2 className="truncate text-xs font-semibold tracking-tight text-[var(--ws-text-primary)]">
            {title}
          </h2>
          <div className="flex flex-wrap items-center gap-2.5 text-[10px] text-[var(--ws-text-secondary)]">
            {series.map((s) => (
              <span key={s.key} className="inline-flex items-center gap-1">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: s.color }}
                  aria-hidden="true"
                />
                {s.label}
              </span>
            ))}
          </div>
        </div>
        <div className="ff-chart-tools">
          {stats && (
            <div className="ff-chart-stats">
              <span className="text-[var(--ws-text-muted)]">
                {stats.minLabel}: <strong className="telemetry-value text-[var(--ws-text-secondary)]">{stats.min}</strong>
              </span>
              <span className="text-[var(--ws-border-strong)]">|</span>
              <span className="text-[var(--ws-text-muted)]">
                {stats.avgLabel}: <strong className="telemetry-value text-[var(--ws-text-primary)]">{stats.avg}</strong>
              </span>
              <span className="text-[var(--ws-border-strong)]">|</span>
              <span className="text-[var(--ws-text-muted)]">
                {stats.maxLabel}: <strong className="telemetry-value text-[var(--ws-amber-text)]">{stats.max}</strong>
              </span>
            </div>
          )}
          {action}
          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              aria-label={expanded ? collapseLabel : expandLabel}
              title={expanded ? collapseLabel : expandLabel}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] text-[var(--ws-text-secondary)] hover:border-[var(--ws-border-strong)] hover:text-[var(--ws-text-primary)]"
            >
              {expanded ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
            </button>
          )}
        </div>
      </div>

      {!hasNumericPoint ? (
        <div
          style={areaWrapperStyle}
          className={`ws-tile flex flex-col items-center justify-center gap-1 px-4 text-center ${
            fillHeight ? 'min-h-0 flex-1' : ''
          }`}
        >
          <p className="text-[11px] font-medium text-[var(--ws-text-secondary)]">{emptyMessage}</p>
          {hintMessage && (
            <p className="max-w-md text-[10px] text-[var(--ws-text-muted)]">{hintMessage}</p>
          )}
        </div>
      ) : (
        <div className={areaWrapperClass} style={areaWrapperStyle} dir="ltr">
          <ResponsiveContainer width="100%" height={fillHeight ? '100%' : height} minWidth={0}>
            <AreaChart data={data} margin={{ top: 6, right: 6, left: -16, bottom: 0 }}>
              <defs>
                {series.map((s, idx) => {
                  const gradId = `ws-area-${uid}-${idx}`;
                  return (
                    <g key={s.key}>
                      <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={s.color} stopOpacity={idx === 0 ? 0.34 : 0.18} />
                        <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
                      </linearGradient>
                    </g>
                  );
                })}
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--ws-grid-line)" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 9.5, fill: 'var(--ws-text-muted)' }}
                axisLine={false}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                domain={domain}
                tick={{ fontSize: 9.5, fill: 'var(--ws-text-muted)' }}
                axisLine={false}
                tickLine={false}
                width={40}
                tickFormatter={(v: number) => `${Math.round(v)}`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--ws-tooltip-bg)',
                  border: '1px solid var(--ws-border-strong)',
                  borderRadius: '12px',
                  fontSize: '11px',
                  color: 'var(--ws-text-primary)',
                  fontVariantNumeric: 'tabular-nums',
                  boxShadow: 'var(--ws-shadow-pill)',
                }}
                formatter={(val: unknown, name: string) => {
                  if (typeof val !== 'number' || !Number.isFinite(val)) return ['N/A', name];
                  return [`${val.toFixed(unit === '%' ? 0 : 1)} ${unit}`, name];
                }}
              />
              {series.map((s, idx) => (
                <Area
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label}
                  stroke={s.color}
                  strokeWidth={s.dashed ? 1.8 : 2.2}
                  strokeDasharray={s.dashed ? '4 4' : undefined}
                  fill={`url(#ws-area-${uid}-${idx})`}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

    </section>
  );
}
