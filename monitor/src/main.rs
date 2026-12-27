#![windows_subsystem = "windows"]
mod trace;
use notchflow_monitor::{connect, now, read, send, MAGIC};
use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::{Duration, Instant},
};
fn main() {
    let Some(pid) = std::env::args().nth(1).and_then(|v| v.parse::<u32>().ok()) else {
        return;
    };
    let Some(pipe) = connect(pid) else { return };
    let start = Instant::now();
    while read(&pipe).as_deref() != Some(MAGIC) {
        if start.elapsed() > Duration::from_secs(2) {
            return;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    let counts: trace::Counts = Default::default();
    let active = Arc::new(AtomicBool::new(false));
    let Some(_session) = trace::start_etw_collector(counts.clone(), active.clone()) else {
        return;
    };
    let mut heartbeat = Instant::now();
    let mut last = None;
    while start.elapsed() < Duration::from_secs(3600)
        && heartbeat.elapsed() < Duration::from_secs(3)
    {
        std::thread::sleep(Duration::from_millis(80));
        if let Some(msg) = read(&pipe) {
            if msg != MAGIC {
                return;
            }
            heartbeat = Instant::now();
        }
        if !active.load(Ordering::SeqCst) {
            if last.is_some() || start.elapsed() > Duration::from_secs(5) {
                return;
            }
            continue;
        }
        let t = last.get_or_insert_with(Instant::now);
        if t.elapsed() < Duration::from_millis(850) {
            continue;
        }
        let mut buf = MAGIC.to_vec();
        buf.extend(now().to_le_bytes());
        buf.extend((t.elapsed().as_millis() as u64).to_le_bytes());
        *t = Instant::now();
        let map = std::mem::take(&mut *counts.lock().unwrap_or_else(|e| e.into_inner()));
        for (pid, (rx, tx)) in map {
            buf.extend(pid.to_le_bytes());
            buf.extend(rx.to_le_bytes());
            buf.extend(tx.to_le_bytes());
        }
        if !send(&pipe, &buf) {
            return;
        }
    }
}
