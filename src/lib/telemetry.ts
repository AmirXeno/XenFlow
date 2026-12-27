import type { AppSettings, HardwareSnapshot, WidgetType } from '../types';

export const metrics = ['cpu', 'ram', 'gpu', 'network', 'storage', 'power'] as const;
export type Metric = (typeof metrics)[number];
export function isMetric(value: unknown): value is Metric {
  return metrics.some((m) => m === value);
}
export function metricFor(type: WidgetType): Metric {
  if (type.startsWith('cpu')) return 'cpu';
  if (type === 'ram_usage') return 'ram';
  if (type.startsWith('net') || type === 'ping') return 'network';
  if (type.startsWith('disk')) return 'storage';
  if (type.startsWith('gpu') || type === 'vram_usage' || type === 'fps') return 'gpu';
  return 'power';
}
export function network(s: HardwareSnapshot | null, settings: AppSettings) {
  if (!s) return undefined;
  const id =
    s.active_network_id === undefined ? settings.selected_network_interface : s.active_network_id;
  if (id) return s.network_interfaces.find((n) => n.id === id || n.name === id);
  if (s.active_network_id === null) return undefined;
  return s.network_interfaces.find((n) => n.connected);
}
export function disk(s: HardwareSnapshot | null, settings: AppSettings) {
  return settings.selected_drive_mount
    ? s?.drives.find((d) => d.mount_point === settings.selected_drive_mount)
    : s?.drives[0];
}
export function latency(s: HardwareSnapshot, settings: AppSettings) {
  const fa = settings.language === 'fa';
  const ping = s.system.ping_ms;
  if (!s.demo_mode && !settings.ping_enabled) return fa ? 'پینگ خاموش' : 'Ping off';
  if (ping?.value != null) return Math.round(ping.value) + ' ms';
  if (ping?.error === 'Stale') return fa ? 'قدیمی' : 'Stale';
  if (!ping?.error || ping.error === 'Measuring') return fa ? 'در حال سنجش' : 'Measuring…';
  return /timed out|timeout/i.test(ping.error) ? (fa ? 'بی‌پاسخ' : 'Timeout') : fa ? 'خطا' : 'Failed';
}
