# XenFlow 1.6.0

A Windows hardware monitor based on [Prot0nX/NotchFlow 1.3.0](https://github.com/Prot0nX/NotchFlow/tree/b634d1d0e3e55c545fa13960f166f171b1570592). This Windows x64 build has its own identity and data directory. Standard mode works without administrator access. The optional privileged monitor is disabled in this unsigned package.

[فارسی](README.fa.md) · [Verification](docs/verification.md) · [Install, migrate and recover](docs/operations.md) · [Source conventions](AGENTS.md)

## Download

[Latest Windows release](https://github.com/AmirXeno/XenFlow/releases/latest) · [Release workflow](.github/workflows/release.yml)

Choose the x64 installer for shortcuts or extract the portable ZIP and run `xenflow.exe`. Check the downloaded file against `SHA256SUMS.txt`. Both packages are unsigned. See the [runbook](docs/operations.md#publishing-a-release) for release and recovery steps.

## Studio

The four summary tiles share a neutral background. The active chart metric is underlined, the time series uses a soft fill, and missing samples break the line. The decorative slider has been removed. The live sensor table keeps its column headings visible and uses continuous meters.

Upgrading from 1.4.x? Quit the previous build and follow the [data migration steps](docs/operations.md#upgrading-from-14x) before first launch.

## Daily use

Hover over the small grip on the right edge for 200 ms. Click a compact metric to open its details. Click the heading to fold it back into the stack. Each CPU bar represents one logical processor. A zero reading leaves the bar empty. The pin keeps the panel open. The chart button opens the selected resource in Studio. The gear opens System. Drag the compact notch along the edge to reposition it. Fullscreen Hide is the default.

| Where | What to use it for |
|---|---|
| Analytics → Overview | Select one of six components on the motherboard. Inspect opens the corresponding resource. Use Customize to move, size, hide or restore cards. |
| Inspect | Check live readings and recent samples. CPU and RAM rankings describe current activity only. Clean RAM or adjust the trigger and exclusions under RAM → Cleanup options. |
| Inspect → NET | Select Auto or pin one Windows interface. Compare adapters separately. Enable ping explicitly. |
| Analytics → Network | View system-wide app socket counts. Per-app bandwidth needs the verified package described in the [runbook](docs/operations.md). |
| Design | Edit widgets, colors, layout, position, size and monitor. |
| System | Apply or import profiles, set alerts, configure the probe and adjust behavior. |

![Expanded notch with simulated telemetry](docs/screens/notch-en.png)

![Studio overview with interactive hardware topology, simulated readings](docs/screens/studio-en.png)

![Network inspection with separate adapter readings, simulated data](docs/screens/network-en.png)

## RAM cleaner

Select the brush beside the expanded RAM percentage and confirm. Clicking the rest of the card still opens its details. Studio → Inspect → RAM shows the change in used memory and the number of processes trimmed. In Demo, cleanup is simulated.

Under **Cleanup options**, add executable names such as `game.exe` to skip every matching process. Foreground protection defaults to on. Automatic cleanup defaults to off. When enabled it starts at 85% usage by default, with at least two minutes between automatic runs. The same exclusions apply to both modes. See [cleanup behavior](docs/operations.md#ram-cleaner) for limits.

![RAM cleanup options with simulated data](docs/screens/ram-en.png)

The cleaner uses XenFlow's Rust and Windows API implementation. [WinMemoryCleaner](https://github.com/IgorMundstein/WinMemoryCleaner) inspired the exclusion list and automatic controls.

## How readings work

Rust owns the sensor loop, alert evaluation, SQLite history and native window control. The React notch and Studio share one timestamped snapshot. Native network counters are sampled once per interval using Windows interface IDs and monotonic elapsed time. Auto prioritizes a connected physical adapter and route information. A busy tunnel does not add a second copy of its traffic. A missing pin stays unavailable until the device returns or Auto is selected.

Ping defaults to off. System accepts a host and port such as `1.1.1.1:443`. Auto tries an IPv4 ICMP echo, then a TCP connection to the same target. HTTP sends HEAD to the root path, using HTTPS on port 443. TCP and HTTP times measure different operations from ICMP. Pinning a counter does not reroute a probe. No public target is contacted for latency while ping is off.

Hardware availability varies. A thermal zone is not a CPU package sensor. Disk I/O represents the system, while usage and free space belong to the selected volume. Desktop presentation rates are not a benchmark of game FPS. History has gaps during unavailable intervals and device changes. Process and socket data are sampled on demand and are not written to telemetry history.

## Develop on Windows x64

Use the stable MSVC Rust toolchain, Visual Studio Build Tools with C++ and Windows SDK, Node.js with npm, Git and Microsoft Edge WebView2. The lockfiles are authoritative. Tauri downloads NSIS tools the first time a bundle is built. Run from this directory in PowerShell.

```powershell
npm ci
npm run typecheck
npm test -- --maxWorkers=2 --testTimeout=25000
npm run build
cargo clippy --locked --manifest-path src-tauri/Cargo.toml --tests -- -D warnings
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo test --locked --manifest-path monitor/Cargo.toml
cargo clippy --locked --manifest-path monitor/Cargo.toml --all-targets -- -D warnings
npm run tauri:dev
```

After exiting dev mode, `npm run tauri:build -- --ci` creates `src-tauri/target/release/xenflow.exe` and the per-user installer under `src-tauri/target/release/bundle/nsis`. The helper is an independent Rust crate. Do not copy it beside the unsigned application. The local browser preview uses fixture data. See [verification](docs/verification.md) for reproduction and limits.

## Source map

- `src/notch` contains edge interaction, compact widgets and the stacked dashboard.
- `src/studio` owns navigation, history, customization and device inspection.
- `src/components` and `src/lib/telemetry.ts` share display logic, graphs, topology and diagnostics.
- `src-tauri/src/sensors` owns Windows sampling, rate calculation, probing and process rankings.
- `src-tauri/src/storage` owns settings, profiles, migrations and history.
- `src-tauri/src/window` owns the overlay, tray, placement, fullscreen behavior and Studio window.
- `monitor` contains the optional ETW helper and its restricted local client.

## License and attribution

This independent derivative retains the [MIT license](LICENSE) and [upstream notices](NOTICE.md), including the design patterns credited to vinzdg/codenotch and Im-Midi/codenotch-windows.
