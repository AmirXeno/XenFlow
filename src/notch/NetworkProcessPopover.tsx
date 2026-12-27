import type {NetworkProcessEntry,NetworkPopoverDirection, NetworkPopoverSortMode} from '../types';
export function createPreviewProcesses(tick: number): NetworkProcessEntry[] {
  const wave = 0.85 + (tick % 4) * 0.1;
  return [
    {
      app_key: 'c:\\program files\\google\\chrome\\application\\chrome.exe',
      display_name: 'Chrome',
      exe_name: 'chrome.exe',
      exe_path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      pids: [4120, 4288, 5104],
      download_bps: 2_150_000 * wave,
      upload_bps: 140_000 * wave,
      total_download_bytes: 460_000_000 + tick * 2_000_000,
      total_upload_bytes: 44_000_000 + tick * 140_000,
      active_connections: 24,
      is_protected: false,
      is_blocked: false,
    },
    {
      app_key: 'c:\\program files (x86)\\steam\\steam.exe',
      display_name: 'Steam',
      exe_name: 'steam.exe',
      exe_path: 'C:\\Program Files (x86)\\Steam\\steam.exe',
      pids: [8840],
      download_bps: 4_800_000 * wave,
      upload_bps: 58_000 * wave,
      total_download_bytes: 1_120_000_000 + tick * 4_500_000,
      total_upload_bytes: 16_000_000 + tick * 55_000,
      active_connections: 9,
      is_protected: false,
      is_blocked: false,
    },
    {
      app_key: 'c:\\users\\demo\\appdata\\local\\discord\\discord.exe',
      display_name: 'Discord',
      exe_name: 'discord.exe',
      exe_path: 'C:\\Users\\Demo\\AppData\\Local\\Discord\\Discord.exe',
      pids: [7200, 7480],
      download_bps: 380_000 * wave,
      upload_bps: 920_000 * wave,
      total_download_bytes: 120_000_000 + tick * 380_000,
      total_upload_bytes: 210_000_000 + tick * 900_000,
      active_connections: 12,
      is_protected: false,
      is_blocked: false,
    },
    {
      app_key: 'c:\\windows\\system32\\svchost.exe',
      display_name: 'Svchost',
      exe_name: 'svchost.exe',
      exe_path: 'C:\\Windows\\System32\\svchost.exe',
      pids: [1104, 1280],
      download_bps: 15_000,
      upload_bps: 5_000,
      total_download_bytes: 19_000_000,
      total_upload_bytes: 4_500_000,
      active_connections: 5,
      is_protected: true,
      is_blocked: false,
    },
  ];
}

export function sortNetworkProcesses(
  entries: NetworkProcessEntry[],
  direction: NetworkPopoverDirection,
  sortMode: NetworkPopoverSortMode,
  hasTrafficStats: boolean,
): NetworkProcessEntry[] {
  const copy = [...entries];
  copy.sort((a, b) => {
    if (!hasTrafficStats) {
      if (b.active_connections !== a.active_connections) {
        return b.active_connections - a.active_connections;
      }
      return a.display_name.localeCompare(b.display_name);
    }

    const primaryVal = (e: NetworkProcessEntry) => {
      if (sortMode === 'total') {
        return direction === 'download' ? e.total_download_bytes : e.total_upload_bytes;
      }
      return direction === 'download' ? e.download_bps : e.upload_bps;
    };

    const secondaryVal = (e: NetworkProcessEntry) => {
      if (sortMode === 'total') {
        return direction === 'download' ? e.download_bps : e.upload_bps;
      }
      return direction === 'download' ? e.total_download_bytes : e.total_upload_bytes;
    };

    const diff = primaryVal(b) - primaryVal(a);
    if (diff !== 0) return diff;
    const secDiff = secondaryVal(b) - secondaryVal(a);
    if (secDiff !== 0) return secDiff;
    if (b.active_connections !== a.active_connections) {
      return b.active_connections - a.active_connections;
    }
    return a.display_name.localeCompare(b.display_name);
  });
  return copy;
}
