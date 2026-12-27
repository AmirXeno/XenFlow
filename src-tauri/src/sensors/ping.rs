// ===== DEPENDENCIES / IMPORTS =====
use crate::sensors::types::{SensorAvailability, SensorReading, SensorSource};
use crate::storage::settings::PingMode;
use std::net::{Ipv4Addr, ToSocketAddrs};
use std::time::{Duration, Instant};

// ===== CONFIGURATION =====
const ICMP_TIMEOUT_MS: u32 = 2500;
const HTTP_TIMEOUT_MS: u64 = 3000;
const TCP_TIMEOUT_MS: u64 = 2500;

// ===== HELPERS =====
pub fn extract_ping_host(target: &str) -> String {
    let trimmed = target.trim();
    if let Some((host, port_str)) = trimmed.rsplit_once(':') {
        if !host.is_empty() && port_str.parse::<u16>().is_ok() {
            return host.trim_matches(['[', ']']).to_string();
        }
    }
    trimmed.to_string()
}

fn resolve_ipv4(host: &str) -> Result<Ipv4Addr, String> {
    if let Ok(ip) = host.parse::<Ipv4Addr>() {
        return Ok(ip);
    }
    (host, 80)
        .to_socket_addrs()
        .map_err(|e| format!("DNS resolve failed: {e}"))?
        .find_map(|addr| match addr {
            std::net::SocketAddr::V4(v4) => Some(*v4.ip()),
            _ => None,
        })
        .ok_or_else(|| "No IPv4 address resolved".into())
}

// ===== CORE LOGIC =====
pub fn run_ping_probe(mode: PingMode, target: &str) -> (String, SensorReading<f64>) {
    let host = extract_ping_host(target);
    let (method, result) = match mode {
        PingMode::Auto => match icmp_ping(&host, ICMP_TIMEOUT_MS) {
            Ok(ms) => ("ICMP", Ok(ms)),
            Err(_) => ("TCP", tcp_ping(target, TCP_TIMEOUT_MS)),
        },
        PingMode::Icmp => ("ICMP", icmp_ping(&host, ICMP_TIMEOUT_MS)),
        PingMode::HttpProxy => {
            let scheme = if target.ends_with(":443") {
                "https"
            } else {
                "http"
            };
            (
                "HTTP HEAD",
                http_proxy_ping(&format!("{scheme}://{target}/"), HTTP_TIMEOUT_MS),
            )
        }
        PingMode::Tcp => ("TCP", tcp_ping(target, TCP_TIMEOUT_MS)),
    };
    (
        method.into(),
        match result {
            Ok(ms) => SensorReading::ok(ms, "ms", SensorSource::Win32Api),
            Err(err) => SensorReading::missing(
                "ms",
                SensorAvailability::TemporarilyFailed,
                SensorSource::Win32Api,
                Some(err),
            ),
        },
    )
}

type Measurement = (PingMode, String, String, SensorReading<f64>);

/// A single worker owns blocking DNS and probes. Slow lookups never queue more jobs.
pub struct Probe {
    rx: Option<std::sync::mpsc::Receiver<Measurement>>,
    config: Option<(PingMode, String)>,
    last: Option<(String, SensorReading<f64>)>,
    started: Option<Instant>,
    obsolete: bool,
}
impl Probe {
    pub fn new() -> Self {
        Self {
            rx: None,
            config: None,
            last: None,
            started: None,
            obsolete: false,
        }
    }
    pub fn tick(
        &mut self,
        mode: PingMode,
        target: &str,
        enabled: bool,
    ) -> (Option<String>, SensorReading<f64>) {
        let now = Instant::now();
        let config = enabled.then(|| (mode, target.to_owned()));
        if self.config != config {
            self.last = None;
            self.obsolete = self.rx.is_some();
            self.config = config;
            if self.rx.is_none() {
                self.started = None
            }
        }
        if let Some(rx) = &self.rx {
            use std::sync::mpsc::TryRecvError;
            match rx.try_recv() {
                Ok((m, t, method, reading)) => {
                    if !self.obsolete
                        && enabled
                        && m == mode
                        && target == t
                        && self.started.is_some_and(|s| s.elapsed().as_secs() < 8)
                    {
                        self.last = Some((method, reading));
                    }
                    self.rx = None;
                }
                Err(TryRecvError::Disconnected) => self.rx = None,
                Err(TryRecvError::Empty) => {}
            }
        }
        if enabled
            && self.rx.is_none()
            && self
                .started
                .is_none_or(|t| t.elapsed() >= Duration::from_secs(2))
        {
            let (tx, rx) = std::sync::mpsc::sync_channel(1);
            let dest = target.to_owned();
            self.obsolete = false;
            self.started = Some(now);
            self.rx = Some(rx);
            tauri::async_runtime::spawn_blocking(move || {
                let (method, result) = run_ping_probe(mode, &dest);
                let _ = tx.send((mode, dest, method, result));
            });
        }
        if let Some((method, value)) = &self.last {
            if chrono::Utc::now().timestamp_millis() - value.updated_at_ms < 8000 {
                return (Some(method.clone()), value.clone());
            }
        }
        let status = if !enabled {
            "Off"
        } else if self.last.is_some() || self.started.is_some_and(|s| s.elapsed().as_secs() >= 8) {
            "Stale"
        } else {
            "Measuring"
        };
        (
            None,
            SensorReading::missing(
                "ms",
                SensorAvailability::Unavailable,
                SensorSource::Win32Api,
                Some(status.into()),
            ),
        )
    }
}

/// Native Win32 ICMP Echo (`IcmpSendEcho`) — works without admin rights and bypasses
/// Proxifier TCP/Winsock hooking on direct connections and TUN-based VPNs.
#[cfg(windows)]
pub fn icmp_ping(host: &str, timeout_ms: u32) -> Result<f64, String> {
    use windows::Win32::NetworkManagement::IpHelper::{
        IcmpCloseHandle, IcmpCreateFile, IcmpSendEcho, ICMP_ECHO_REPLY,
    };

    let ip = resolve_ipv4(host)?;
    // Windows expects IPv4 address in network byte order stored inside a u32.
    let dest_addr = u32::from_ne_bytes(ip.octets());
    let send_data = b"NF";
    let mut reply_buf = vec![0u8; std::mem::size_of::<ICMP_ECHO_REPLY>() + send_data.len() + 32];

    unsafe {
        let handle = IcmpCreateFile().map_err(|e| format!("IcmpCreateFile failed: {e}"))?;
        let count = IcmpSendEcho(
            handle,
            dest_addr,
            send_data.as_ptr() as *const _,
            send_data.len() as u16,
            None,
            reply_buf.as_mut_ptr() as *mut _,
            reply_buf.len() as u32,
            timeout_ms,
        );
        let _ = IcmpCloseHandle(handle);

        if count == 0 {
            return Err("ICMP echo timed out".into());
        }
        let reply = &*(reply_buf.as_ptr() as *const ICMP_ECHO_REPLY);
        if reply.Status != 0 {
            return Err(format!("ICMP status {}", reply.Status));
        }
        Ok(reply.RoundTripTime as f64)
    }
}

#[cfg(not(windows))]
pub fn icmp_ping(_host: &str, _timeout_ms: u32) -> Result<f64, String> {
    Err("ICMP ping not implemented on this platform".into())
}

/// End-to-end HTTP HEAD RTT probe — measures real latency through Proxifier/HTTP proxies.
pub fn http_proxy_ping(url: &str, timeout_ms: u64) -> Result<f64, String> {
    let agent = ureq::AgentBuilder::new()
        .timeout(Duration::from_millis(timeout_ms))
        .redirects(0)
        .build();
    let start = Instant::now();
    let resp = agent.head(url).call();
    let elapsed_ms = start.elapsed().as_secs_f64() * 1000.0;
    match resp {
        Ok(_) | Err(ureq::Error::Status(_, _)) => Ok(elapsed_ms),
        Err(e) => Err(format!("HTTP probe failed: {e}")),
    }
}

pub fn tcp_ping(target: &str, timeout_ms: u64) -> Result<f64, String> {
    let addr = target
        .to_socket_addrs()
        .map_err(|e| format!("Invalid TCP target: {e}"))?
        .next()
        .ok_or_else(|| "Target resolved to no address".to_string())?;
    let start = Instant::now();
    std::net::TcpStream::connect_timeout(&addr, Duration::from_millis(timeout_ms))
        .map_err(|e| format!("TCP connect failed: {e}"))?;
    Ok(start.elapsed().as_secs_f64() * 1000.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_host_from_target_with_or_without_port() {
        assert_eq!(extract_ping_host("1.1.1.1:443"), "1.1.1.1");
        assert_eq!(extract_ping_host("8.8.8.8"), "8.8.8.8");
        assert_eq!(extract_ping_host("dns.google:443"), "dns.google");
    }

    #[cfg(windows)]
    #[test]
    fn native_icmp_ping_succeeds_against_loopback() {
        let rtt = icmp_ping("127.0.0.1", 1000).expect("loopback icmp");
        assert!((0.0..1000.0).contains(&rtt));
    }

    #[test]
    fn disabled_probe_drops_inflight_reading_even_on_reenable() {
        let mut probe = Probe::new();
        let (tx, rx) = std::sync::mpsc::channel();
        probe.rx = Some(rx);
        probe.started = Some(Instant::now());
        probe.config = Some((PingMode::Tcp, "localhost:80".into()));
        let (_, off) = probe.tick(PingMode::Tcp, "localhost:80", false);
        assert_eq!(off.error.as_deref(), Some("Off"));
        tx.send((
            PingMode::Tcp,
            "localhost:80".into(),
            "TCP".into(),
            SensorReading::ok(42., "ms", SensorSource::Win32Api),
        ))
        .unwrap();
        let (_, value) = probe.tick(PingMode::Tcp, "localhost:80", true);
        assert_eq!(value.value, None);
        assert_eq!(value.error.as_deref(), Some("Measuring"));
    }
    #[test]
    fn slow_probe_marks_stale_without_queuing_a_second_worker() {
        let mut probe = Probe::new();
        let (_tx, rx) = std::sync::mpsc::channel();
        probe.rx = Some(rx);
        probe.started = Some(Instant::now() - Duration::from_secs(10));
        probe.config = Some((PingMode::Icmp, "localhost:80".into()));
        let (_, value) = probe.tick(PingMode::Icmp, "localhost:80", true);
        assert_eq!(value.error.as_deref(), Some("Stale"));
        assert!(probe.rx.is_some());
    }
}
