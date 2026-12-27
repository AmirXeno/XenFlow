// ===== DEPENDENCIES / IMPORTS =====
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::time::Instant;

// ===== CONFIGURATION =====
pub const MANUAL_COOLDOWN_SECS: u64 = 5;
const MIN_AUTO_COOLDOWN_SECS: u64 = 30;
#[cfg(windows)]
const POST_CLEAN_SETTLE_MS: u64 = 80;

const PROTECTED_PROCESS_NAMES: &[&str] = &[
    "system",
    "system idle process",
    "registry",
    "memory compression",
    "smss.exe",
    "csrss.exe",
    "wininit.exe",
    "services.exe",
    "lsass.exe",
    "dwm.exe",
    "winlogon.exe",
    "fontdrvhost.exe",
    "svchost.exe",
    "xenflow.exe",
    "xenflow-monitor.exe",
];

// ===== TYPES / ENUMS / INTERFACES =====
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RamCleanTrigger {
    Manual,
    Auto,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RamCleanResult {
    pub before_used_bytes: u64,
    pub after_used_bytes: u64,
    pub freed_bytes: u64,
    pub trimmed_processes: u32,
    pub standby_purged: bool,
    pub elevated: bool,
    pub duration_ms: u64,
    pub triggered_by: RamCleanTrigger,
    pub timestamp_ms: i64,
}

#[derive(Debug, Default)]
pub struct RamCleanerState {
    in_progress: bool,
    last_manual_clean: Option<Instant>,
    last_auto_clean: Option<Instant>,
}

impl RamCleanerState {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn try_begin(
        &mut self,
        trigger: RamCleanTrigger,
        now: Instant,
        auto_cooldown_secs: u64,
    ) -> Result<(), String> {
        if self.in_progress {
            return Err("RAM optimization is already in progress".into());
        }

        match trigger {
            RamCleanTrigger::Manual => {
                if let Some(last) = self.last_manual_clean.max(self.last_auto_clean) {
                    let elapsed = now.saturating_duration_since(last).as_secs();
                    if elapsed < MANUAL_COOLDOWN_SECS {
                        let remaining = MANUAL_COOLDOWN_SECS - elapsed;
                        return Err(format!(
                            "Please wait {remaining}s before cleaning RAM again"
                        ));
                    }
                }
            }
            RamCleanTrigger::Auto => {
                let effective_cooldown = auto_cooldown_secs.max(MIN_AUTO_COOLDOWN_SECS);
                if let Some(last) = self.last_auto_clean {
                    let elapsed = now.saturating_duration_since(last).as_secs();
                    if elapsed < effective_cooldown {
                        return Err("Auto-clean cooldown active".into());
                    }
                }
                if let Some(last_manual) = self.last_manual_clean {
                    let elapsed = now.saturating_duration_since(last_manual).as_secs();
                    if elapsed < effective_cooldown {
                        return Err("Manual clean ran recently".into());
                    }
                }
            }
        }

        self.in_progress = true;
        Ok(())
    }

    pub fn finish(&mut self, trigger: RamCleanTrigger, now: Instant) {
        self.in_progress = false;
        match trigger {
            RamCleanTrigger::Manual => self.last_manual_clean = Some(now),
            RamCleanTrigger::Auto => self.last_auto_clean = Some(now),
        }
    }

    pub fn release_without_timestamp(&mut self) {
        self.in_progress = false;
    }
}

// ===== HELPERS =====
pub fn is_protected_process(pid: u32, current_pid: u32, exe_name: &str) -> bool {
    if pid == 0 || pid == 4 || pid == current_pid {
        return true;
    }
    let lower = exe_name.trim().to_ascii_lowercase();
    PROTECTED_PROCESS_NAMES.iter().any(|p| *p == lower)
}

fn skip_trim(pid: u32, current: u32, foreground: u32, name: &str, exclusions: &[String]) -> bool {
    pid == foreground
        || is_protected_process(pid, current, name)
        || (!exclusions.is_empty() && exclusions.contains(&name.to_lowercase()))
}

pub fn compute_freed_bytes(before_used: u64, after_used: u64) -> u64 {
    before_used.saturating_sub(after_used)
}

// ===== CORE LOGIC =====
pub fn clean_ram_demo(trigger: RamCleanTrigger) -> RamCleanResult {
    let start = Instant::now();
    let before = 8_589_934_592_u64; // 8.0 GiB
    let freed = 1_288_490_188_u64; // ~1.2 GiB
    let after = before.saturating_sub(freed);
    RamCleanResult {
        before_used_bytes: before,
        after_used_bytes: after,
        freed_bytes: freed,
        trimmed_processes: 18,
        standby_purged: false,
        elevated: false,
        duration_ms: start.elapsed().as_millis() as u64,
        triggered_by: trigger,
        timestamp_ms: Utc::now().timestamp_millis(),
    }
}

#[cfg(windows)]
pub fn execute_ram_clean(
    trigger: RamCleanTrigger,
    skip_foreground: bool,
    exclusions: &[String],
) -> RamCleanResult {
    use std::time::Duration;

    let start = Instant::now();
    let before_used_bytes = win32::read_used_memory_bytes();
    let trimmed_processes = win32::trim_user_working_sets(skip_foreground, exclusions);
    let elevated = win32::is_process_elevated();
    let standby_purged = false;

    // Allow Windows memory manager a brief window to reflect reclaimed pages.
    std::thread::sleep(Duration::from_millis(POST_CLEAN_SETTLE_MS));
    let after_used_bytes = win32::read_used_memory_bytes();
    let freed_bytes = if after_used_bytes == 0 {
        0
    } else {
        compute_freed_bytes(before_used_bytes, after_used_bytes)
    };

    RamCleanResult {
        before_used_bytes,
        after_used_bytes,
        freed_bytes,
        trimmed_processes,
        standby_purged,
        elevated,
        duration_ms: start.elapsed().as_millis() as u64,
        triggered_by: trigger,
        timestamp_ms: Utc::now().timestamp_millis(),
    }
}

#[cfg(not(windows))]
pub fn execute_ram_clean(
    trigger: RamCleanTrigger,
    _skip_foreground: bool,
    _exclusions: &[String],
) -> RamCleanResult {
    let start = Instant::now();
    RamCleanResult {
        before_used_bytes: 0,
        after_used_bytes: 0,
        freed_bytes: 0,
        trimmed_processes: 0,
        standby_purged: false,
        elevated: false,
        duration_ms: start.elapsed().as_millis() as u64,
        triggered_by: trigger,
        timestamp_ms: Utc::now().timestamp_millis(),
    }
}

#[cfg(windows)]
mod win32 {
    use super::skip_trim;
    use std::ffi::c_void;
    use std::mem::size_of;
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows::Win32::System::ProcessStatus::EmptyWorkingSet;
    use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    use windows::Win32::System::Threading::{
        GetCurrentProcess, OpenProcess, OpenProcessToken, PROCESS_QUERY_LIMITED_INFORMATION,
        PROCESS_SET_QUOTA,
    };
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

    /// RAII wrapper ensuring every Win32 HANDLE is closed on all exit paths.
    struct OwnedHandle(HANDLE);

    impl OwnedHandle {
        fn raw(&self) -> HANDLE {
            self.0
        }
    }

    impl Drop for OwnedHandle {
        fn drop(&mut self) {
            if !self.0.is_invalid() {
                unsafe {
                    let _ = CloseHandle(self.0);
                }
            }
        }
    }

    pub fn read_used_memory_bytes() -> u64 {
        let mut ms = MEMORYSTATUSEX {
            dwLength: size_of::<MEMORYSTATUSEX>() as u32,
            ..Default::default()
        };
        if unsafe { GlobalMemoryStatusEx(&mut ms) }.is_ok() && ms.ullTotalPhys > 0 {
            return ms.ullTotalPhys.saturating_sub(ms.ullAvailPhys);
        }
        0
    }

    fn utf16_null_terminated_to_string(buf: &[u16]) -> String {
        let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        String::from_utf16_lossy(&buf[..len])
    }

    pub fn trim_user_working_sets(skip_foreground: bool, exclusions: &[String]) -> u32 {
        let mut foreground = 0;
        if skip_foreground {
            unsafe {
                let hwnd = GetForegroundWindow();
                if !hwnd.is_invalid() {
                    GetWindowThreadProcessId(hwnd, Some(&mut foreground));
                }
            }
        }
        let current_pid = std::process::id();
        let Ok(snap_raw) = (unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }) else {
            return 0;
        };
        let snapshot = OwnedHandle(snap_raw);

        let mut entry = PROCESSENTRY32W {
            dwSize: size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };

        let mut trimmed: u32 = 0;
        if unsafe { Process32FirstW(snapshot.raw(), &mut entry) }.is_err() {
            return 0;
        }

        loop {
            let pid = entry.th32ProcessID;
            let exe_name = utf16_null_terminated_to_string(&entry.szExeFile);

            if !skip_trim(pid, current_pid, foreground, &exe_name, exclusions) && trim_pid(pid) {
                trimmed = trimmed.saturating_add(1);
            }

            if unsafe { Process32NextW(snapshot.raw(), &mut entry) }.is_err() {
                break;
            }
        }

        trimmed
    }

    fn trim_pid(pid: u32) -> bool {
        let access = PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_QUOTA;
        let Ok(raw) = (unsafe { OpenProcess(access, false, pid) }) else {
            return false;
        };
        let handle = OwnedHandle(raw);
        unsafe { EmptyWorkingSet(handle.raw()) }.is_ok()
    }

    #[test]
    fn trims_only_a_disposable_child_in_this_test() {
        use std::os::windows::process::CommandExt;
        use std::process::{Command, Stdio};
        // Hold the child open with a pipe. Never enumerate desktop processes in tests.
        let mut child = Command::new("cmd.exe")
            .args(["/D", "/Q"])
            .creation_flags(0x08000000)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let ok = trim_pid(child.id());
        drop(child.stdin.take());
        child.wait().unwrap();
        assert!(ok);
    }

    pub fn is_process_elevated() -> bool {
        let mut token_raw = HANDLE::default();
        if unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token_raw) }.is_err() {
            return false;
        }
        let token = OwnedHandle(token_raw);

        let mut elevation = TOKEN_ELEVATION::default();
        let mut return_len: u32 = 0;
        let ok = unsafe {
            GetTokenInformation(
                token.raw(),
                TokenElevation,
                Some(&mut elevation as *mut TOKEN_ELEVATION as *mut c_void),
                size_of::<TOKEN_ELEVATION>() as u32,
                &mut return_len,
            )
        };
        ok.is_ok() && elevation.TokenIsElevated != 0
    }
}

// ===== TESTS =====
#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn honors_exclusions_and_foreground() {
        let excluded = vec!["game.exe".to_string()];
        assert!(skip_trim(72, 10, 72, "app.exe", &excluded));
        assert!(skip_trim(80, 10, 72, "Game.EXE", &excluded));
        assert!(!skip_trim(80, 10, 72, "othergame.exe", &excluded));
    }

    #[test]
    fn protected_processes_and_self_are_skipped() {
        let self_pid = 4242;
        assert!(is_protected_process(0, self_pid, "Idle"));
        assert!(is_protected_process(4, self_pid, "System"));
        assert!(is_protected_process(self_pid, self_pid, "xenflow.exe"));
        assert!(is_protected_process(100, self_pid, "CSRSS.EXE"));
        assert!(is_protected_process(101, self_pid, "lsass.exe"));
        assert!(is_protected_process(102, self_pid, "dwm.exe"));
        assert!(is_protected_process(103, self_pid, "Memory Compression"));
        assert!(is_protected_process(104, self_pid, "services.exe"));
        assert!(is_protected_process(105, self_pid, "smss.exe"));
        assert!(is_protected_process(106, self_pid, "wininit.exe"));
        assert!(!is_protected_process(5000, self_pid, "chrome.exe"));
        assert!(!is_protected_process(5001, self_pid, "notepad.exe"));
    }

    #[test]
    fn manual_cooldown_blocks_rapid_repeat_and_allows_after_5s() {
        let mut state = RamCleanerState::new();
        let t0 = Instant::now();

        assert!(state.try_begin(RamCleanTrigger::Manual, t0, 120).is_ok());
        state.finish(RamCleanTrigger::Manual, t0);

        let err = state
            .try_begin(RamCleanTrigger::Manual, t0 + Duration::from_secs(2), 120)
            .unwrap_err();
        assert!(err.contains("3s"));

        assert!(state
            .try_begin(RamCleanTrigger::Manual, t0 + Duration::from_secs(5), 120)
            .is_ok());
    }

    #[test]
    fn auto_cooldown_respects_configured_duration() {
        let mut state = RamCleanerState::new();
        let t0 = Instant::now();

        assert!(state.try_begin(RamCleanTrigger::Auto, t0, 120).is_ok());
        state.finish(RamCleanTrigger::Auto, t0);

        assert!(state
            .try_begin(RamCleanTrigger::Auto, t0 + Duration::from_secs(60), 120)
            .is_err());
        assert!(state
            .try_begin(RamCleanTrigger::Auto, t0 + Duration::from_secs(120), 120)
            .is_ok());
    }

    #[test]
    fn auto_clean_respects_minimum_cooldown_and_recent_manual_clean() {
        let mut state = RamCleanerState::new();
        let t0 = Instant::now();

        assert!(state.try_begin(RamCleanTrigger::Manual, t0, 10).is_ok());
        state.finish(RamCleanTrigger::Manual, t0);

        assert!(state
            .try_begin(RamCleanTrigger::Auto, t0 + Duration::from_secs(2), 10)
            .is_err());
        assert!(state
            .try_begin(RamCleanTrigger::Auto, t0 + Duration::from_secs(6), 10)
            .is_err());
        assert!(state
            .try_begin(RamCleanTrigger::Auto, t0 + Duration::from_secs(30), 10)
            .is_ok());
        state.finish(RamCleanTrigger::Auto, t0 + Duration::from_secs(30));

        // Auto cooldown is clamped internally to at least 30s even if caller passes 10s.
        assert!(state
            .try_begin(RamCleanTrigger::Auto, t0 + Duration::from_secs(50), 10)
            .is_err());
        assert!(state
            .try_begin(RamCleanTrigger::Auto, t0 + Duration::from_secs(60), 10)
            .is_ok());
    }

    #[test]
    fn concurrent_clean_is_rejected_while_in_progress() {
        let mut state = RamCleanerState::new();
        let t0 = Instant::now();

        assert!(state.try_begin(RamCleanTrigger::Manual, t0, 120).is_ok());
        assert!(state.try_begin(RamCleanTrigger::Auto, t0, 120).is_err());
        assert!(state.try_begin(RamCleanTrigger::Manual, t0, 120).is_err());

        state.release_without_timestamp();
        assert!(state.try_begin(RamCleanTrigger::Manual, t0, 120).is_ok());
    }

    #[test]
    fn freed_bytes_saturates_to_zero_when_ram_increases() {
        assert_eq!(compute_freed_bytes(10_000, 7_500), 2_500);
        assert_eq!(compute_freed_bytes(7_500, 10_000), 0);
        assert_eq!(compute_freed_bytes(0, 0), 0);
    }

    #[test]
    fn demo_clean_returns_valid_result() {
        let result = clean_ram_demo(RamCleanTrigger::Manual);
        assert_eq!(result.triggered_by, RamCleanTrigger::Manual);
        assert!(result.freed_bytes > 0);
        assert_eq!(
            result.before_used_bytes - result.after_used_bytes,
            result.freed_bytes
        );
        assert!(result.trimmed_processes > 0);
        assert!(!result.standby_purged);
        assert!(!result.elevated);
        assert!(result.timestamp_ms > 0);
    }
}
