import { disk, network, latency, type Metric } from '../../lib/telemetry';
import { DEFAULT_SETTINGS, type AppSettings } from '../../types';
import { memo, useEffect, useRef, useMemo } from 'react';
import { Activity, Cpu, HardDrive, MemoryStick, MonitorUp, Wifi, Zap } from 'lucide-react';
import type { HardwareSnapshot } from '../../types';
import { formatPercent, formatPowerWatts } from '../../lib/format';
import { useI18n } from '../../i18n';
import { IsometricMotherboardSvg, type TopologyLiveTelemetry } from './IsometricMotherboardSvg';

export type TopologyNodeId = 'all' | 'cpu' | 'ram' | 'gpu' | 'network' | 'storage' | 'power';

interface HardwareTopologyCanvasProps {
  settings?: AppSettings;
  onInspect?: (m: Metric) => void;
  snapshot: HardwareSnapshot | null;
  selectedNode: TopologyNodeId;
  onSelectNode: (node: TopologyNodeId) => void;
}

interface NodePin {
  id: Exclude<TopologyNodeId, 'all'>;
  label: string;
  value: string;
  color: string;
  xPct: number;
  yPct: number;
  Icon: typeof Cpu;
}

export const HardwareTopologyCanvas = memo(function HardwareTopologyCanvas({
  snapshot,
  settings = DEFAULT_SETTINGS,
  onInspect,
  selectedNode,
  onSelectNode,
}: HardwareTopologyCanvasProps) {
  const { t } = useI18n();
  const board = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = board.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) =>
      node.toggleAttribute('data-paused', !entry.isIntersecting),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const cpuVal = snapshot?.cpu.total_usage.value ?? null;
  const ramVal = snapshot?.ram.utilization.value ?? null;
  const gpuVal = snapshot?.gpus[settings.selected_gpu_index]?.utilization.value ?? null;
  const online = !!network(snapshot, settings)?.connected;
  const activity = disk(snapshot, settings)?.activity_pct.value ?? 0;
  const diskVal = disk(snapshot, settings)?.usage_pct.value ?? null;
  const powerVal = snapshot?.cpu.power_watts.value ?? null;
  const batVal = snapshot?.system.battery_pct.value ?? null;
  const gpuFanPctVal = snapshot?.gpus[settings.selected_gpu_index]?.fan_speed_pct?.value ?? null;

  const telemetry = useMemo<TopologyLiveTelemetry>(
    () => ({
      cpuPct: cpuVal ?? 0,
      ramPct: ramVal ?? 0,
      gpuPct: gpuVal ?? 0,
      diskPct: activity,
      powerWatts: powerVal ?? 0,
      gpuFanPct: gpuFanPctVal,
      networkOnline: online,
    }),
    [cpuVal, ramVal, gpuVal, powerVal, gpuFanPctVal, online, activity],
  );

  const nodes: NodePin[] = [
    {
      id: 'cpu',
      label: t.cpu,
      value: formatPercent(cpuVal, 0),
      color: 'var(--accent-cpu)',
      xPct: 50,
      yPct: 11,
      Icon: Cpu,
    },
    {
      id: 'ram',
      label: t.ram,
      value: formatPercent(ramVal, 0),
      color: 'var(--accent-ram)',
      xPct: 86,
      yPct: 22,
      Icon: MemoryStick,
    },
    {
      id: 'gpu',
      label: t.gpu,
      value: formatPercent(gpuVal, 0),
      color: 'var(--accent-gpu)',
      xPct: 14,
      yPct: 68,
      Icon: MonitorUp,
    },
    {
      id: 'network',
      label: t.network,
      value: snapshot ? latency(snapshot, settings) : '—',
      color: 'var(--accent-net)',
      xPct: 14,
      yPct: 24,
      Icon: Wifi,
    },
    {
      id: 'storage',
      label: t.storage,
      value: formatPercent(diskVal, 0),
      color: 'var(--accent-disk)',
      xPct: 50,
      yPct: 89,
      Icon: HardDrive,
    },
    {
      id: 'power',
      label: powerVal !== null ? t.power : t.battery,
      value:
        powerVal !== null
          ? formatPowerWatts(powerVal)
          : batVal !== null
            ? formatPercent(batVal, 0)
            : 'N/A',
      color: 'var(--accent-temp)',
      xPct: 86,
      yPct: 68,
      Icon: Zap,
    },
  ];

  const handleToggle = (id: Exclude<TopologyNodeId, 'all'>) => {
    onSelectNode(selectedNode === id ? 'all' : id);
  };

  return (
    <div
      className="ws-card relative flex h-full min-h-[200px] w-full flex-col justify-between overflow-hidden p-3"
      ref={board}
      data-testid="hardware-topology-canvas"
    >
      {/* Top status bar inside topology canvas */}
      <div className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <Activity size={14} className="text-[var(--ws-accent-bright)]" />
          <span className="text-xs font-semibold text-[var(--ws-text-primary)]">
            {t.analytics.topologyTitle}
          </span>
        </div>
        {selectedNode !== 'all' && onInspect && (
          <button className="nf-action" type="button" onClick={() => onInspect(selectedNode)}>
            {settings.language === 'fa' ? 'بررسی' : 'Inspect'} ·{' '}
            {nodes.find((n) => n.id === selectedNode)?.label}
          </button>
        )}
        {selectedNode !== 'all' ? (
          <button
            type="button"
            onClick={() => onSelectNode('all')}
            className="cursor-pointer rounded-full border border-[var(--ws-border-strong)] bg-[var(--ws-accent-soft)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--ws-accent-bright)]"
          >
            {t.analytics.allSystems}
          </button>
        ) : (
          <span className="text-[10px] text-[var(--ws-text-muted)]">
            {t.analytics.topologySubtitle}
          </span>
        )}
      </div>

      {/* Realistic 3D isometric motherboard & components SVG */}
      <div className="relative mt-1 min-h-0 flex-1 w-full" dir="ltr">
        <IsometricMotherboardSvg
          selectedNode={selectedNode}
          onToggleNode={handleToggle}
          telemetry={telemetry}
        />

        {/* Interactive floating node pills */}
        {nodes.map((node) => {
          const Icon = node.Icon;
          const active = selectedNode === node.id;
          return (
            <button
              key={node.id}
              type="button"
              data-testid={`topology-node-${node.id}`}
              aria-pressed={active}
              aria-label={node.label + ' · ' + node.value}
              onClick={() => handleToggle(node.id)}
              style={{
                left: `${node.xPct}%`,
                top: `${node.yPct}%`,
                transform: 'translate(-50%, -50%)',
                borderColor: active ? node.color : 'var(--ws-border)',
                transitionProperty: 'transform, border-color, background-color, box-shadow',
                transitionDuration: '150ms',
              }}
              className={`absolute flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs shadow-[var(--ws-shadow-pill)] backdrop-blur-md ${
                active
                  ? 'bg-[var(--ws-nav-active-bg)] text-[var(--ws-nav-active-fg)]'
                  : 'bg-[var(--ws-nav-bg)] text-[var(--ws-text-primary)] hover:border-[var(--ws-border-strong)]'
              }`}
            >
              <span
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                style={{ backgroundColor: `${node.color}22`, color: node.color }}
              >
                <Icon size={12} />
              </span>
              <span className="font-semibold whitespace-nowrap">{node.label}</span>
              <span
                className="telemetry-value whitespace-nowrap font-bold"
                style={{ color: node.color }}
              >
                {node.value}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
});
