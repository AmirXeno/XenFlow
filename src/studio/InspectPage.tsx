import { useState, type CSSProperties } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Cpu, MemoryStick, Monitor, Cable, HardDrive, BatteryCharging } from 'lucide-react';
import type { AppSettings, HardwareSnapshot, RamCleanResult } from '../types';
import { useI18n } from '../i18n';
import { disk, network, latency, metrics, type Metric } from '../lib/telemetry';
import { formatNetworkSpeed, formatPercent, formatBytes, isTauriRuntime } from '../lib/format';
import { Trace, Inspection } from '../components/Inspection';

function MemoryAction({ fa }: { fa: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function clean() {
    setConfirm(false);
    setBusy(true);
    try {
      const result = await invoke<RamCleanResult>('clean_ram');
      setMessage((fa ? 'آزاد شد ' : 'Freed ') + formatBytes(result.freed_bytes));
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="nf-tools">
      {confirm ? (
        <>
          <span>
            {fa
              ? 'حافظهٔ همهٔ پردازش‌های مجاز پاک شود؟ ممکن است سرعت برنامه‌ها موقتاً کم شود.'
              : 'Trim memory for all accessible processes? Apps may slow down temporarily.'}
          </span>
          <button className="nf-action" onClick={() => void clean()}>
            {fa ? 'تأیید' : 'Confirm cleanup'}
          </button>
          <button className="nf-action" onClick={() => setConfirm(false)}>
            {fa ? 'لغو' : 'Cancel'}
          </button>
        </>
      ) : (
        <button
          className="nf-action"
          disabled={busy || !isTauriRuntime()}
          onClick={() => setConfirm(true)}
        >
          {fa ? 'پاک‌سازی حافظه' : 'Clean RAM'}
        </button>
      )}
      <span role="status">{message}</span>
    </div>
  );
}

export function InspectPage({
  metric,
  settings,
  snapshot: s,
  select,
  patch,
  configure,
}: {
  metric: Metric;
  settings: AppSettings;
  snapshot: HardwareSnapshot | null;
  select: (m: Metric) => void;
  patch: (v: Partial<AppSettings>) => void;
  configure: () => void;
}) {
  const { t } = useI18n();
  const fa = settings.language === 'fa';
  const l = (en: string, faText: string) => (fa ? faText : en);
  if (!s) return <p role="status">{t.loading}</p>;
  const gpu = s.gpus[settings.selected_gpu_index];
  const net = network(s, settings);
  const drive = disk(s, settings);
  const pct = (v?: number | null) => formatPercent(v ?? null, 0);
  const speed = (v?: number | null) => formatNetworkSpeed(v ?? null, settings.network_unit);
  const c = settings.sensor_colors;
  const history = s.recent_history;
  const pin = settings.selected_network_interface;
  const items = {
    cpu: {
      name: t.cpu,
      icon: Cpu,
      color: c.cpu,
      value: pct(s.cpu.total_usage.value),
      source: s.cpu.model,
      points: history.map((p) => p.cpu_pct),
    },
    ram: {
      name: t.ram,
      icon: MemoryStick,
      color: c.ram,
      value: pct(s.ram.utilization.value),
      source: formatBytes(s.ram.used_bytes) + ' / ' + formatBytes(s.ram.total_bytes),
      points: history.map((p) => p.ram_pct),
    },
    gpu: {
      name: t.gpu,
      icon: Monitor,
      color: c.gpu,
      value: pct(gpu?.utilization.value),
      source: gpu?.name,
      points: history.map((p) => p.gpu_pct),
    },
    network: {
      name: t.network,
      icon: Cable,
      color: c.network,
      value: '↓ ' + speed(net?.download_bps.value),
      source: net?.name ?? settings.selected_network_label ?? pin,
      points: history.map((p) => (p.network_id === s.active_network_id ? p.net_down_bps : null)),
    },
    storage: {
      name: t.storage,
      icon: HardDrive,
      color: c.disk,
      value: pct(drive?.usage_pct.value),
      source: drive
        ? drive.mount_point + ' · ' + formatBytes(drive.free_bytes) + ' ' + l('free', 'آزاد')
        : settings.selected_drive_mount,
      points: [],
    },
    power: {
      name: t.power,
      icon: BatteryCharging,
      color: c.gpu,
      value: pct(s.system.battery_pct.value),
      source: s.system.power_mode,
      points: [],
    },
  };
  const current = items[metric];
  const style = (m: Metric) => ({ '--tone': items[m].color }) as CSSProperties;
  const available = current.points.some((v) => v != null);
  return (
    <div className="nf-inspect" style={style(metric)}>
      <nav aria-label={l('Resources', 'منابع')}>
        {metrics.map((m) => {
          const item = items[m];
          const Icon = item.icon;
          return (
            <button key={m} style={style(m)} aria-pressed={metric === m} onClick={() => select(m)}>
              <Icon size={17} />
              <strong>{item.name}</strong>
              <bdi>{item.value}</bdi>
              {item.points.length > 0 && (
                <Trace
                  label={item.name}
                  values={item.points}
                  limit={m === 'network' ? undefined : 100}
                />
              )}
            </button>
          );
        })}
      </nav>
      <section className="ws-card">
        <header>
          <div>
            <h1>{current.name}</h1>
            <p dir="auto">{current.source || t.na}</p>
          </div>
          <bdi>{current.value}</bdi>
        </header>
        {metric === 'network' && (
          <>
            <div className="nf-tools">
              <select
                className="studio-control"
                aria-label={l('Adapter', 'رابط شبکه')}
                value={pin ?? ''}
                onChange={(e) =>
                  patch({
                    selected_network_interface: e.target.value || null,
                    selected_network_label:
                      s.network_interfaces.find((n) => (n.id ?? n.name) === e.target.value)?.name ??
                      null,
                  })
                }
              >
                <option value="">{l('Auto · physical uplink', 'خودکار · رابط فیزیکی')}</option>
                {pin && !s.network_interfaces.some((n) => (n.id ?? n.name) === pin) && (
                  <option value={pin}>
                    {settings.selected_network_label ?? pin} · {l('Disconnected', 'قطع')}
                  </option>
                )}
                {s.network_interfaces.map((n) => (
                  <option key={n.id ?? n.name} value={n.id ?? n.name}>
                    {n.name} · {n.interface_type}
                    {n.connected ? '' : ' · ' + l('Disconnected', 'قطع')}
                  </option>
                ))}
              </select>
              <span dir="ltr">↑ {speed(net?.upload_bps.value)}</span>
              <strong dir="auto">{latency(s, settings)}</strong>
              {!settings.ping_enabled && (
                <button className="nf-action" onClick={() => patch({ ping_enabled: true })}>
                  {l('Enable ping', 'فعال کردن پینگ')}
                </button>
              )}
              <button className="nf-action" onClick={configure}>
                {l('Probe settings', 'تنظیمات سنجش')}
              </button>
            </div>
            <p>
              {l(
                'The selected adapter supplies counters. Latency follows the Windows route.',
                'شمارنده‌ها برای رابط انتخابی هستند. مسیر سنجش تأخیر را ویندوز تعیین می‌کند.',
              )}
            </p>
          </>
        )}
        {metric === 'storage' && (
          <select
            className="studio-control"
            aria-label={t.storage}
            value={settings.selected_drive_mount ?? ''}
            onChange={(e) => patch({ selected_drive_mount: e.target.value || null })}
          >
            <option value="">{l('Automatic', 'خودکار')}</option>
            {s.drives.map((d) => (
              <option value={d.mount_point} key={d.mount_point}>
                {d.mount_point} {d.name}
              </option>
            ))}
          </select>
        )}
        {metric === 'gpu' && (
          <select
            className="studio-control"
            aria-label={t.gpu}
            value={settings.selected_gpu_index}
            onChange={(e) => patch({ selected_gpu_index: Number(e.target.value) })}
          >
            {s.gpus.map((g, i) => (
              <option key={i} value={i}>
                {g.name}
              </option>
            ))}
          </select>
        )}
        {available && (
          <figure dir="ltr">
            <Trace
              label={current.name}
              values={current.points}
              limit={metric === 'network' ? undefined : 100}
            />
            <figcaption>
              <span>{new Date(history[0].timestamp_ms).toLocaleTimeString()}</span>
              <strong>
                {metric === 'network'
                  ? l('Download peak ', 'اوج دانلود ') +
                    speed(Math.max(...current.points.map((n) => n ?? 0)))
                  : '0 – 100%'}
              </strong>
              <span>{new Date(history[history.length - 1].timestamp_ms).toLocaleTimeString()}</span>
            </figcaption>
          </figure>
        )}
        {metric === 'cpu' && (
          <div className="nf-cores" dir="ltr">
            {s.cpu.per_core_usage.map((n, i) => (
              <span key={i} title={'CPU ' + i + ' · ' + pct(n)}>
                <i style={{ height: Math.max(0, Math.min(100, n)) + '%' }} />
              </span>
            ))}
          </div>
        )}
        <h2>
          {l('Live details', 'جزئیات زنده')}
          {s.demo_mode ? ' · ' + l('Demo', 'نمایشی') : ''}
        </h2>
        <Inspection studio snapshot={s} settings={settings} metric={metric} />
        {metric === 'ram' && <MemoryAction fa={fa} />}
      </section>
    </div>
  );
}
