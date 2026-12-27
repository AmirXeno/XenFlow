import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { AppSettings, HardwareSnapshot, NetworkProcessSnapshot } from '../types';
import {
  formatBytes,
  formatClock,
  formatNetworkSpeed,
  formatPercent,
  formatUptime,
  isTauriRuntime,
} from '../lib/format';
import { disk, network, type Metric } from '../lib/telemetry';
import './inspection.css';

type Process = { name: string; pid: number; cpu: number | null; bytes: number };
type Rankings = { cpu: Process[]; ram: Process[] };

function useDemand<T>(command: string, enabled: boolean) {
  const [result, setResult] = useState<T>();
  const [problem, setProblem] = useState(false);
  useEffect(() => {
    setResult(undefined);
    setProblem(false);
    if (!enabled || !isTauriRuntime()) return;
    let closed = false;
    let timer: number | undefined;
    async function refresh() {
      if (closed) return;
      if (!document.hidden) {
        try {
          const value = await invoke<T>(command);
          if (!closed) {
            setResult(value);
            setProblem(false);
          }
        } catch {
          if (!closed) {
            setResult(undefined);
            setProblem(true);
          }
        }
      }
      if (!closed) timer = window.setTimeout(refresh, 1000);
    }
    void refresh();
    return () => {
      closed = true;
      window.clearTimeout(timer);
    };
  }, [command, enabled]);
  return { result, problem };
}

export function Trace({
  values,
  limit,
  label,
}: {
  values: (number | null)[];
  limit?: number;
  label: string;
}) {
  const max = limit ?? Math.max(1, ...values.map((v) => v ?? 0));
  const parts: string[][] = [];
  let gap = true;
  values.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) {
      gap = true;
      return;
    }
    if (gap) parts.push([]);
    parts[parts.length - 1].push(
      ((i * 300) / Math.max(1, values.length - 1)).toFixed(2) +
        ',' +
        (31 - 30 * Math.max(0, Math.min(v / max, 1))).toFixed(2),
    );
    gap = false;
  });
  return (
    <svg
      className="nf-trace"
      viewBox="0 0 300 32"
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      {parts.map((p, i) =>
        p.length === 1 ? (
          <circle key={i} cx={p[0].split(',')[0]} cy={p[0].split(',')[1]} r="1" fill="currentColor" />
        ) : (
          <g key={i}>
            <polygon
              fill="currentColor"
              opacity=".14"
              points={
                p[0].split(',')[0] + ',32 ' + p.join(' ') + ' ' + p[p.length - 1].split(',')[0] + ',32'
              }
            />
            <polyline
              stroke="currentColor"
              strokeLinejoin="round"
              strokeWidth="1.7"
              fill="none"
              vectorEffect="non-scaling-stroke"
              points={p.join(' ')}
            />
          </g>
        ),
      )}
    </svg>
  );
}

export function Inspection({
  metric,
  snapshot: s,
  settings,
  studio = false,
}: {
  metric: Metric;
  snapshot: HardwareSnapshot;
  settings: AppSettings;
  studio?: boolean;
}) {
  const fa = settings.language === 'fa';
  const l = (en: string, faText: string) => (fa ? faText : en);
  const gpu = s.gpus[settings.selected_gpu_index];
  const net = network(s, settings);
  const drive = disk(s, settings);
  const speed = (v?: number | null) =>
    formatNetworkSpeed(v ?? null, metric === 'storage' ? 'bytes_per_sec' : settings.network_unit);
  const procs = useDemand<Rankings>(
    'process_rankings',
    !s.demo_mode && (metric === 'cpu' || metric === 'ram'),
  );
  const traffic = useDemand<NetworkProcessSnapshot>(
    'get_network_processes',
    metric === 'network' && !s.demo_mode,
  );
  const rows: [string, string][] = [];
  if (metric === 'cpu' || metric === 'ram') {
    const list = procs.result?.[metric] ?? [];
    rows.push([
      metric === 'cpu'
        ? l('Top CPU processes', 'پردازش‌های پرمصرف پردازنده')
        : l('Largest processes', 'بیشترین مصرف حافظه'),
      s.demo_mode
        ? l('Demo', 'نمایشی')
        : procs.problem
          ? l('Unavailable', 'در دسترس نیست')
          : list.length
            ? l('Now', 'اکنون')
            : l('Measuring…', 'در حال سنجش'),
    ]);
    for (const p of list.slice(0, studio ? 6 : 3))
      rows.push([
        p.name + ' · ' + p.pid,
        metric === 'cpu' ? formatPercent(p.cpu, 1) : formatBytes(p.bytes),
      ]);
    if (metric === 'cpu' && studio)
      rows.push([l('Logical processors', 'پردازنده‌های منطقی'), String(s.cpu.logical_threads)]);
  }
  if (metric === 'gpu')
    rows.push(
      [l('Core clock', 'فرکانس هسته'), formatClock(gpu?.core_clock_mhz.value ?? null)],
      [l('Memory clock', 'فرکانس حافظه'), formatClock(gpu?.memory_clock_mhz.value ?? null)],
      [
        'VRAM',
        formatBytes(gpu?.vram_used_bytes.value ?? null) +
          ' / ' +
          formatBytes(gpu?.vram_total_bytes.value ?? null),
      ],
      [l('Fan', 'فن'), formatPercent(gpu?.fan_speed_pct.value ?? null, 0)],
      [l('FPS source', 'منبع نرخ فریم'), s.system.fps?.error ?? s.system.fps?.source ?? '—'],
    );
  if (metric === 'network') {
    const source =
      s.probe_method ?? (settings.ping_enabled ? settings.ping_mode.toUpperCase() : l('Off', 'خاموش'));
    rows.push([l('Latency', 'تأخیر'), source + ' · ' + (s.probe_target ?? '—')]);
    if (settings.ping_enabled && s.system.ping_ms?.error)
      rows.push([l('Probe', 'سنجش'), s.system.ping_ms.error]);
    if (settings.ping_enabled && s.system.ping_ms?.value != null)
      rows.push([
        l('System route', 'مسیر سیستم'),
        Math.max(0, Math.round((s.timestamp_ms - s.system.ping_ms.updated_at_ms) / 1000)) + ' s',
      ]);
    if (!net && settings.selected_network_interface)
      rows.push([
        settings.selected_network_label ?? settings.selected_network_interface,
        l('Disconnected', 'قطع'),
      ]);
    const live = s.network_interfaces.filter((n) => studio || n.connected || n === net);
    for (const n of live.slice(0, studio ? live.length : 4))
      rows.push([
        (n === net ? '✓ ' : '') + n.name + ' · ' + n.interface_type,
        n.connected
          ? '↓ ' + speed(n.download_bps.value) + '   ↑ ' + speed(n.upload_bps.value)
          : l('Disconnected', 'قطع'),
      ]);
    const a = traffic.result;
    if (a) {
      const rates = a.etw_active;
      rows.push([
        rates ? l('App downloads', 'دانلود برنامه‌ها') : l('Open sockets', 'سوکت‌های باز'),
        l('All adapters', 'همهٔ رابط‌ها'),
      ]);
      for (const row of [...a.processes]
        .sort((a, b) =>
          rates ? b.download_bps - a.download_bps : b.active_connections - a.active_connections,
        )
        .slice(0, studio ? 6 : 3))
        rows.push([row.display_name, rates ? speed(row.download_bps) : String(row.active_connections)]);
    } else if (traffic.problem)
      rows.push([l('App activity', 'فعالیت برنامه‌ها'), l('Unavailable', 'در دسترس نیست')]);
  }
  if (metric === 'storage')
    rows.push(
      [drive?.mount_point ?? '—', formatBytes(drive?.total_bytes ?? null)],
      [l('System reads', 'خواندن کل سیستم'), speed(s.drives[0]?.read_bps.value)],
      [l('System writes', 'نوشتن کل سیستم'), speed(s.drives[0]?.write_bps.value)],
    );
  if (metric === 'power')
    rows.push(
      [l('Power mode', 'حالت توان'), s.system.power_mode],
      [
        l('Battery rate', 'توان باتری'),
        s.system.battery_rate_watts?.value != null
          ? s.system.battery_rate_watts.value.toFixed(1) + ' W'
          : '—',
      ],
      [l('Uptime', 'زمان فعالیت'), formatUptime(s.system.uptime_seconds)],
    );
  return (
    <div className="nf-details" data-testid={'inspect-' + metric}>
      {rows.map(([k, v], i) => (
        <div key={i}>
          <span title={k}>{k}</span>
          <bdi dir="auto">{v}</bdi>
        </div>
      ))}
    </div>
  );
}
