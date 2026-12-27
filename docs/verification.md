# FatFlow 1.4.1 verification

The production browser fixture checks the four summary tiles, chart controls, chart area, sensor headings and five sensor rows against their card bounds at 960, 1024, 1100, 1280 and 1440 CSS pixels in English and Persian. Both language runs passed, including selecting CPU at each width. Vitest passed all 60 tests. The installer remains unsigned. The older checks and hashes below apply to the previous version.

## NotchFlow Personal 1.4.0 baseline

Windows x64 local candidate. The working branch is `personal`. Upstream base is [b634d1d0e3e55c545fa13960f166f171b1570592](https://github.com/Prot0nX/NotchFlow/tree/b634d1d0e3e55c545fa13960f166f171b1570592). The source archive contains working-tree changes beyond that commit. Node 26.15.0, npm 12.2.0, Rust and Cargo 1.97.1, Tauri CLI 2.13.1, Vite 6.4.6 and Vitest 3.2.7 were used with MSVC. The candidate is unsigned and local. No public release or installation was performed.

## Results

| Check | Result | Scope |
|---|---|---|
| TypeScript and production Vite build | Passed | The lazy analytics chunk is about 520 kB before compression, about 139 kB gzip. Vite gives a size warning. |
| Vitest | 60 passed in 11 files | Includes core counts 8/16/20/32/64, idle zero, missing devices, false ping states, shared skins, interactions, layout and profile controls. Two workers and a 25-second test timeout. |
| Native app tests | 77 passed, one long check run separately | Windows loopback ICMP, late and stale probe fixtures, network counter resets, shared process snapshots, Studio maintenance guard, history source grouping, invalid settings, migration backup and layout math. |
| Long native network check | Passed, 300 intervals in 304.30 seconds | Normal traffic, one stable selected uplink. No false zeros, no completely idle intervals. Absolute error of integrated download was 0.003% and upload was 0.001%. |
| Monitoring crate | 2 tests passed, separate x64 build passed | Disabled unsigned launch and malformed, stale, future or mismatched frames. No elevated execution. |
| Clippy | Passed for app tests and monitor all targets with warnings denied | The sandbox reported a Cargo cache hard-link fallback to copying files. |
| Production browser fixtures | Passed in English and Persian | Headless Chromium, synthetic snapshots, 320/380 px dashboard widths, grip reveal, RAM drill-down, all six motherboard pins, Inspect navigation and keyboard selection at 960 × 620. |
| Native launch | Passed on a standard Windows token | The smoke mode used in-memory SQLite beside the running upstream app. The first check delivered 12 samples in 12 seconds and the upstream PID was unchanged. The final standalone and extracted installer executables each created the WebView, logged 11 samples in 12 seconds and exited with code 0. This does not validate every native interaction. |

A separate helper binary was built for verification only. Its SHA-256 is `C017420FCE237D0FF2A9454948842DFC2F81D9C91E41693DF59D16579DC5570C`. It is excluded from the installer and standalone package. The build has no trusted helper payload. The application and installer hashes are provided in the release directory.

The NSIS archive passed the 7-Zip integrity check. Its embedded app differs from the standalone file only in three bytes of Tauri's bundle-type marker (NSS vs UNK). The installer contains no monitoring helper. Both the standalone binary and the installer report version 1.4.0 and are unsigned.

| Windows x64 artifact | SHA-256 |
|---|---|
| Standalone executable | 8c6af10c8bc19122c1e2e005dbae6437bb1471c5711beb68c33fbe75b4df611e |
| Per-user NSIS installer | 1ec8df05bb5e47505514e95319ed6b73f5343e12c36ce262787b95cbd70592f1 |
| Application extracted from NSIS | 0f83eac11029339361e8d0bc2dcd79bd19d710e4979f3bcb5052f79dd8bafcc4 |

## Reproduce

Follow [the build instructions](../README.md). The optional network test requires a stable connected Windows interface and reads local counters only. Avoid running another native test build during the five-minute run because Windows locks the same test executable.

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml five_minute_live_counters -- --ignored --nocapture
cargo build --locked --release --manifest-path monitor/Cargo.toml
```

The network check integrates emitted rates using separately timed elapsed intervals, then compares with independent reads bracketing the run from the same Windows interface table. A false zero requires a zero rate with a rising same-direction cumulative count. This validates the rate computation and cadence against Windows counters. It is not independent packet capture or a sustained controlled transfer test.

For the native launch check, first quit any existing Personal instance. Launch `src-tauri\target\release\notchflow-personal.exe --smoke-test` as a normal user. Check the exit code and the smoke line in the personal log. It creates the native WebView and Windows tray using a temporary in-memory database and exits automatically. WebView cache and the diagnostic log can persist.

For screenshots, run `npm run build`, then `node scripts/preview.cjs` with Playwright and its Chromium runtime available. `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH` can point at existing installations. The fixture serves the built local files by intercepting browser requests. It does not load personal settings or read running processes. See the [compact](screens/compact-en.png), [expanded](screens/notch-en.png), [Studio](screens/studio-en.png) and [Persian Inspect](screens/network-fa.png) screenshots.

## Remaining qualification

- **Resource budget remains unverified.** The existing upstream instance was left running. A three-second read-only smoke check of the benchmark script is not a comparative benchmark. Use release binaries one at a time with identical settings, polling cadence, network traffic, displays and workloads. Warm up for 60 seconds and collect three five-minute runs per state. Run `.\scripts\Measure-NotchFlow.ps1 -Edition notchflow -State compact`, then repeat for `notchflow-personal`. Set the visual state manually. The label does not manipulate the app. Compare median run-average CPU and median private MiB across the process tree. Proposed idle limits are +0.2 CPU percentage points and +10% memory. Inspect process churn and rerun noisy samples. Very short-lived children may escape one-second observations.
- **Native interaction** still needs all anchors at 100/125/150/200% scale, mixed monitors, fullscreen gaming, frame times, drag and pin races, alert arrival while scrolling, click-through, minimized Studio, 30 open/close cycles and restored bounds on disconnected displays. Automated geometry and browser tests cover only part of this matrix.
- **Network** still needs a controlled sustained transfer, simultaneous VPN/WSL/Ethernet route changes, live sleep and reconnect, proxies, denied probes and two open native viewers. The target remains at most 5% error per active direction and no false zeros.
- **Privileged monitor** still needs a signing identity, protected deployment, successful and denied UAC tests, adversarial peer tests, stale and lost-event checks, crash recovery, trace ownership and an actual per-app throughput comparison. Live process termination, memory cleanup and firewall modifications were not performed. Use disposable targets in a VM.
- **Installation** still needs a clean profile or VM for install, upgrade, downgrade refusal, offline WebView2 recovery, login startup, coexistence and uninstall. Check the original edition's data, shortcuts and tray after each operation. Follow the [recovery guide](operations.md).
