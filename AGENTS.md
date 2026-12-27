# XenFlow

## Scope and sources

This is an independent Windows x64 derivative of Prot0nX/NotchFlow, starting at `b634d1d`. Keep LICENSE and NOTICE.md. The application ID is `dev.amir.xenflow`. Keep application data separate from the install directory. Test migrations on fixtures only.

- Use `src-tauri/src/sensors/types.rs` and `src/types/index.ts` as the IPC contract. Change both and their fixtures together. Rust owns selection, monotonic rate calculations and timeouts. Avoid substituting GPU 0, the first drive or busiest adapter when an explicit choice disappears.
- Preserve the nonfocusable, transparent notch, inverse fillets, user colors, edge placement, full logical-processor count and interactive motherboard. Change shared components before adding skin-specific logic. The English and Persian views share the same actions. Isolate units and device names from surrounding RTL text.
- The tray opens one Studio window via deferred creation in `window/studio.rs`. Keep query routes and warm navigation in sync. Network and process views must release sampling demand when hidden.
- A zero is data. Unavailable samples stay null. Do not mix demo, live, different GPU or adapter histories. Capacity is per volume. Windows disk I/O is system-wide. Per-app socket counts are not throughput.
- Keep process control and maintenance in Studio except for the confirmed RAM brush on the expanded notch. Only Studio edits cleaner preferences. Validate window, confirmation and demo mode in Rust. Never run a desktop-wide trim in tests. Do not elevate the UI. Do not use the monitoring helper for administrative actions. Never ship a helper with the unsigned per-user package.
- Keep SQLite migrations transactional and recoverable. Preserve invalid records and show errors. Back up the personal database before schema upgrades. Profile imports must create independent IDs without altering startup or firewall policy.
- Keep marketing copy, screenshots and measurements honest. Use simulated values for public screenshots and never check in traffic logs, process lists, private paths, signing material or runtime data.

## Verification

Run the locked builds, type check, Vitest, Clippy and Rust tests from [README](README.md). Run long Windows tests sequentially because Windows locks the test executable. Use `scripts/preview.cjs` after the production build for English and Persian fixture checks. See [verification](docs/verification.md) for what still requires Windows. Smoke checks use `--smoke-test` with no existing XenFlow process. The upstream edition may remain open.

Before handoff, check `git diff --check` and both manifests, regenerate the local release and hashes when code changes, and document native limitations separately from passing mocks. Rehearse installation, privileged diagnostics and destructive maintenance only in a dedicated Windows profile or VM. Keep generated output in ignored folders. Publish XenFlow only on explicit request using the release workflow in docs/operations.md. Do not install over the original.
