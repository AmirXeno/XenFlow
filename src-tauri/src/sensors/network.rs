use crate::sensors::types::{
    compute_rate_bps, NetworkInterfaceMetrics as Nic, SensorAvailability, SensorReading,
    SensorSource,
};
use std::collections::HashMap;
use std::time::Instant;

struct Counter {
    id: String,
    name: String,
    kind: String,
    up: bool,
    physical: bool,
    route: bool,
    rx: u64,
    tx: u64,
}

pub struct NetworkCollector {
    previous: HashMap<String, (Instant, u64, u64)>,
    preferred: Option<String>,
}

impl NetworkCollector {
    pub fn new() -> Self {
        Self {
            previous: HashMap::new(),
            preferred: None,
        }
    }

    pub fn collect(&mut self) -> Vec<Nic> {
        self.sample(counters(), Instant::now())
    }

    // One cumulative read per interface. Discovery never changes the rate baseline.
    fn sample(&mut self, mut rows: Vec<Counter>, now: Instant) -> Vec<Nic> {
        rows.sort_by_key(|r| {
            (
                !r.up,
                !r.physical,
                !r.route,
                self.preferred.as_ref() != Some(&r.id),
                r.id.clone(),
            )
        });
        self.preferred = rows.iter().find(|r| r.up).map(|r| r.id.clone());
        let mut old = std::mem::take(&mut self.previous);
        rows.into_iter()
            .map(|r| {
                let prev = old.remove(&r.id);
                if r.up {
                    self.previous.insert(r.id.clone(), (now, r.rx, r.tx));
                }
                let valid = prev.filter(|(t, rx, tx)| {
                    r.up && *rx <= r.rx
                        && *tx <= r.tx
                        && (0.001..=20.).contains(&now.saturating_duration_since(*t).as_secs_f64())
                });
                let speed = |down: bool| match valid {
                    Some((t, rx, tx)) => SensorReading::ok(
                        compute_rate_bps(
                            if down { r.rx - rx } else { r.tx - tx },
                            now.duration_since(t).as_secs_f64(),
                        ),
                        "B/s",
                        SensorSource::Win32Api,
                    ),
                    None => SensorReading::missing(
                        "B/s",
                        SensorAvailability::Unavailable,
                        SensorSource::Win32Api,
                        Some(if r.up { "Measuring" } else { "Disconnected" }.into()),
                    ),
                };
                Nic {
                    download_bps: speed(true),
                    upload_bps: speed(false),
                    id: r.id,
                    name: r.name,
                    interface_type: r.kind,
                    connected: r.up,
                    total_downloaded_bytes: r.rx,
                    total_uploaded_bytes: r.tx,
                    utilization_pct: SensorReading::missing(
                        "%",
                        SensorAvailability::Unavailable,
                        SensorSource::Win32Api,
                        None,
                    ),
                }
            })
            .collect()
    }
}

pub fn selected<'a>(list: &'a [Nic], pin: Option<&str>) -> Option<&'a Nic> {
    match pin {
        Some(id) => list.iter().find(|r| r.id == id || r.name == id),
        None => list.iter().find(|r| r.connected),
    }
}

#[cfg(windows)]
fn counters() -> Vec<Counter> {
    use windows::Win32::NetworkManagement::IpHelper::{
        FreeMibTable, GetBestInterface, GetIfTable2, MIB_IF_TABLE2,
    };
    let mut table: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
    let mut route = 0;
    // The IP helper route lookup is local. No packets are sent.
    unsafe {
        let _ = GetBestInterface(u32::from_ne_bytes([1, 1, 1, 1]), &mut route);
        if GetIfTable2(&mut table).is_err() || table.is_null() {
            return vec![];
        }
        let rows =
            std::slice::from_raw_parts((*table).Table.as_ptr(), (*table).NumEntries as usize);
        let text = |v: &[u16]| {
            String::from_utf16_lossy(&v[..v.iter().position(|c| *c == 0).unwrap_or(v.len())])
        };
        let result = rows
            .iter()
            .filter(|r| r.Type != 24)
            .map(|r| {
                let name = text(&r.Alias);
                let label = format!("{} {}", name, text(&r.Description));
                let inferred = infer_interface_type(&label);
                let physical = r.InterfaceAndOperStatusFlags._bitfield & 1 != 0
                    && !matches!(inferred, "VPN" | "Loopback" | "Virtual");
                let kind = match (r.Type, inferred) {
                    (131, _) | (_, "VPN") => "VPN",
                    (71, _) => "Wi-Fi",
                    (6, _) if physical => "Ethernet",
                    (6, _) => "Virtual",
                    _ => inferred,
                };
                Counter {
                    id: format!("{:?}", r.InterfaceGuid),
                    name,
                    kind: kind.into(),
                    physical,
                    route: r.InterfaceIndex == route,
                    up: r.OperStatus.0 == 1,
                    rx: r.InOctets,
                    tx: r.OutOctets,
                }
            })
            .collect();
        FreeMibTable(table.cast());
        result
    }
}
#[cfg(not(windows))]
fn counters() -> Vec<Counter> {
    vec![]
}

fn infer_interface_type(name: &str) -> &'static str {
    let n = name.to_ascii_lowercase();
    if n.contains("loopback") {
        "Loopback"
    } else if [
        "vpn",
        "tailscale",
        "wireguard",
        "wintun",
        "tap-windows",
        "tunnel",
        "zerotier",
    ]
    .iter()
    .any(|s| n.contains(s))
        || n.starts_with("tun")
    {
        "VPN"
    } else if n.contains("virtual") || n.contains("vethernet") {
        "Virtual"
    } else if ["wi-fi", "wifi", "wireless", "wlan"]
        .iter()
        .any(|s| n.contains(s))
    {
        "Wi-Fi"
    } else if n.contains("ethernet") || n.starts_with("eth") {
        "Ethernet"
    } else {
        "Other"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn infer_interface_type_classifies_wifi_ethernet_vpn_loopback() {
        assert_eq!(infer_interface_type("Wi-Fi 6E AX211"), "Wi-Fi");
        assert_eq!(infer_interface_type("Ethernet 2"), "Ethernet");
        assert_eq!(infer_interface_type("WireGuard VPN Tunnel"), "VPN");
        assert_eq!(
            infer_interface_type("Loopback Pseudo-Interface"),
            "Loopback"
        );
        assert_eq!(infer_interface_type("Bluetooth PAN"), "Other");
    }

    fn row(id: &str, n: u64) -> Counter {
        Counter {
            id: id.into(),
            name: id.into(),
            kind: "Ethernet".into(),
            up: true,
            physical: id == "lan",
            route: id != "lan",
            rx: n,
            tx: n * 2,
        }
    }
    #[test]
    fn stable_across_discovery_and_resets() {
        let t = Instant::now();
        let mut c = NetworkCollector::new();
        for i in 0..=45 {
            let rows = c.sample(
                vec![row("vpn", i * 5000), row("lan", i * 100)],
                t + std::time::Duration::from_secs(i),
            );
            assert_eq!(rows[0].id, "lan");
            assert_eq!(rows[0].download_bps.value, (i > 0).then_some(100.));
            assert_eq!(
                selected(&rows, Some("vpn")).unwrap().upload_bps.value,
                (i > 0).then_some(10000.)
            );
            assert!(selected(&rows, Some("gone")).is_none());
        }
        let mut next = |i| {
            c.sample(vec![row("lan", 1)], t + std::time::Duration::from_secs(i))[0]
                .download_bps
                .value
        };
        assert_eq!(next(46), None);
        assert_eq!(next(47), Some(0.));
        assert_eq!(next(80), None);
    }

    /// No connections or traffic generation. Cross-check the sampler against separate
    /// Win32 interface-table reads bracketing five minutes of normal traffic.
    #[test]
    #[ignore = "requires a stable Windows adapter for five minutes"]
    fn five_minute_live_counters() {
        let mut collector = NetworkCollector::new();
        let initial = collector.collect();
        let id = selected(&initial, None)
            .expect("no connected adapter")
            .id
            .clone();
        let raw = || {
            counters()
                .into_iter()
                .find(|r| r.id == id && r.up)
                .expect("uplink changed")
        };
        let start = raw();
        let mut t = Instant::now();
        let (mut down, mut up) = (0., 0.);
        let mut idle = 0;
        let mut false_zeros = 0;
        let mut last = (start.rx, start.tx);
        for _ in 0..300 {
            std::thread::sleep(std::time::Duration::from_secs(1));
            let samples = collector.collect();
            let elapsed = t.elapsed().as_secs_f64();
            t = Instant::now();
            let row = selected(&samples, None).expect("no uplink");
            assert_eq!(row.id, id, "route changed");
            let rx = row.download_bps.value.expect("rx reset");
            let tx = row.upload_bps.value.expect("tx reset");
            if rx == 0. && tx == 0. {
                idle += 1
            }
            if (rx == 0. && row.total_downloaded_bytes > last.0)
                || (tx == 0. && row.total_uploaded_bytes > last.1)
            {
                false_zeros += 1
            }
            last = (row.total_downloaded_bytes, row.total_uploaded_bytes);
            down += elapsed * rx;
            up += elapsed * tx;
        }
        let end = raw();
        let drift = |v: f64, bytes: u64| 100. * (v - bytes as f64).abs() / (bytes.max(1) as f64);
        let rx = drift(down, end.rx - start.rx);
        let tx = drift(up, end.tx - start.tx);
        println!("300 intervals, idle={idle}, false zeros={false_zeros}, rx error={rx:.3}%, tx error={tx:.3}%");
        assert!(false_zeros == 0 && rx <= 5. && tx <= 5.);
    }
}
