# Verifying this repository (for evaluators and coding agents)

Everything below runs offline (no testnet, no keys) from a fresh clone.

## Requirements

- Node 22+ and npm
- Rust stable with the `wasm32v1-none` target: `rustup target add wasm32v1-none`
- circom 2.1.9+ on PATH (only for the circuit cases)

## One command

```bash
npm ci
npm test
```

Expected result: **49 checks pass** (7 circuit cases + 42 contract tests).

| Suite | Command | Expected |
|---|---|---|
| FairPrice circuit cases | `npm run test:circuit` | `7 circuit cases passed` |
| verifier (FairPrice Groth16) | `cargo test --manifest-path contracts/verifier/Cargo.toml` | 6 passed |
| invoices (sealed approvals, escrow, private invoices) | `cargo test --manifest-path contracts/invoices/Cargo.toml` | 18 passed |
| covenant_verifier (presales covenant Groth16) | `cargo test --manifest-path contracts/covenant_verifier/Cargo.toml` | 6 passed |
| credit (70/30 disbursement, covenant, waterfall) | `cargo test --manifest-path contracts/credit/Cargo.toml` | 12 passed |

Each contract crate also passes on its own, in any order. `credit` imports the invoices contract
interface from its WASM; `contracts/credit/build.rs` builds that WASM automatically, so no prior
step is needed (it only requires the `wasm32v1-none` target).

## On-chain evidence (Stellar testnet)

`npx ctg status --network testnet --strict` checks the deployed contracts against
`caatinga.artifacts.json`. Contract IDs, transaction hashes (accepted and rejected proofs) and the
full reproduction flow are in [README.md](README.md); Caatinga command logs are in `logs/` and the
friction log is [FRICTION_LOG.md](FRICTION_LOG.md).
