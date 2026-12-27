fn main() {
    println!("cargo:rerun-if-env-changed=NOTCHFLOW_SIGNED_MONITOR");
    let dest =
        std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("approved-monitor");
    if let Some(path) = std::env::var_os("NOTCHFLOW_SIGNED_MONITOR") {
        println!("cargo:rerun-if-changed={}", path.to_string_lossy());
        std::fs::copy(path, dest).expect("signed monitor artifact");
    } else {
        std::fs::write(dest, []).unwrap()
    }
}
