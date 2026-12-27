import { RamCleaner } from '../components/RamCleaner';
import { useState, type ReactNode } from 'react';
import { Inspection, Trace } from '../components/Inspection';
import { disk, latency, network, type Metric } from '../lib/telemetry';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  BatteryCharging,
  Cpu,
  HardDrive,
  MemoryStick,
  Cable,
  ChevronDown,
  Monitor,
  Pin,
  PinOff,
  Settings,
  X,
} from 'lucide-react';
import type { AlertEvent, AppSettings, HardwareSnapshot } from '../types';
import {
  formatBatteryRate,
  formatBytes,
  formatClock,
  formatNetworkSpeed,
  formatPercent,
  formatTemperature,
} from '../lib/format';
import { useI18n } from '../i18n';

interface ExpandedDashboardProps {
  settings: AppSettings;
  snapshot: HardwareSnapshot | null;
  error: string | null;
  activeAlert?: AlertEvent | null;
  onDismissAlert?: () => void;
  onToggleKeepOpen: () => void;
  onOpenStudio: () => void;
  initialMetric?: Metric;
  onOpenAnalytics?: (metric?: Metric) => void;
  onCollapse: () => void;
  onRetry: () => void;
  onEnableDemo: () => void;
}

export function ExpandedDashboard({
  settings,
  initialMetric,
  snapshot,
  error,
  activeAlert,
  onDismissAlert,
  onToggleKeepOpen,
  onOpenStudio,
  onOpenAnalytics,
  onCollapse,
  onRetry,
  onEnableDemo,
}: ExpandedDashboardProps) {
  const { t } = useI18n();

  const [selected, select] = useState<Metric | undefined>(initialMetric);
  const header = (
    <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2">
      <div className="flex items-center gap-2">
        <span
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: settings.sensor_colors.gpu }}
        />
        <span className="text-xs font-semibold tracking-tight text-[var(--text-primary)]">
          {t.appName}
        </span>
        {snapshot?.demo_mode && (
          <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
            {t.demoBadge}
          </span>
        )}
      </div>
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={onToggleKeepOpen}
          className="notch-btn"
          title={settings.keep_expanded ? t.unpin : t.keepOpen}
          aria-label={settings.keep_expanded ? t.unpin : t.keepOpen}
        >
          {settings.keep_expanded ? <PinOff size={14} /> : <Pin size={14} />}
        </button>
        {onOpenAnalytics && (
          <button
            type="button"
            onClick={() => onOpenAnalytics(selected)}
            className="notch-btn"
            title={t.studio.openAnalytics}
            aria-label={t.studio.openAnalytics}
          >
            <BarChart3 size={14} />
          </button>
        )}
        <button
          type="button"
          onClick={onOpenStudio}
          className="notch-btn"
          title={t.openStudio}
          aria-label={t.openStudio}
        >
          <Settings size={14} />
        </button>
        <button type="button" onClick={onCollapse} className="notch-btn" aria-label="Collapse">
          <X size={14} />
        </button>
      </div>
    </div>
  );

  // Error state
  if (error) {
    return (
      <div className="w-[340px]" data-testid="expanded-error">
        {header}
        <div className="flex flex-col items-center gap-3 p-5 text-center">
          <AlertTriangle size={22} className="text-rose-400" />
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--text-primary)]">{t.errorTitle}</p>
            <p className="text-[11px] text-[var(--text-secondary)]">{error}</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onRetry} className="studio-control px-3 text-xs">
              {t.retry}
            </button>
            <button
              type="button"
              onClick={onEnableDemo}
              className="studio-control px-3 text-xs text-amber-300"
            >
              {t.enableDemo}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Loading state (stable skeleton without layout shift)
  if (!snapshot) {
    return (
      <div className="w-[340px]" data-testid="expanded-loading">
        {header}
        <div className="space-y-2.5 p-3">
          <p className="text-[11px] text-[var(--text-muted)]">{t.loading}</p>
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="skeleton-shimmer h-14 rounded-[var(--radius-inner)] bg-white/[0.06]"
            />
          ))}
        </div>
      </div>
    );
  }

  const gpu = snapshot.gpus[settings.selected_gpu_index];
  const net = network(snapshot, settings);
  const drive = disk(snapshot, settings);
  const { cpu, ram, system } = snapshot;
  const fa = settings.language === 'fa';
  const l = (a: string, b: string) => (fa ? b : a);
  const colors = settings.sensor_colors;
  const pct = (v?: number | null) => formatPercent(v ?? null, 0);
  const temp = (v?: number | null) => formatTemperature(v ?? null, settings.temp_unit);
  const watts = (v?: number | null) => (v == null ? 'N/A' : v.toFixed(0) + ' W');
  const speed = (v?: number | null) => formatNetworkSpeed(v ?? null, settings.network_unit);
  const netValues = snapshot.recent_history.map((p) =>
    p.network_id === snapshot.active_network_id ? p.net_down_bps : null,
  );
  const cores = cpu.per_core_usage;
  const columns =
    cores.length <= 8
      ? Math.max(1, cores.length)
      : Math.ceil(cores.length / Math.ceil(cores.length / 10));
  const panel = (
    m: Metric,
    icon: ReactNode,
    label: string,
    model: string,
    value: string,
    tone: string,
    content: ReactNode,
  ) => (
    <section className={m === 'ram' ? 'nf-panel nf-ram' : 'nf-panel'} style={{ '--tone': tone } as React.CSSProperties}>
      <button
        type="button"
        aria-expanded={selected === m}
        onClick={() => select(selected === m ? undefined : m)}
      >
        <span className="nf-title">
          {icon}
          <strong dir="auto">{label}</strong>
          <small dir="auto" title={model}>
            {model}
          </small>
          <b dir="auto">{value}</b>
          <ChevronDown size={13} />
        </span>
        {content}
      </button>
      {m === 'ram' && <RamCleaner key={String(snapshot.demo_mode)} compact demo={snapshot.demo_mode} />}
      {selected === m && m !== 'storage' && m !== 'power' && (
        <Inspection metric={m} snapshot={snapshot} settings={settings} />
      )}
    </section>
  );
  const zone = cpu.temperature_c.source === 'pdh' && cpu.package_temperature_c?.value == null;
  const energy = system.battery_remaining_wh?.value;
  const capacity = system.battery_max_wh?.value;
  const battery = system.battery_rate_watts?.value;
  return (
    <div
      className="nf-dashboard"
      dir={fa ? 'rtl' : 'ltr'}
      data-testid="expanded-dashboard"
      style={{ width: 'min(370px, ' + 100 / Math.max(1, settings.scale) + 'vw)' }}
    >
      {header}
      <div
        className="nf-stack"
        style={{ maxHeight: 'min(580px, calc(' + 100 / Math.max(1, settings.scale) + 'vh - 64px))' }}
      >
        {activeAlert && (
          <div
            role="alert"
            data-testid="notch-alert-banner"
            className={`flex items-start justify-between gap-2 rounded-[var(--radius-inner)] border px-2.5 py-2 text-[11px] ${
              activeAlert.severity === 'critical'
                ? 'border-rose-500/40 bg-rose-500/15 text-rose-100'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-100'
            }`}
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle size={12} />
                <span className="truncate">{activeAlert.title}</span>
              </div>
              <p className="telemetry-value text-[10px] opacity-90">{activeAlert.message}</p>
            </div>
            {onDismissAlert && (
              <button
                type="button"
                onClick={onDismissAlert}
                aria-label={t.alerts.dismiss}
                className="notch-btn shrink-0"
              >
                <X size={12} />
              </button>
            )}
          </div>
        )}
        {panel(
          'cpu',
          <Cpu />,
          t.cpu,
          cpu.model,
          pct(cpu.total_usage.value),
          colors.cpu,
          <>
            <span className="nf-sub">
              <span dir="ltr">
                {cpu.physical_cores}C / {cpu.logical_threads}T
              </span>
              <span dir="ltr">{formatClock(cpu.clock_mhz.value)}</span>
              <span dir="ltr">{watts(cpu.power_watts.value)}</span>
              <span>
                {zone ? l('Zone ', 'ناحیه ') : ''}
                {temp(cpu.package_temperature_c?.value ?? cpu.temperature_c.value)}
              </span>
            </span>
            {cores.length > 0 && (
              <span
                className="nf-cores"
                aria-label={l('Logical processors', 'پردازنده‌های منطقی')}
                style={{ gridTemplateColumns: 'repeat(' + columns + ',1fr)' }}
                dir="ltr"
              >
                {cores.map((n, i) => (
                  <span key={i} title={'CPU ' + i + ' · ' + (Number.isFinite(n) ? pct(n) : 'N/A')}>
                    {Number.isFinite(n) ? (
                      <i
                        style={{
                          height: Math.min(100, Math.max(0, n)) + '%',
                          opacity: 0.58 + 0.004 * n,
                        }}
                      />
                    ) : (
                      '–'
                    )}
                  </span>
                ))}
              </span>
            )}
          </>,
        )}
        {panel(
          'ram',
          <MemoryStick />,
          t.ram,
          formatBytes(ram.used_bytes) + ' / ' + formatBytes(ram.total_bytes),
          pct(ram.utilization.value),
          colors.ram,
          <>
            <span className="nf-sub">
              <span>
                {l('Available', 'در دسترس')} <bdi dir="ltr">{formatBytes(ram.available_bytes)}</bdi>
              </span>
              <span>
                {ram.pressure === 'high' || ram.pressure === 'critical'
                  ? l('High usage', 'مصرف بالا')
                  : ''}
              </span>
            </span>
            <Trace label={t.ram} limit={100} values={snapshot.recent_history.map((p) => p.ram_pct)} />
          </>,
        )}
        {panel(
          'gpu',
          <Monitor />,
          t.gpu,
          gpu?.name ?? 'N/A',
          pct(gpu?.utilization.value),
          colors.gpu,
          <span className="nf-sub">
            <span dir="ltr">{temp(gpu?.temperature_c.value)}</span>
            <span dir="ltr">{formatBytes(gpu?.vram_used_bytes.value ?? null)} VRAM</span>
            <span dir="ltr">{watts(gpu?.power_watts.value)}</span>
            <span dir="ltr" title={system.fps?.error ?? system.fps?.source}>
              {system.fps?.value == null ? 'N/A' : Math.round(system.fps.value)}{' '}
              {system.fps?.source === 'dxgi'
                ? l('Desktop FPS', 'نرخ دسکتاپ')
                : system.fps?.source === 'win32_api'
                  ? l('Present FPS', 'نرخ ارائه')
                  : 'FPS'}
            </span>
          </span>,
        )}
        {panel(
          'network',
          <Cable />,
          l('Network', 'شبکه'),
          net?.connected
            ? net.name
            : (net?.name ?? settings.selected_network_label ?? '') + ' ' + l('Disconnected', 'قطع'),
          latency(snapshot, settings),
          colors.network,
          <>
            <span className="nf-sub" dir="ltr">
              <span>
                <ArrowDown />
                {speed(net?.download_bps.value)}
              </span>
              <span>
                <ArrowUp />
                {speed(net?.upload_bps.value)}
              </span>
              <span>{snapshot.probe_method ?? ''}</span>
            </span>
            <Trace label={l('Download', 'دانلود')} values={netValues} />
            <span className="nf-scale">
              {l('Peak', 'اوج')}{' '}
              <bdi dir="ltr">
                {speed(
                  netValues.some((n) => n != null) ? Math.max(...netValues.map((n) => n ?? 0)) : null,
                )}
              </bdi>
            </span>
          </>,
        )}
        <div className="nf-pair">
          {panel(
            'storage',
            <HardDrive />,
            drive?.mount_point ?? t.storage,
            '',
            pct(drive?.usage_pct.value),
            colors.disk,
            <span className="nf-sub">
              <bdi dir="ltr">{formatBytes(drive?.free_bytes ?? null)}</bdi> {l('free', 'آزاد')}
            </span>,
          )}
          {panel(
            'power',
            <BatteryCharging />,
            t.battery,
            '',
            pct(system.battery_pct.value),
            colors.gpu,
            <span className="nf-sub">{system.power_mode}</span>,
          )}
        </div>
        {(selected === 'storage' || selected === 'power') && (
          <Inspection metric={selected} snapshot={snapshot} settings={settings} />
        )}
        {battery != null && energy != null && capacity != null && (
          <div className="nf-energy" dir="ltr">
            {formatBatteryRate(battery)} · {energy.toFixed(1)}/{capacity.toFixed(0)} Wh
          </div>
        )}
      </div>
    </div>
  );
}
