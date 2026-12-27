use std::{
    collections::HashMap,
    mem::size_of,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, OnceLock,
    },
};
use windows::core::{GUID, PCWSTR, PWSTR};
use windows::Win32::Foundation::ERROR_SUCCESS;
use windows::Win32::System::Diagnostics::Etw::{
    ControlTraceW, EnableTraceEx2, OpenTraceW, ProcessTrace, StartTraceW, CONTROLTRACE_HANDLE,
    EVENT_CONTROL_CODE_ENABLE_PROVIDER, EVENT_RECORD, EVENT_TRACE_CONTROL_STOP,
    EVENT_TRACE_LOGFILEW, EVENT_TRACE_PROPERTIES, EVENT_TRACE_REAL_TIME_MODE,
    PROCESS_TRACE_MODE_EVENT_RECORD, PROCESS_TRACE_MODE_REAL_TIME,
};
const WNODE_FLAG_TRACED_GUID: u32 = 0x0002_0000;
const TRACE_LEVEL_INFORMATION: u8 = 4;
const ETW_SESSION_NAME: &str = "NotchFlowPersonalNetTrace";

// Microsoft-Windows-Kernel-Network: {7dd42a49-5329-4832-8dfd-43d979153a88}
const KERNEL_NETWORK_GUID: GUID = GUID::from_u128(0x7dd42a49_5329_4832_8dfd_43d979153a88);

// Event IDs from Microsoft-Windows-Kernel-Network
const EVT_TCPV4_SEND: u16 = 10;
const EVT_TCPV4_RECV: u16 = 11;
const EVT_TCPV6_SEND: u16 = 26;
const EVT_TCPV6_RECV: u16 = 27;
const EVT_UDPV4_SEND: u16 = 42;
const EVT_UDPV4_RECV: u16 = 43;
const EVT_UDPV6_SEND: u16 = 58;
const EVT_UDPV6_RECV: u16 = 59;

pub type Counts = Arc<Mutex<HashMap<u32, (u64, u64)>>>;
static ETW_COUNTERS: OnceLock<Counts> = OnceLock::new();

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn alloc_trace_properties(session_wide: &[u16]) -> (Vec<u64>, u32) {
    let props_size = size_of::<EVENT_TRACE_PROPERTIES>();
    let name_bytes = std::mem::size_of_val(session_wide);
    let total_bytes = props_size + name_bytes + 16;
    let qwords = total_bytes.div_ceil(8);
    let mut buf = vec![0u64; qwords];
    let props_ptr = buf.as_mut_ptr() as *mut EVENT_TRACE_PROPERTIES;
    unsafe {
        (*props_ptr).Wnode.BufferSize = (qwords * 8) as u32;
        (*props_ptr).Wnode.Flags = WNODE_FLAG_TRACED_GUID;
        (*props_ptr).Wnode.ClientContext = 1; // QPC timestamps
        (*props_ptr).LogFileMode = EVENT_TRACE_REAL_TIME_MODE;
        (*props_ptr).LoggerNameOffset = props_size as u32;
        let dst = (buf.as_mut_ptr() as *mut u8).add(props_size) as *mut u16;
        std::ptr::copy_nonoverlapping(session_wide.as_ptr(), dst, session_wide.len());
    }
    (buf, (qwords * 8) as u32)
}

unsafe extern "system" fn event_record_callback(record: *mut EVENT_RECORD) {
    if record.is_null() {
        return;
    }
    let rec = &*record;
    if rec.EventHeader.ProviderId != KERNEL_NETWORK_GUID {
        return;
    }
    let id = rec.EventHeader.EventDescriptor.Id;
    let is_send = matches!(
        id,
        EVT_TCPV4_SEND | EVT_TCPV6_SEND | EVT_UDPV4_SEND | EVT_UDPV6_SEND
    );
    let is_recv = matches!(
        id,
        EVT_TCPV4_RECV | EVT_TCPV6_RECV | EVT_UDPV4_RECV | EVT_UDPV6_RECV
    );
    if !is_send && !is_recv {
        return;
    }
    if rec.UserData.is_null() || rec.UserDataLength < 8 {
        return;
    }

    let data = std::slice::from_raw_parts(rec.UserData as *const u8, rec.UserDataLength as usize);
    let payload_pid = u32::from_le_bytes([data[0], data[1], data[2], data[3]]);
    let size = u32::from_le_bytes([data[4], data[5], data[6], data[7]]) as u64;
    if size == 0 {
        return;
    }

    let pid = if payload_pid != 0 {
        payload_pid
    } else {
        rec.EventHeader.ProcessId
    };
    if let Some(counters) = ETW_COUNTERS.get() {
        if let Ok(mut map) = counters.lock() {
            if map.len() >= 4096 && !map.contains_key(&pid) {
                return;
            }
            let entry = map.entry(pid).or_insert((0, 0));
            if is_recv {
                entry.0 = entry.0.saturating_add(size);
            } else {
                entry.1 = entry.1.saturating_add(size);
            }
        }
    }
}

pub fn start_etw_collector(counters: Counts, active: Arc<AtomicBool>) -> Option<Session> {
    let _ = ETW_COUNTERS.set(counters);
    let session_wide = to_wide_null(ETW_SESSION_NAME);

    let (mut start_buf, _) = alloc_trace_properties(&session_wide);
    let mut session_handle = CONTROLTRACE_HANDLE::default();
    let start_err = unsafe {
        StartTraceW(
            &mut session_handle,
            PCWSTR(session_wide.as_ptr()),
            start_buf.as_mut_ptr() as *mut EVENT_TRACE_PROPERTIES,
        )
    };
    if start_err != ERROR_SUCCESS {
        return None;
    }
    let session = Session(session_handle);
    let enable_err = unsafe {
        EnableTraceEx2(
            session_handle,
            &KERNEL_NETWORK_GUID,
            EVENT_CONTROL_CODE_ENABLE_PROVIDER.0,
            TRACE_LEVEL_INFORMATION,
            u64::MAX,
            0,
            0,
            None,
        )
    };
    if enable_err != ERROR_SUCCESS {
        return None;
    }

    let active_flag = Arc::clone(&active);

    std::thread::Builder::new()
        .name("notchflow-net-etw".into())
        .spawn(move || {
            let mut logger_name = to_wide_null(ETW_SESSION_NAME);
            let mut logfile = EVENT_TRACE_LOGFILEW {
                LoggerName: PWSTR(logger_name.as_mut_ptr()),
                ..Default::default()
            };
            logfile.Anonymous1.ProcessTraceMode =
                PROCESS_TRACE_MODE_REAL_TIME | PROCESS_TRACE_MODE_EVENT_RECORD;
            logfile.Anonymous2.EventRecordCallback = Some(event_record_callback);

            let trace_handle = unsafe { OpenTraceW(&mut logfile) };
            if trace_handle.Value == u64::MAX {
                active_flag.store(false, Ordering::SeqCst);
                return;
            }

            active_flag.store(true, Ordering::SeqCst);
            let handles = [trace_handle];
            let _ = unsafe { ProcessTrace(&handles, None, None) };
            unsafe {
                let _ = windows::Win32::System::Diagnostics::Etw::CloseTrace(trace_handle);
            }
            active_flag.store(false, Ordering::SeqCst);
        })
        .ok()?;
    Some(session)
}

pub struct Session(CONTROLTRACE_HANDLE);
impl Drop for Session {
    fn drop(&mut self) {
        let session_wide = to_wide_null(ETW_SESSION_NAME);
        let (mut stop_buf, _) = alloc_trace_properties(&session_wide);
        unsafe {
            let _ = ControlTraceW(
                self.0,
                PCWSTR::null(),
                stop_buf.as_mut_ptr() as *mut EVENT_TRACE_PROPERTIES,
                EVENT_TRACE_CONTROL_STOP,
            );
        }
    }
}
