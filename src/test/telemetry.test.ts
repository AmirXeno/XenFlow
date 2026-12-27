import { describe, it, expect } from 'vitest';
import { DEFAULT_SETTINGS, type HardwareSnapshot } from '../types';
import { network, latency, disk } from '../lib/telemetry';

describe('shared telemetry', () => {
  const snapshot = {
    demo_mode: false,
    active_network_id: 'lan',
    network_interfaces: [
      { id: 'vpn', connected: true },
      { id: 'lan', connected: true },
    ],
    system: { ping_ms: { value: 0 } },
    drives: [{ mount_point: 'primary' }],
  } as unknown as HardwareSnapshot;
  it('uses the native source, even when the tunnel is listed first', () => {
    expect(network(snapshot, DEFAULT_SETTINGS)?.id).toBe('lan');
  });
  it('keeps a missing pin unavailable instead of substituting a device', () => {
    expect(
      network(
        { ...snapshot, active_network_id: null },
        { ...DEFAULT_SETTINGS, selected_network_interface: 'lost' },
      ),
    ).toBeUndefined();
    expect(disk(snapshot, { ...DEFAULT_SETTINGS, selected_drive_mount: 'lost' })).toBeUndefined();
  });
  it('distinguishes a disabled probe from zero, failure, stale and timeout', () => {
    expect(latency(snapshot, DEFAULT_SETTINGS)).toBe('Ping off');
    const enabled = { ...DEFAULT_SETTINGS, ping_enabled: true };
    expect(latency(snapshot, enabled)).toBe('0 ms');
    for (const [error, expected] of [
      ['Stale', 'Stale'],
      ['denied', 'Failed'],
      ['timed out', 'Timeout'],
    ]) {
      expect(
        latency(
          {
            ...snapshot,
            system: { ...snapshot.system, ping_ms: { ...snapshot.system.ping_ms, error, value: null } },
          },
          enabled,
        ),
      ).toBe(expected);
    }
  });
});
