# Running and recovering XenFlow

## Upgrading from 1.4.x

1. While the previous build is open, remove any temporary application firewall blocks using that build. Disable its startup toggle. Quit the old tray app and monitor.
2. Before launching 1.5, open `%LOCALAPPDATA%` in Explorer. Rename the **NotchFlowPersonal** data folder to **XenFlowData**. If the destination already exists, stop and check which profile you intend to use. Never merge two SQLite directories.
3. Inside that folder, rename `notchflow.db` to `xenflow.db`. Rename any matching `-wal`, `-shm` or `-journal` files with the same new base name. Keep the suffixes intact. Leave `studio-window.json` in place. The unrelated upstream 1.3 installation has a separate database.
4. If you installed a previous 1.4 build, uninstall it before installing XenFlow 1.5. Start XenFlow and confirm your preferences and history. Re-enable startup in System if desired.

## First use

1. Download the installer or portable ZIP and `SHA256SUMS.txt` from the [same release](https://github.com/AmirXeno/XenFlow/releases). Run `Get-FileHash -Algorithm SHA256 -LiteralPath '.\XenFlow_1.4.2_x64-setup.exe'` with your downloaded filename and compare the result to its line in the manifest before opening it. The builds are unsigned.
2. Run the standalone executable for a trial or use the x64 NSIS installer for normal per-user shortcuts. Choose one copy at a time. Neither requires running the app as administrator. The installer uses Tauri's WebView2 download bootstrapper. When WebView2 is missing, provide network access or install a trusted Microsoft Evergreen runtime first.
3. Look for the right-edge grip and the **XenFlow** tray tooltip. If the two editions overlap, use the XenFlow tray menu to open Studio and select another edge in Design. Show / Hide Notch and Reset Position are recovery controls. Fullscreen Hide applies to the target display.
4. To retain an upstream profile, export its JSON in the original app. In XenFlow, paste it into System, choose Import, review the profile name, edge and widgets, then confirm. Apply the new profile separately. Imports accept schema 1 up to 128 KB. They create new layout and profile IDs. Startup registration and firewall state are outside the profile. A full database transfer from upstream is unsupported.
5. Under Inspect → NET choose the active adapter. Auto prefers a physical connection. Select the tunnel by name for tunnel traffic. **Enable ping** is deliberate. The configured host receives the probes. Change the host and port in System and apply the target. Auto uses TCP if ICMP fails. HTTP HEAD measures response time and uses HTTPS for port 443. TCP and HTTP may follow proxy software differently than ICMP.

## RAM cleaner

XenFlow 1.5 settings load without a database migration. The existing automatic setting is retained. Open Studio → Inspect → RAM → Cleanup options to change it. Set exclusions before enabling automatic cleanup. The available trigger is 60–95% used RAM and the interval choices are 1, 2, 5 and 10 minutes. A manual run restarts the automatic interval. A five-second guard blocks rapid manual repeats across windows.

The cleaner asks Windows to trim accessible application working sets. It skips protected processes, XenFlow, exact executable names in the exclusion list and, by default, the process owning the foreground window at the start of a run. With Studio focused this may be XenFlow itself. Exclude important game and editor executables by name. Use up to 64 names without paths or wildcards. Exclusions apply to both manual and automatic runs.

No elevation, process termination or system cache flush is involved. Apps may pause briefly when pages are needed again. The reported change is a system-wide before/after sample and can include unrelated activity. A zero decrease is possible. Disable automatic cleanup if apps stutter. Demo mode simulates manual cleanup and suppresses automatic runs.

## Diagnostics

| Symptom | Check |
|---|---|
| No grip | Exit fullscreen, use the XenFlow tray visibility toggle and Reset Position. Check click-through and the selected monitor. |
| No speed or gaps | Check the pinned adapter. A missing or disconnected source, first sample, counter rollback or long sampling gap produces unavailable data. Select Auto to release a missing pin. |
| VPN traffic differs from Ethernet | Physical and tunnel counters overlap. Read each independently. Windows chooses the probe route separately. |
| Ping off, stale or failed | Check the enabled switch, host, port and method in System. Inspect shows the actual method and error. Try a reachable TCP endpoint you control if the host disallows ICMP. DNS delay can hold the one background worker until Windows returns. |
| Missing temperatures, fan or game FPS | Inspect the sensor source. Only enable the optional local hardware bridge when available. Ambiguous GPU/drive bridge values are skipped when multiple devices exist. Desktop FPS represents desktop presentation. |
| App rates unavailable | Standard mode shows open sockets. Neither a disconnected network nor an application bandwidth value can be inferred from that count. |
| Studio fails to load | Retry the affected query or reopen Studio. With XenFlow closed, keep a copy of the log and rename its `studio-window.json` to reset the saved window rectangle. |
| Invalid settings or newer schema | Preserve the complete data directory and inspect the startup log. Do not edit the original SQLite record in place. Restore a compatible personal backup or rename the entire XenFlow data directory while closed to start clean. |

## Storage and rollback

Release data lives in `%LOCALAPPDATA%\XenFlowData`. Debug data lives in `%LOCALAPPDATA%\XenFlowDataDev`. The SQLite file is `xenflow.db`, the log is `logs\xenflow.log` and saved Studio bounds are in `studio-window.json`. The XenFlow startup entry under the current user's Run key is `XenFlow`. WebView data uses the distinct Tauri identity. A prior personal schema is backed up as `xenflow.v<version>-<timestamp>.backup` before upgrade with SQLite VACUUM INTO. The v5 schema records adapter and GPU source identity. Older history has no attribution, so its device-specific series are suppressed.

- Before changing versions, turn off startup in System and stop optional monitoring. Remove any temporary blocks from a separately authorized maintenance session. Quit **XenFlow** from its tray menu. Verify `Get-Process xenflow, xenflow-monitor -ErrorAction SilentlyContinue` returns no process.
- Copy the entire closed XenFlowData directory, including any WAL and SHM files. Preserve the failed state separately. Never pair a restored database with WAL/SHM files from another state.
- Uninstall only XenFlow through Windows Installed Apps if installed. For a standalone trial simply stop using its executable. Relaunch the upstream edition with its own data. Do not remove the original's startup entries or traces.
- To restore a previous personal build, use a matching backup in a fresh XenFlowData directory and compatible executable. Rename a standalone SQLite backup to `xenflow.db`. Verify tray access, layout ordering, alerts, adapter selection and recent samples before enabling startup again.

## Optional network monitor

The unsigned, current-user candidate is intentionally in standard mode. Its monitor allowlist is empty. The app has no general elevation command. The source for a separate helper is under `monitor`. Running the helper directly or copying an unsigned binary beside the UI is unsupported. No service is installed.

A future managed build requires a trusted signing identity, protected x64 Program Files installation, peer review and a signed installer. Build and verify the signed helper first. Only the packaging pipeline may supply that exact approved binary through `XENFLOW_SIGNED_MONITOR` at UI compile time. Sign the UI as well. The runtime compares the helper with embedded bytes and checks Authenticode on both fixed paths. The current installer does not provision this protected layout. No signed helper package has been qualified.

The supported request is an explicit, confirmed start in Studio. The local pipe rejects remote clients, checks expected process IDs and session and uses a versioned heartbeat. The helper owns one Kernel-Network ETW trace, emits bounded PID byte deltas in memory, and accepts no process, firewall, filesystem or arbitrary provider commands. Capture stops after missing heartbeats for three seconds or after one hour. Reopening after expiry needs fresh consent. A crash can leave an ETW session. An administrator can inspect `logman query -ets` in a test environment and verify ownership of `XenFlowNetTrace` before cleanup. Never stop an unrelated session. Test denied UAC, startup failure, peer substitution, malformed messages, trace loss, orphan cleanup and signed upgrade before distributing such a build.

## Publishing a release

1. Update the version in the npm, Tauri and both Cargo manifests and lockfiles. Update both READMEs and run the checks in the English README. Merge into `main`.
2. From **Actions → Release XenFlow → Run workflow**, select `main`. Alternatively push a matching stable tag such as `v1.4.2` at the tip of main. Use one trigger per release. The manual path creates the tag at publication.
3. Check both jobs. Windows tests and builds using read access. The Linux publisher checks the commit and SHA-256 manifest, then publishes the installer, portable ZIP and checksums. Only the publisher receives write access. Verify the release tag and downloads before announcing it.
4. For a transient failure, rerun the failed job after checking for a partial draft. If a tag exists, keep its commit intact. For a faulty published build, mark the prior working release as latest and ship the fix under a higher version. Never replace published binaries in place.

For a local packaging check, run `./scripts/package-release.ps1` in PowerShell after the x64 NSIS build. Move any earlier assets out of `local-release/assets` first. The portable ZIP contains the app, documentation and notices. No helper is packaged.
