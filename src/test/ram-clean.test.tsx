import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LAYOUTS, DEFAULT_SETTINGS, type HardwareSnapshot } from '../types';
import { I18nProvider } from '../i18n';
import { CompactNotch } from '../notch/CompactNotch';
import { ExpandedDashboard } from '../notch/ExpandedDashboard';
import { InspectPage } from '../studio/InspectPage';
import { BehaviorTab } from '../studio/BehaviorTab';

function makeSnapshot(ramPct = 50): HardwareSnapshot {
  const reading = <T,>(value: T, unit: string) => ({
    value,
    unit,
    availability: 'available' as const,
    source: 'demo' as const,
    updated_at_ms: Date.now(),
    error: null,
  });

  return {
    timestamp_ms: Date.now(),
    demo_mode: true,
    lhm_connected: false,
    cpu: {
      model: 'Test CPU',
      physical_cores: 8,
      logical_threads: 16,
      total_usage: reading(32, '%'),
      per_core_usage: [20, 40, 30, 35],
      temperature_c: reading(55, '°C'),
      package_temperature_c: reading(56, '°C'),
      clock_mhz: reading(3800, 'MHz'),
      base_clock_mhz: reading(3200, 'MHz'),
      max_clock_mhz: reading(4800, 'MHz'),
      power_watts: reading(45, 'W'),
    },
    ram: {
      total_bytes: 32 * 1024 ** 3,
      used_bytes: Math.round((ramPct / 100) * 32 * 1024 ** 3),
      available_bytes: Math.round(((100 - ramPct) / 100) * 32 * 1024 ** 3),
      utilization: reading(ramPct, '%'),
      pressure: ramPct >= 85 ? 'high' : 'low',
      temperature_c: {
        value: null,
        unit: '°C',
        availability: 'unsupported',
        source: 'win32_api',
        updated_at_ms: Date.now(),
        error: null,
      },
    },
    gpus: [],
    network_interfaces: [],
    drives: [],
    system: {
      os_version: 'Windows 11',
      uptime_seconds: 3600,
      battery_pct: reading(88, '%'),
      charging: reading(true, ''),
      power_mode: 'Balanced',
      fan_speed_rpm: reading(1400, 'RPM'),
      ping_ms: reading(18, 'ms'),
      fps: reading(120, 'fps'),
      battery_time_remaining_secs: reading(7200, 's'),
      battery_rate_watts: reading(12, 'W'),
      battery_remaining_wh: reading(48, 'Wh'),
      battery_max_wh: reading(60, 'Wh'),
    },
    recent_history: [],
  };
}

describe('RAM clean interaction & feedback', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens RAM details without cleaning memory', () => {
    const onExpand = vi.fn();
    render(
      <I18nProvider language="en">
        <CompactNotch
          settings={DEFAULT_SETTINGS}
          snapshot={makeSnapshot()}
          layout={DEFAULT_LAYOUTS[0]}
          onExpand={onExpand}
          onOpenStudio={vi.fn()}
        />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByTestId('widget-ram_usage'));
    expect(onExpand).toHaveBeenCalledWith('ram');
    expect(screen.queryByTestId('ram-clean-trigger')).toBeNull();
  });
  it.each([8, 16, 20, 32, 64])(
    'shows every logical processor including idle on a %i thread CPU',
    (count) => {
      const snapshot = makeSnapshot();
      snapshot.cpu.per_core_usage = Array.from({ length: count }, (_, i) => i);
      snapshot.cpu.logical_threads = count;
      const { container } = render(
        <I18nProvider language="en">
          <ExpandedDashboard
            settings={DEFAULT_SETTINGS}
            snapshot={snapshot}
            error={null}
            onToggleKeepOpen={vi.fn()}
            onOpenStudio={vi.fn()}
            onCollapse={vi.fn()}
            onRetry={vi.fn()}
            onEnableDemo={vi.fn()}
          />
        </I18nProvider>,
      );
      expect(container.querySelectorAll('.nf-cores i')).toHaveLength(count);
      expect(container.querySelector('.nf-cores i')).toHaveStyle({ height: '0%' });
      fireEvent.click(screen.getByText('RAM'));
      expect(screen.getByTestId('inspect-ram')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Clean RAM' })).toBeInTheDocument();
      fireEvent.click(screen.getByText('RAM'));
      expect(screen.queryByTestId('inspect-ram')).toBeNull();
    },
  );
  it('keeps quick cleanup separate from RAM details, including cancel and cooldown', async () => {
    const invoke = vi.fn().mockResolvedValue({ freed_bytes: 1048576, trimmed_processes: 3 });
    vi.stubGlobal('__TAURI_INTERNALS__', { invoke });
    try {
      render(<I18nProvider language="en"><ExpandedDashboard settings={DEFAULT_SETTINGS}
        snapshot={makeSnapshot()} error={null} onToggleKeepOpen={vi.fn()} onOpenStudio={vi.fn()}
        onCollapse={vi.fn()} onRetry={vi.fn()} onEnableDemo={vi.fn()} /></I18nProvider>);
      const trigger = screen.getByTestId('ram-clean-trigger');
      fireEvent.click(trigger);
      expect(screen.queryByTestId('inspect-ram')).toBeNull();
      fireEvent.click(screen.getByText('Cancel'));
      expect(invoke).not.toHaveBeenCalled();
      fireEvent.click(trigger);
      fireEvent.click(screen.getByText('Confirm cleanup'));
      expect(invoke.mock.calls[0].slice(0, 2)).toEqual(['clean_ram', { confirmed: true, demo: true }]);
      expect(invoke).toHaveBeenCalledTimes(1);
      await screen.findByText(/3 processes/);
      expect(trigger).toBeDisabled();
    } finally { vi.unstubAllGlobals(); }
  });

  it('validates exclusions and exposes protection and automatic cleanup in RAM Inspect', () => {
    const patch = vi.fn();
    render(<I18nProvider language="en"><InspectPage settings={{ ...DEFAULT_SETTINGS, ram_exclusions: ['game.exe'] }}
      snapshot={makeSnapshot()} metric="ram" select={vi.fn()} configure={vi.fn()} patch={patch} /></I18nProvider>);
    fireEvent.click(screen.getByText('Cleanup options'));
    const input = screen.getByLabelText('Excluded apps');
    const add = screen.getByText('Add');
    for (const value of ['Game.EXE', '../bad.exe', 'foo*']) {
      fireEvent.change(input, { target: { value } });
      fireEvent.click(add);
      expect(patch).not.toHaveBeenCalled();
    }
    fireEvent.change(input, { target: { value: ' Edit.EXE ' } });
    fireEvent.click(add);
    expect(patch).toHaveBeenCalledWith({ ram_exclusions: ['game.exe','edit.exe'] });
    fireEvent.click(screen.getByLabelText('Remove game.exe'));
    expect(patch).toHaveBeenCalledWith({ ram_exclusions: [] });
    fireEvent.click(screen.getByLabelText('Skip the foreground process'));
    expect(patch).toHaveBeenCalledWith({ ram_skip_foreground: false });
    fireEvent.click(screen.getByLabelText(/Enable Automatic RAM Cleanup/i));
    expect(patch).toHaveBeenCalledWith({ ram_auto_clean_enabled: true });
  });

  it('requires explicit confirmation before Studio cleanup', async () => {
    const invoke = vi.fn().mockResolvedValue({ freed_bytes: 1048576 });
    vi.stubGlobal('__TAURI_INTERNALS__', { invoke });
    try {
      render(
        <I18nProvider language="en">
          <InspectPage
            settings={DEFAULT_SETTINGS}
            snapshot={makeSnapshot()}
            metric="ram"
            select={vi.fn()}
            configure={vi.fn()}
            patch={vi.fn()}
          />
        </I18nProvider>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Clean RAM' }));
      expect(invoke).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Confirm cleanup' }));
      await screen.findByText(/Freed/);
      expect(invoke.mock.calls[0][0]).toBe('clean_ram');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('disables auto-clean slider and cooldown controls until enabled in BehaviorTab', () => {
    const onPatch = vi.fn();
    const { rerender } = render(
      <I18nProvider language="en">
        <BehaviorTab settings={DEFAULT_SETTINGS} onPatch={onPatch} />
      </I18nProvider>,
    );

    const toggle = screen.getByLabelText(/Enable Automatic RAM Cleanup/i);
    const slider = screen.getByLabelText(/Trigger Threshold/i);
    expect(slider).toBeDisabled();

    fireEvent.click(toggle);
    expect(onPatch).toHaveBeenCalledWith({ ram_auto_clean_enabled: true });

    rerender(
      <I18nProvider language="en">
        <BehaviorTab
          settings={{ ...DEFAULT_SETTINGS, ram_auto_clean_enabled: true }}
          onPatch={onPatch}
        />
      </I18nProvider>,
    );

    const enabledSlider = screen.getByLabelText(/Trigger Threshold/i);
    expect(enabledSlider).not.toBeDisabled();
    fireEvent.change(enabledSlider, { target: { value: '90' } });
    expect(onPatch).toHaveBeenCalledWith({ ram_auto_clean_threshold_pct: 90 });

    fireEvent.click(screen.getByRole('button', { name: '5 min' }));
    expect(onPatch).toHaveBeenCalledWith({ ram_auto_clean_cooldown_secs: 300 });
  });
});
