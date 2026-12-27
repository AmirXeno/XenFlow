//! Demand driven: both windows read the same process sample, with no background timer.
use serde::Serialize;
use std::{
    sync::Mutex,
    time::{Duration, Instant},
};
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System};

#[derive(Clone, Serialize)]
pub struct Item {
    name: String,
    pid: u32,
    cpu: Option<f32>,
    bytes: u64,
}

#[derive(Clone, Serialize, Default)]
pub struct Rankings {
    pub cpu: Vec<Item>,
    pub ram: Vec<Item>,
}

#[derive(Default)]
pub struct Sampler {
    sys: System,
    last: Option<Instant>,
    cached: Rankings,
}
impl Sampler {
    fn sample(&mut self) -> Rankings {
        let age = self.last.map(|t| t.elapsed());
        if age.is_some_and(|v| v < Duration::from_millis(850)) {
            return self.cached.clone();
        }
        let ready = age.is_some_and(|v| v < Duration::from_secs(3));
        if !ready {
            self.sys = System::new();
        }
        self.sys.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing().with_cpu().with_memory(),
        );
        let count = std::thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(1) as f32;
        let mut rows: Vec<_> = self
            .sys
            .processes()
            .iter()
            .filter(|(pid, _)| pid.as_u32() != 0)
            .map(|(pid, p)| Item {
                name: p.name().to_string_lossy().into_owned(),
                pid: pid.as_u32(),
                bytes: p.memory(),
                cpu: ready.then(|| (p.cpu_usage() / count).clamp(0., 100.)),
            })
            .collect();
        rows.sort_unstable_by_key(|r| std::cmp::Reverse(r.bytes));
        let ram = rows.iter().take(6).cloned().collect();
        rows.sort_unstable_by(|a, b| {
            b.cpu
                .unwrap_or_default()
                .total_cmp(&a.cpu.unwrap_or_default())
        });
        rows.truncate(if ready { 6 } else { 0 });
        self.last = Some(Instant::now());
        self.cached = Rankings { cpu: rows, ram };
        self.cached.clone()
    }
}
#[tauri::command]
pub async fn process_rankings() -> Result<Rankings, String> {
    static SHARED: std::sync::OnceLock<Mutex<Sampler>> = std::sync::OnceLock::new();
    tokio::task::spawn_blocking(|| {
        SHARED
            .get_or_init(Default::default)
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .sample()
    })
    .await
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn viewers_share_one_sample_and_reopen_primes_cpu() {
        let mut sampler = Sampler::default();
        assert!(sampler.sample().cpu.is_empty());
        let tick = sampler.last;
        let _ = sampler.sample();
        assert_eq!(sampler.last, tick);
        sampler.last = Some(Instant::now() - Duration::from_secs(5));
        assert!(sampler.sample().cpu.is_empty());
    }
}
