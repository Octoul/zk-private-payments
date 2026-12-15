// The credit contract imports the invoices contract interface from its compiled WASM
// (`contractimport!`). Build that WASM here so `cargo test` and `cargo build` work on this crate
// alone, from a fresh checkout, without running any other step first.
use std::{env, path::PathBuf, process::Command};

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let invoices = manifest_dir.join("../invoices");
    println!("cargo:rerun-if-changed={}", invoices.join("src").display());
    println!("cargo:rerun-if-changed={}", invoices.join("Cargo.toml").display());

    let cargo = env::var("CARGO").unwrap_or_else(|_| "cargo".into());
    let status = Command::new(cargo)
        .args(["build", "--release", "--target", "wasm32v1-none", "--manifest-path"])
        .arg(invoices.join("Cargo.toml"))
        .arg("--target-dir")
        .arg(invoices.join("target"))
        // Flags cargo sets for this build script target the host; keep them out of the WASM build.
        .env_remove("CARGO_ENCODED_RUSTFLAGS")
        .env_remove("RUSTFLAGS")
        .env_remove("CARGO_BUILD_TARGET")
        .env_remove("CARGO_TARGET_DIR")
        .status()
        .expect("failed to run cargo for the invoices WASM");
    assert!(
        status.success(),
        "building contracts/invoices for wasm32v1-none failed (install it with `rustup target add wasm32v1-none`)"
    );
}
