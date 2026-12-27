//! Fixed Windows protocol. A normal build has no approved monitor image.
use std::{
    collections::HashMap,
    mem::size_of,
    os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle},
    path::{Path, PathBuf},
    ptr::{null, null_mut},
    time::{Duration, Instant},
};
use windows_sys::Win32::{
    Foundation::*,
    Security::{Authorization::*, WinTrust::*, SECURITY_ATTRIBUTES},
    Storage::FileSystem::*,
    System::{Pipes::*, Threading::*},
    UI::Shell::*,
};
const APPROVED: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/approved-monitor"));
pub const MAGIC: &[u8; 8] = b"NFP140v1";
const MAX: usize = 24 + 4096 * 20;
type Bytes = HashMap<u32, (u64, u64)>;
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}
fn name(pid: u32) -> Vec<u16> {
    wide(&format!(r"\\.\pipe\NotchFlowPersonal-v1-{pid}"))
}
fn trusted(path: &Path) -> bool {
    let path = wide(&path.to_string_lossy());
    let mut info = WINTRUST_FILE_INFO {
        cbStruct: size_of::<WINTRUST_FILE_INFO>() as u32,
        pcwszFilePath: path.as_ptr(),
        ..Default::default()
    };
    let mut data = WINTRUST_DATA {
        cbStruct: size_of::<WINTRUST_DATA>() as u32,
        dwUIChoice: WTD_UI_NONE,
        dwUnionChoice: WTD_CHOICE_FILE,
        Anonymous: WINTRUST_DATA_0 { pFile: &mut info },
        dwProvFlags: WTD_CACHE_ONLY_URL_RETRIEVAL,
        ..Default::default()
    };
    let mut action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
    unsafe {
        WinVerifyTrust(
            INVALID_HANDLE_VALUE,
            &mut action,
            (&mut data as *mut WINTRUST_DATA).cast(),
        ) == 0
    }
}
fn binaries() -> Option<(PathBuf, PathBuf)> {
    let mut ptr = null_mut();
    let base = unsafe {
        if SHGetKnownFolderPath(&FOLDERID_ProgramFilesX64, 0, null_mut(), &mut ptr) != 0 {
            return None;
        }
        let mut len = 0;
        while *ptr.add(len) != 0 {
            len += 1
        }
        let path = String::from_utf16_lossy(std::slice::from_raw_parts(ptr, len));
        windows_sys::Win32::System::Com::CoTaskMemFree(ptr.cast());
        PathBuf::from(path).join("NotchFlow Personal")
    };
    let app = base.join("notchflow-personal.exe");
    let monitor = base.join("notchflow-monitor.exe");
    if !trusted(&app) || !trusted(&monitor) {
        return None;
    }
    Some((app, monitor))
}
fn approved() -> Option<PathBuf> {
    if APPROVED.is_empty() {
        return None;
    }
    let (app, monitor) = binaries()?;
    if app != std::env::current_exe().ok()? || std::fs::read(&monitor).ok()? != APPROVED {
        return None;
    }
    Some(monitor)
}
pub fn available() -> bool {
    approved().is_some()
}

fn server() -> Option<OwnedHandle> {
    // The creating user owns the pipe. Reject remote clients, secondary instances and unknown PIDs.
    let mut sd = null_mut();
    unsafe {
        if ConvertStringSecurityDescriptorToSecurityDescriptorW(
            wide("D:P(A;;GRGW;;;OW)").as_ptr(),
            1,
            &mut sd,
            null_mut(),
        ) == 0
        {
            return None;
        }
        let access = SECURITY_ATTRIBUTES {
            nLength: size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor: sd,
            bInheritHandle: 0,
        };
        let pipe = CreateNamedPipeW(
            name(std::process::id()).as_ptr(),
            PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
            PIPE_TYPE_MESSAGE | PIPE_READMODE_MESSAGE | PIPE_REJECT_REMOTE_CLIENTS | PIPE_NOWAIT,
            1,
            128,
            MAX as u32,
            0,
            &access,
        );
        LocalFree(sd);
        if pipe == INVALID_HANDLE_VALUE {
            return None;
        }
        Some(OwnedHandle::from_raw_handle(pipe))
    }
}
pub fn connect(parent: u32) -> Option<OwnedHandle> {
    let (app, monitor) = binaries()?;
    if std::env::current_exe().ok()? != monitor {
        return None;
    }
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, parent);
        if handle.is_null() {
            return None;
        }
        let handle = OwnedHandle::from_raw_handle(handle);
        let mut path = vec![0u16; 32768];
        let mut len = path.len() as u32;
        if QueryFullProcessImageNameW(handle.as_raw_handle(), 0, path.as_mut_ptr(), &mut len) == 0
            || Path::new(&String::from_utf16_lossy(&path[..len as usize])) != app
        {
            return None;
        }
        let h = CreateFileW(
            name(parent).as_ptr(),
            GENERIC_READ | GENERIC_WRITE,
            0,
            null(),
            OPEN_EXISTING,
            SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION,
            null_mut(),
        );
        if h == INVALID_HANDLE_VALUE {
            return None;
        }
        let pipe = OwnedHandle::from_raw_handle(h);
        let mut pid = 0;
        let mut session = 0;
        let mut other = 0;
        if GetNamedPipeServerProcessId(h, &mut pid) == 0
            || pid != parent
            || GetNamedPipeServerSessionId(h, &mut session) == 0
            || GetNamedPipeClientSessionId(h, &mut other) == 0
            || session != other
        {
            return None;
        }
        if SetNamedPipeHandleState(h, &(PIPE_READMODE_MESSAGE | PIPE_NOWAIT), null(), null()) == 0 {
            return None;
        }
        Some(pipe)
    }
}
pub fn send(pipe: &OwnedHandle, bytes: &[u8]) -> bool {
    let mut count = 0;
    unsafe {
        WriteFile(
            pipe.as_raw_handle(),
            bytes.as_ptr(),
            bytes.len() as u32,
            &mut count,
            null_mut(),
        ) != 0
            && count as usize == bytes.len()
    }
}
pub fn read(pipe: &OwnedHandle) -> Option<Vec<u8>> {
    let mut buf = vec![0; MAX];
    let mut n = 0;
    unsafe {
        if ReadFile(
            pipe.as_raw_handle(),
            buf.as_mut_ptr(),
            MAX as u32,
            &mut n,
            null_mut(),
        ) == 0
        {
            return None;
        }
    }
    buf.truncate(n as usize);
    Some(buf)
}
#[derive(Default)]
pub struct Client {
    pipe: Option<OwnedHandle>,
    last: Option<Instant>,
}
impl Client {
    pub fn stop(&mut self) {
        *self = Self::default()
    }
    pub fn running(&self) -> bool {
        self.pipe.is_some()
    }
    pub fn start(&mut self) -> Result<(), String> {
        self.stop();
        let image = approved().ok_or("Verified monitoring package unavailable")?;
        let pipe = server().ok_or("Could not create private monitoring channel")?;
        let path = wide(&image.to_string_lossy());
        let args = wide(&std::process::id().to_string());
        let verb = wide("runas");
        let mut launch = SHELLEXECUTEINFOW {
            cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
            fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_FLAG_NO_UI,
            lpVerb: verb.as_ptr(),
            lpFile: path.as_ptr(),
            lpParameters: args.as_ptr(),
            ..Default::default()
        };
        unsafe {
            if ShellExecuteExW(&mut launch) == 0 || launch.hProcess.is_null() {
                return Err("Monitoring cancelled or unavailable".into());
            }
            let child = OwnedHandle::from_raw_handle(launch.hProcess);
            let start = Instant::now();
            while start.elapsed() < Duration::from_secs(8) {
                let h = pipe.as_raw_handle();
                if ConnectNamedPipe(h, null_mut()) != 0 || GetLastError() == ERROR_PIPE_CONNECTED {
                    let mut pid = 0;
                    if GetNamedPipeClientProcessId(h, &mut pid) == 0
                        || pid == 0
                        || pid != GetProcessId(child.as_raw_handle())
                    {
                        return Err("Unexpected monitor process".into());
                    }
                    if !send(&pipe, MAGIC) {
                        break;
                    }
                    self.pipe = Some(pipe);
                    self.last = Some(Instant::now());
                    return Ok(());
                }
                std::thread::sleep(Duration::from_millis(40));
            }
        }
        Err("Monitor did not connect".into())
    }
    pub fn sample(&mut self) -> Option<(f64, Bytes)> {
        let pipe = self.pipe.as_ref()?;
        if self.last?.elapsed() > Duration::from_secs(3) || !send(pipe, MAGIC) {
            self.stop();
            return None;
        }
        self.last = Some(Instant::now());
        let mut result = None;
        for _ in 0..4 {
            let Some(data) = read(pipe) else { break };
            let Some((dt, map)) = parse(&data, now()) else {
                self.stop();
                return None;
            };
            let (total, combined) = result.get_or_insert_with(|| (0., Bytes::new()));
            *total += dt;
            for (pid, (rx, tx)) in map {
                let entry = combined.entry(pid).or_default();
                entry.0 = entry.0.saturating_add(rx);
                entry.1 = entry.1.saturating_add(tx);
            }
        }
        result
    }
}
pub fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
fn parse(buf: &[u8], time: u64) -> Option<(f64, Bytes)> {
    if buf.len() < 24
        || buf.len() > MAX
        || !(buf.len() - 24).is_multiple_of(20)
        || &buf[..8] != MAGIC
    {
        return None;
    }
    let ts = u64::from_le_bytes(buf[8..16].try_into().ok()?);
    let ms = u64::from_le_bytes(buf[16..24].try_into().ok()?);
    if time.checked_sub(ts)? > 2500 || !(700..=2500).contains(&ms) {
        return None;
    }
    let mut map = Bytes::new();
    for row in buf[24..].chunks_exact(20) {
        let pid = u32::from_le_bytes(row[..4].try_into().ok()?);
        if map
            .insert(
                pid,
                (
                    u64::from_le_bytes(row[4..12].try_into().ok()?),
                    u64::from_le_bytes(row[12..20].try_into().ok()?),
                ),
            )
            .is_some()
        {
            return None;
        }
    }
    Some((ms as f64 / 1000., map))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn unsigned_is_disabled() {
        if APPROVED.is_empty() {
            assert!(!available());
            assert!(Client::default().start().is_err())
        }
    }
    #[test]
    fn reject_stale_malformed_or_wrong_protocol() {
        let mut buf = MAGIC.to_vec();
        buf.extend(1100u64.to_le_bytes());
        buf.extend(900u64.to_le_bytes());
        assert!(parse(&buf, 1200).is_some());
        assert!(parse(&buf, 1099).is_none());
        assert!(parse(&buf, 4200).is_none());
        buf.push(1);
        assert!(parse(&buf, 1200).is_none());
        buf.pop();
        buf[0] = 0;
        assert!(parse(&buf, 1200).is_none());
    }
}
