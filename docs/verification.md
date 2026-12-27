# XenFlow verification

Run the locked checks in the [README](../README.md) before publishing. See [GitHub Actions](https://github.com/AmirXeno/XenFlow/actions/workflows/release.yml) for the exact run for each release.

For the native launch check, first quit any existing XenFlow instance. Launch `src-tauri\target\release\xenflow.exe --smoke-test` as a normal user. Check the exit code and the smoke line in the XenFlow log. It creates the native WebView and Windows tray using a temporary in-memory database and exits automatically. WebView cache and the diagnostic log can persist.

For screenshots, run `npm run build`, then `node scripts/preview.cjs` with Playwright and its Chromium runtime available. `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH` can point at existing installations. The fixture serves the built local files by intercepting browser requests. It does not load personal settings or read running processes. See the [compact](screens/compact-en.png), [expanded](screens/notch-en.png), [Studio](screens/studio-en.png) and [Persian Inspect](screens/network-fa.png) screenshots.

## RAM cleaner checks

The expanded widget and Studio fixtures use a mocked Tauri command. The Windows unit test for `trim_pid` opens a disposable child with a private input pipe and trims only that child. It never enumerates the desktop. An end-to-end live trim across running applications is reserved for an isolated test profile. The native smoke check uses an in-memory database.

## Remaining qualification

- **Resource budget remains unverified.** A three-second read-only smoke check of the benchmark script is not a comparative benchmark. Use release binaries one at a time with identical settings, polling cadence, network traffic, displays and workloads. Warm up for 60 seconds and collect three five-minute runs per state. Run `.\scripts\Measure-XenFlow.ps1 -Edition xenflow -State compact`. Set the visual state manually. The label does not manipulate the app. Compare median run-average CPU and median private MiB across the process tree. Proposed idle limits are +0.2 CPU percentage points and +10% memory. Inspect process churn and rerun noisy samples. Very short-lived children may escape one-second observations.
- **Native interaction** still needs all anchors at 100/125/150/200% scale, mixed monitors, fullscreen gaming, frame times, drag and pin races, alert arrival while scrolling, click-through, minimized Studio, 30 open/close cycles and restored bounds on disconnected displays. Automated geometry and browser tests cover only part of this matrix.
- **Network** still needs a controlled sustained transfer, simultaneous VPN/WSL/Ethernet route changes, live sleep and reconnect, proxies, denied probes and two open native viewers. The target remains at most 5% error per active direction and no false zeros.
- **Privileged monitor** still needs a signing identity, protected deployment, successful and denied UAC tests, adversarial peer tests, stale and lost-event checks, crash recovery, trace ownership and an actual per-app throughput comparison. Live process termination, memory cleanup and firewall modifications were not performed. Use disposable targets in a VM.
- **Installation** still needs a clean profile or VM for install, upgrade, downgrade refusal, offline WebView2 recovery, login startup, coexistence and uninstall. Check the original edition's data, shortcuts and tray after each operation. Follow the [recovery guide](operations.md).
