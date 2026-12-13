# Caatinga Friction Log

Every problem hit while building Octoul ZK with Caatinga: bugs, documentation gaps, slow commands, unclear errors, missing features. Logged as it happens. Raw command output for each entry lives in [`logs/`](logs/).

**Environment:** macOS 27 (Apple Silicon, arm64), Node 26.0.0, pnpm, Stellar CLI 27.0.0, Rust stable with `wasm32v1-none`. Caatinga 3.14.2 (`@caatinga/cli`, `core`, `zk`), snarkjs 0.7.5 (installed by Caatinga), circom 2.2.2 (built from source).

## Summary

| Severity | Count |
|---|---|
| Blocker | 0 |
| High | 5 |
| Medium | 16 |
| Low | 15 |

## Entries

### F-001: ZK workflow has no documentation page

- **When:** 2026-12-12 15:20 (docs review before writing code)
- **Category:** docs
- **Severity:** high
- **Where:** https://caatinga.xyz/docs/ sidebar (16 pages, none about ZK)
- **What I expected:** a ZK guide: circuit language, curve, `zk.circuits` config schema, file tree created by `ctg zk init`, proof/VK serialization, how to call the verifier.
- **What happened:** ZK is only mentioned in passing in the CLI overview command table, Package Reference, Gotchas and Errors. The `zk.circuits` schema (`path`, `protocol`, `curve`, `verifierContract`) was only discoverable by running `ctg zk init` and reading the generated config.
- **Time lost:** 15 min
- **Workaround:** scaffold first, read generated files.
- **Suggested fix:** add a "ZK proofs" section to the sidebar with the end to end flow (init, build, prove, deploy, invoke, embed VK, ceremonies).

### F-002: Docs disagree on whether ZK is production ready

- **When:** 2026-12-12 15:20
- **Category:** docs
- **Severity:** medium
- **Where:** https://caatinga.xyz/docs/reference/packages vs https://caatinga.xyz/docs/cli/overview and https://caatinga.xyz/docs/reference/gotchas
- **What happened:** Package Reference calls the ZK commands "experimental and outside the contract", while the CLI overview and Gotchas describe the workflow as production ready since 3.13.0.
- **Suggested fix:** one maturity statement, linked from both pages.

### F-003: Docs say latest is 3.14.1, npm ships 3.14.2

- **When:** 2026-12-12 15:29
- **Category:** docs
- **Severity:** low
- **Command:** `npx -y @caatinga/cli@latest --version` returned `3.14.2` ([log](logs/20261212-152934-npx-y-caatinga-cli-latest-version.log))
- **What happened:** Package Reference lists 3.14.1 as latest and asks for exact pins in CI; there is no 3.14.2 entry.
- **Suggested fix:** generate the release table from npm dist-tags at docs build time.

### F-004: `ctg zk init` in the current directory fails with a generic error code and a misleading hint

- **When:** 2026-12-12 15:29
- **Category:** error message / DX
- **Severity:** medium
- **Command:** `npx ctg zk init` in an empty git repo ([log](logs/20261212-152945-npx-y-caatinga-cli-3-14-2-zk-init.log))
- **What I expected:** `--help` says "Scaffold a new ZK-enabled project or add ZK files to the current project", so running it in the repo root should scaffold here.
- **What happened:** `No caatinga.config.ts found in the current directory. Run ctg zk init <projectName> to create a new project.` with `Code: CAATINGA_UNEXPECTED_ERROR`. An expected user condition is reported as an unexpected error, and the hint suggests a subfolder.
- **Time lost:** 3 min
- **Workaround:** `npx ctg zk init .` works and scaffolds into the current directory ([log](logs/20261212-152951-npx-y-caatinga-cli-3-14-2-zk-init.log)).
- **Suggested fix:** dedicated code (e.g. `CAATINGA_CONFIG_NOT_FOUND`) and a hint that mentions `ctg zk init .`.

### F-005: `ctg doctor` reports "Status: ready" without checking circom

- **When:** 2026-12-12 15:31
- **Category:** bug / DX
- **Severity:** high
- **Command:** `npx ctg doctor --network testnet` ([log](logs/20261212-153131-npx-ctg-doctor-network-testnet.log)), then `npx ctg zk build main` ([log](logs/20261212-153140-npx-ctg-zk-build-main.log))
- **What I expected:** with `zk.circuits` configured, doctor checks that circom is runnable (it already checks the protocol version for ZK).
- **What happened:** doctor printed `Status: ready`; the very next `ctg zk build` failed with `CAATINGA_ZK_UNSUPPORTED_PLATFORM: No circom release is pinned for darwin-arm64`. Apple Silicon is the default Mac today, so most macOS users hit this on their first build. The Requirements page does not list circom either.
- **Time lost:** 2 min to diagnose, plus a from-source circom build (see F-006).
- **Workaround:** the error hint is good: `cargo install --locked --git https://github.com/iden3/circom`.
- **Suggested fix:** doctor runs the same circom resolution as `zk build` when `zk.circuits` exists; add circom to the Requirements page; consider pinning a darwin-arm64 release (iden3 publishes `circom-macos-amd64` only, but Rosetta or a source build could be documented).

### F-006: `ctg zk invoke` only simulates, so the "on-chain" verification leaves no transaction

- **When:** 2026-12-12 15:35
- **Category:** DX / docs
- **Severity:** high
- **Command:** `npx ctg zk invoke fair_price --network testnet --source octoul-zk-admin -y` ([valid](logs/20261212-153509-npx-ctg-zk-invoke-fair-price-network-testnet-source-octoul-z.log), [tampered public signals](logs/20261212-153517-npx-ctg-zk-invoke-fair-price-network-testnet-source-octoul-z.log))
- **What I expected:** a submitted transaction with its hash, since the command takes `--source` and `-y` and the docs say it "serializes the proof and calls the verifier".
- **What happened:** `verify_proof` is read-only, and `invokeContract` in `@caatinga/core` runs `stellar contract invoke` without `--send=yes`, so the Stellar CLI simulates and never submits. Success prints "Proof verified" and failure prints `CAATINGA_ZK_VERIFICATION_FAILED`, but neither leaves anything in the ledger and no hash is shown. Bounties that ask to show rejection "on-chain" cannot use this as evidence.
- **Time lost:** 25 min (reading `@caatinga/core` source, then writing a stateful `invoices` contract and `scripts/submit-invoice.mjs` that force-submits invalid invoices).
- **Suggested fix:** say "simulated" in the output; add `--send` to `ctg zk invoke` and print the tx hash and an explorer link.

### F-007: `ctg invoke` does not print the transaction hash

- **When:** 2026-12-12 15:39
- **Category:** DX
- **Severity:** medium
- **Command:** `npx ctg invoke invoices.set_milestone ...` ([log](logs/20261212-153909-npx-ctg-invoke-invoices-set-milestone-network-testnet-source.log))
- **What happened:** output is `Invoke complete` and the return value (`null`). No hash, no ledger, no explorer link, so there is no way to cite the transaction afterwards.
- **Suggested fix:** print hash plus explorer URL for the network on every submitted transaction, and include it in `--json` output.

### F-008: Generated README and docs say `input.json` holds private signals only

- **When:** 2026-12-12 15:33
- **Category:** docs
- **Severity:** medium
- **Where:** scaffold `README.md` ("must list private signals only") and the Installation docs page
- **What happened:** a circuit with public **inputs** (`component main {public [...]}`) needs them in `input.json`; it worked ([log](logs/20261212-153407-npx-ctg-zk-prove-fair-price.log)). Only derived outputs must be left out. The wording made me consider turning public inputs into outputs.
- **Suggested fix:** "list every input signal, public or private; leave out outputs".

### F-009: Every `ctg zk build` reruns the dev trusted setup, even with an unchanged circuit

- **When:** 2026-12-12 15:35
- **Category:** DX
- **Severity:** medium
- **Command:** `npx ctg zk build fair_price --embed-vk` after a plain `zk build` of the same circuit ([log](logs/20261212-153553-npx-ctg-zk-build-fair-price-embed-vk.log))
- **What happened:** "New proving and verification keys were generated". The proof already verified against the deployed verifier became invalid; I had to re-prove and upgrade. The natural flow (build, deploy, then decide to embed the VK) costs an extra upgrade.
- **Suggested fix:** skip the setup when `hashCircuitSources` is unchanged and a dev zkey exists (`--fresh-setup` to force), or let `--embed-vk` reuse the existing `verification_key.json`.

### F-010: A failing `ctg zk prove` dumps a raw snarkjs stack trace with a generic code

- **When:** 2026-12-12 15:41
- **Category:** error message
- **Severity:** medium
- **Command:** `npx ctg zk prove fair_price` with an overpriced item ([log](logs/20261212-154123-npx-ctg-zk-prove-fair-price.log))
- **What happened:** `Code: CAATINGA_COMMAND_FAILED`, then about 20 lines of `circom_runtime` stack trace. The useful part (`Assert Failed. Error in template RangeCheck_5 line: 29 / AtMost_6 line: 38 / FairInvoice_7 line: 94`) is buried in the hint.
- **Suggested fix:** map snarkjs `Assert Failed` to a dedicated code (e.g. `CAATINGA_ZK_WITNESS_UNSATISFIED`) with "input.json does not satisfy the circuit" and the template/line chain; hide the stack unless `--debug`.

### F-011: `ctg zk prove` cannot take another input file

- **When:** 2026-12-12 15:41
- **Category:** missing feature
- **Severity:** low
- **What happened:** the input path is fixed to `circuits/<circuit>/input.json` (`--debug` is the only flag). Proving a second invoice, or a negative test case, means overwriting the committed input.
- **Workaround:** `scripts/test-circuit.mjs` drives the compiled witness calculator directly.
- **Suggested fix:** `--input <file>` and `--out <dir>`.

### F-012: `ctg zk init` creates no `.gitignore`

- **When:** 2026-12-12 15:41
- **Category:** template
- **Severity:** medium
- **What happened:** after `npm install` and a build, `git status` offers `node_modules/`, `contracts/verifier/target/`, `.env.local` and `circuit_0000.zkey`. Nothing tells you which ZK artifacts must be committed (the final zkey and VK must match the embedded VK) and which must not.
- **Suggested fix:** ship a `.gitignore` in `zk-starter` with a comment explaining what to commit under `.artifacts/zk`.

### F-013: Template `"type": "module"` breaks circom's generated witness scripts

- **When:** 2026-12-12 15:42
- **Category:** template
- **Severity:** low
- **What happened:** `node .artifacts/zk/fair_price/main_js/generate_witness.js ...` fails with `require is not defined in ES module scope`, because circom emits CommonJS and the template's `package.json` sets `"type": "module"`. `createRequire` does not help (the `.js` file is still parsed as ESM).
- **Workaround:** copy `witness_calculator.js` to a `.cjs` file before requiring it ([scripts/test-circuit.mjs](scripts/test-circuit.mjs)).
- **Suggested fix:** write a `{"type":"commonjs"}` `package.json` into each `main_js/` during `zk build`.

### F-014: Template dependency range triggers Caatinga's own SDK warning

- **When:** 2026-12-12 15:34
- **Category:** template
- **Severity:** low
- **Command:** `npx ctg deploy verifier ...` ([log](logs/20261212-153450-npx-ctg-deploy-verifier-network-testnet-source-octoul-zk-adm.log))
- **What happened:** the scaffold's `"@stellar/stellar-sdk": "^16.0.1"` resolves to 16.4.1, and every deploy then prints "newer than the last-tested 16.0.1 ... Pin @stellar/stellar-sdk to the last-tested version".
- **Suggested fix:** pin the exact tested version in the template, or widen the tested range.

### F-015: Circuits cannot include libraries from `node_modules`, and outside includes escape drift detection

- **When:** 2026-12-12 15:33
- **Category:** missing feature
- **Severity:** medium
- **What happened:** `zk build` calls circom with a fixed argument list (no `-l` include paths), and `hashCircuitSources` hashes only the circuit folder. Using circomlib means a relative `include "../../node_modules/..."`, and a change in that file would not mark the circuit as stale in `ctg status`.
- **Workaround:** wrote the range check and comparison templates inside the circuit.
- **Suggested fix:** `zk.circuits.<name>.include: string[]` passed as `-l`, and hash the resolved include graph.

### F-016: `ctg upgrade` leaves bindings stale while `ctg deploy` regenerates them

- **When:** 2026-12-12 15:41
- **Category:** DX
- **Severity:** low
- **Command:** `npx ctg status --network testnet` after `ctg upgrade verifier` ([log](logs/20261212-154112-npx-ctg-status-network-testnet.log))
- **What happened:** `Bindings stale for verifier (wasmHash changed since last generate)`. Deploy generates by default (`--no-generate` to skip); upgrade needs `--generate`.
- **Suggested fix:** same default for both.

### F-017: Messages point to files that do not exist in the project

- **When:** 2026-12-12 15:34
- **Category:** docs
- **Severity:** low
- **What happened:** `ctg estimate verify` suggests `scripts/zk-verify-benchmark.mjs` ([log](logs/20261212-153408-npx-ctg-estimate-verify-fair-price-network-testnet.log)) and `ctg doctor` ends with `Production checklist: docs/production-readiness.md` ([log](logs/20261212-153131-npx-ctg-doctor-network-testnet.log)). Neither file exists in a `zk-starter` project.
- **Suggested fix:** link to the repository or docs site URL instead of a relative path.

### F-018: Circuit entry file name is fixed and undocumented

- **When:** 2026-12-12 15:33
- **Category:** docs
- **Severity:** low
- **What happened:** `zk build` always compiles `<path>/main.circom` (`CIRCUIT_ENTRY_FILE` in `@caatinga/zk`). Found by reading the package source when renaming the circuit folder.
- **Suggested fix:** document it, or add `entry` to `zk.circuits.<name>`.

### F-019: circom must be built from source on Apple Silicon

- **When:** 2026-12-12 15:32
- **Category:** setup
- **Severity:** low (follow-up of F-005)
- **Command:** `cargo install --locked --git https://github.com/iden3/circom --tag v2.2.2 circom` ([log](logs/20261212-153148-cargo-install-locked-git-https-github-com-iden3-circom-tag-v.log))
- **What happened:** 45 s build on an M-series Mac; `zk build` then warns the binary is "not checksum-verified by Caatinga". Fine once known, but it is a manual prerequisite that `doctor` does not check.

### F-020: Template frontend hardcodes the circuit name `main`

- **When:** 2026-12-12 15:44
- **Category:** template
- **Severity:** low
- **What happened:** after renaming the circuit to `fair_price` in `caatinga.config.ts`, the scaffold UI still tells users to run `npx ctg zk prove main` and looks for `.artifacts/zk/main/` (`src/components/CircuitCard.tsx`, `src/components/ContractNotDeployed.tsx`).
- **Suggested fix:** read circuit names from the config (or `ctg status --json`) instead of string literals.

### F-021: An integer enum argument is treated as an identity alias, and the hint says it expects an Address

- **When:** 2026-12-12 17:47 (reading the sealed history of milestone 3)
- **Category:** unclear error
- **Severity:** medium
- **Command:** `npx ctg read invoices.seals --network testnet -- --stage Progress --doc_id 3` ([log](logs/20261212-174744-npm-run-s-seals.log))
- **What I expected:** `stage` is a `#[contracttype]` enum with explicit discriminants (`Offer = 0, Progress = 1, ...`), so either the variant name is accepted or the error says the argument is a `u32`.
- **What happened:** `CAATINGA_ADDRESS_ALIAS_UNRESOLVED`: "Method arg \"stage\" looks like a CLI identity alias but could not be resolved to an Address ... expected Address (G...)". The argument has nothing to do with addresses; any plain word is assumed to be an identity alias.
- **Time lost:** 5 min
- **Workaround:** pass the discriminant: `--stage 1`.
- **Suggested fix:** resolve aliases only for args whose spec type is `Address`, and show the spec type in the error (here `u32` enum `Stage`, with its variant names).

### F-022: `ctg read` reports using an identity that does not exist in the keystore

- **When:** 2026-12-12 17:46 (seed script, `ctg read invoices.milestone` without `--source`)
- **Category:** DX / unclear output
- **Severity:** low
- **Command:** `npx ctg read invoices.milestone --network testnet -- --milestone_id 3` ([log](logs/20261212-174627-npx-ctg-read-invoices-milestone-network-testnet-milestone-id.log))
- **What happened:** prints `Using source identity "alice" (built-in default)`. There is no `alice` in `stellar keys ls`. The read works, so the line is noise that suggests a misconfiguration.
- **Suggested fix:** for simulation-only reads, say that no signer is needed instead of naming a default identity.

### F-023: `ctg invoke` of a paying function prints the return value but no transaction hash

- **When:** 2026-12-12 17:46 (`approve` releases 40.106 USDC from escrow)
- **Category:** DX (repeat of F-007, now with money moving)
- **Severity:** medium
- **Command:** `npm run approve` (`ctg invoke invoices.approve ...`) ([log](logs/20261212-174728-npm-run-s-approve.log))
- **What happened:** output is `"401060975609"` and "Invoke complete". The payment transaction cannot be linked in the UI or the demo without querying the account's history afterwards.
- **Suggested fix:** print the hash and an explorer link on every submitted invoke, and add `--json` output with `{hash, ledger, returnValue, events}`.

### F-024: Template frontend cannot prove in the browser; it only fetches a precomputed proof

- **When:** 2026-12-12 18:05 (F3, replacing the template frontend with the Octoul UI)
- **Category:** template / missing feature (relates to F-020)
- **Severity:** medium
- **Where:** `src/zk/fetch-artifacts.ts`, `src/components/CircuitCard.tsx` from `ctg zk init`
- **What I expected:** the ZK template to show the real use case: user inputs in the page, proof generated in the browser, then verified on chain. Private inputs are the whole point of ZK.
- **What happened:** the template asks the user to download `input.json`, run `ctg zk prove main` in a terminal and click verify; the page then fetches `proof.json`, `public.json` and `verification_key.json` from `.artifacts/zk/main`. There is no prover in the browser, `snarkjs` is not a dependency of the template (the CLI uses its own copy), and `@caatinga/zk/browser` has serializers but no prove helper.
- **Time lost:** 40 min (add `snarkjs@0.7.5`, write a module web worker, type declarations, wire progress)
- **Workaround:** `src/zk/prover.worker.ts` runs `snarkjs.wtns.calculate` + `groth16.prove` on the served `main.wasm` and `circuit_final.zkey`; `src/zk/prove.ts` converts the proof with `serializeProof` + `concatG1Bytes`/`concatG2Bytes`. A FairPrice proof takes about 0,2 s in Chromium.
- **Suggested fix:** ship `proveInBrowser({ circuit, input, onProgress })` in `@caatinga/zk/browser` (worker included) and make the template form call it, keeping the download flow only as a fallback.

### F-025: Template's zk-artifacts plugin serves every file as JSON text from a fixed `main` folder

- **When:** 2026-12-12 18:08
- **Category:** template bug
- **Severity:** medium
- **Where:** `vite.config.ts`, `zkArtifactsPlugin()`
- **What happened:** the middleware reads `.artifacts/zk/main` (circuit name hardcoded, see F-020) and answers every file with `Content-Type: application/json` and `data.toString("utf8")`. Any binary artifact a browser prover needs (`main_js/main.wasm`, `circuit_final.zkey`) comes out corrupted, so the plugin cannot be reused for in-browser proving.
- **Time lost:** 10 min
- **Workaround:** serve `.artifacts/zk/fair_price` with the raw buffer and a content type per extension (`application/wasm`, `application/octet-stream`, JSON), plus a path traversal check on the resolved path.
- **Suggested fix:** take the circuit name from `caatinga.config.ts` `zk.circuits`, send buffers untouched and set the type by extension.

### F-026: A contract error from `simulate()` / `read()` loses its code: "returned a contract error: ."

- **When:** 2026-12-12 18:20 (inflated invoice from the UI, expected `InvalidProof` #3)
- **Category:** bug / unclear error
- **Severity:** high
- **Where:** `@caatinga/client` `normalizeSimulationValue` (`contract("invoices").simulate("submit_invoice", ...)`)
- **What I expected:** an error that carries the contract error code, or the variant name from the generated binding (`Error[3] = { message: "InvalidProof" }`), so the UI can explain why the invoice was refused.
- **What happened:** `CAATINGA_XDR_RESULT_FAILED` with message `Simulation for "invoices.submit_invoice" returned a contract error: .` and `cause = { message: "" }`. The stellar-sdk client builds `errorTypes` from the doc comments of the error enum, which are empty in most contracts, and Caatinga only reads `err.message`. The code (`Error(Contract, #3)`) is gone from the error object. On the CLI the same call shows the code (see "What worked well").
- **Time lost:** 20 min
- **Workaround:** on that error, re-simulate through the generated binding (`new Invoices.Client(...).submit_invoice(args)`) and parse `tx.simulation.error` for `Error(Contract, #N)` (`src/octoul/chain.ts`, `simulateSubmit`).
- **Suggested fix:** keep the raw simulation error as `cause`, expose `error.contractErrorCode`, and fall back to the binding's exported `Error` map for the name when the doc comment is empty.

### F-027: `client.contract(name)` is untyped even with generated bindings registered

- **When:** 2026-12-12 18:00
- **Category:** DX
- **Severity:** low
- **Where:** `createCaatingaClient({ contracts: { invoices: { binding: Invoices } } }).contract("invoices")`
- **What happened:** method names are plain strings and args are `Record<string, unknown>`; results need a manual generic (`read<Invoices.Milestone | null>("milestone", ...)`). A typo in a method or argument name only fails at runtime, although the binding already has the full typed interface.
- **Time lost:** 10 min
- **Workaround:** typed wrappers per call in `src/octoul/chain.ts`, using the binding's exported types.
- **Suggested fix:** infer the contract client type from the registered binding (`contract<"invoices">()` returning methods typed from `Invoices.Client`).

### F-028: One wallet per client: a multi-party browser demo needs one client per signer and its own signing service

- **When:** 2026-12-12 18:00
- **Category:** DX / missing feature
- **Severity:** low
- **Where:** `CaatingaClientConfig.wallet`, docs "Single-invoker browser flows only until v1.0"
- **What happened:** the flow has three signers (client, supervisor, contractor). The wallet adapter is fixed when the client is created and there is no per-call signer option, and nothing in the template lets a local demo sign with the CLI identities that `ctg invoke --source` already uses.
- **Time lost:** 20 min
- **Workaround:** one `createCaatingaClient` per role with a small adapter whose `signTransaction` posts the XDR to a dev-only Vite middleware (`/api/demo-sign`) that signs with `stellar keys show octoul-<role>`, testnet only, allowlisted roles and contract.
- **Suggested fix:** accept `{ wallet }` per `invoke()` call, and ship an optional dev signer plugin in `@caatinga/client/vite` that reuses Stellar CLI identities.

### F-029: `ctg zk build --embed-vk` writes the key into `contracts/verifier` whatever verifier the circuit is configured for

- **When:** 2026-12-12 18:28 (adding a second circuit, `covenant_presales`, with its own verifier `covenant_verifier`)
- **Category:** bug
- **Severity:** high
- **Command:** `npx ctg zk build covenant_presales --embed-vk` ([log](logs/20261212-182801-npx-ctg-zk-build-covenant-presales-embed-vk.log))
- **What I expected:** the config says `zk.circuits.covenant_presales.verifierContract: "covenant_verifier"`, so the embedded key goes to `contracts/covenant_verifier/src/vk.rs`. `ctg zk invoke covenant_presales` does honour that setting.
- **What happened:** the key was written to `contracts/verifier/src/vk.rs`, overwriting the FairPrice key (sha1 `9173d3d…` became `41fcfa6…`). The warning even names that path. Had I rebuilt and upgraded `verifier`, every milestone invoice on testnet would have stopped verifying. `embeddedVkSourcePath()` in `@caatinga/zk` hardcodes `contracts/verifier/src`.
- **Time lost:** 10 min (backup taken beforehand, so nothing broke)
- **Workaround:** back up `contracts/verifier/src/vk.rs`, build, move the new `vk.rs` to `contracts/covenant_verifier/src/`, restore the backup.
- **Suggested fix:** resolve the path from `contracts[circuit.verifierContract].path`, and refuse to overwrite a `vk.rs` generated for a different circuit (the header could record the circuit name and hash).

### F-030: No way to add a second circuit and verifier to an existing project

- **When:** 2026-12-12 18:20
- **Category:** DX / missing feature
- **Severity:** medium
- **Command:** `npx ctg zk init --help` (only scaffolds a project or the first circuit)
- **What happened:** to add `covenant_presales` I had to copy `contracts/verifier` to `contracts/covenant_verifier` by hand, rename the crate, and add both the contract and the circuit entries to `caatinga.config.ts`. Nothing documents multi-circuit projects.
- **Suggested fix:** `ctg zk add <circuit> [--verifier <name>]` that creates the circuit folder, a verifier crate (or reuses one with the dynamic VK flow) and the config entries.

### F-031: No hash gadget for BLS12-381, and circomlib cannot be included, so Poseidon has to be vendored

- **When:** 2026-12-12 18:22
- **Category:** missing feature (extends F-015)
- **Severity:** medium
- **What happened:** the covenant needs a hash to commit to the presales. Caatinga's ZK curve is BLS12-381, but it ships no gadgets, and circuits cannot `include` from `node_modules` (F-015). I copied `poseidon.circom` and `poseidon_constants.circom` from circomlib 2.0.5 into `circuits/covenant_presales/lib/`. Two side effects: the code is GPL-3.0 inside the project, and the Poseidon constants were generated for BN254, not BLS12-381 (valid field elements, but parameters never analysed for this field). Off-chain, circomlibjs computes Poseidon over BN254 too, so the only way to compute the same root was to run the circuit's own witness calculator.
- **Time lost:** 20 min
- **Workaround:** vendor the files (see `circuits/covenant_presales/lib/README.md`); make the root a circuit output so the trust company computes it with the same wasm.
- **Suggested fix:** ship a small gadget library for BLS12-381 (Poseidon with parameters for that field, comparators, range checks) that `ctg zk` can include, plus a JS helper that computes the same hash.

### F-032: `ctg zk build` of a 16-leaf Poseidon circuit took 8 minutes with no progress output

- **When:** 2026-12-12 18:28
- **Category:** performance
- **Severity:** medium
- **Command:** `npx ctg zk build covenant_presales --embed-vk` ([log](logs/20261212-182801-npx-ctg-zk-build-covenant-presales-embed-vk.log), `duration: 484s`)
- **What happened:** after "Running Groth16 trusted setup..." there is no output for minutes. The dev powers-of-tau (size 15) is generated locally for BLS12-381 and then the setup runs; FairPrice (no hashes) took 56 s. Proving is fast (about 1 s). With F-009 (setup rerun on every build), each circuit change costs another 8 minutes.
- **Suggested fix:** show progress per phase, cache the setup when the circuit hash is unchanged (F-009), and offer a downloadable pre-generated dev ptau for BLS12-381.

### F-033: `u64` fields inside a struct argument must be JSON numbers, and the error says "unknown variant"

- **When:** 2026-12-12 19:23 (seeding the construction credit)
- **Category:** unclear error
- **Severity:** low
- **Command:** `npx ctg invoke credit.create_credit ... -- --credit_id 1 --terms '{"loan_cop":"48000000000","rate":"410000",...}'` ([log](logs/20261212-192300-npx-ctg-invoke-credit-create-credit-network-testnet-source-o.log))
- **What happened:** `CAATINGA_INVOKE_FAILED` with the Stellar CLI message "Failed to parse argument 'terms': unknown variant `48000000000`, expected one of `bool`, `void`, ...". Top-level `u128` arguments accept strings (`--total 164435000` works), so strings inside a struct looked safe. The message reads as if the type were wrong, not the JSON encoding, and the Caatinga hint ("Check the contract specification") does not say which field.
- **Time lost:** 5 min
- **Workaround:** pass `u64` struct fields as JSON numbers (safe below 2^53).
- **Suggested fix:** let `ctg invoke` coerce argument JSON from the contract spec before calling the CLI (strings to integers, decimal to `U256`), and name the field and expected type in the error.

### F-034: Named errors in the generated binding are still dropped by `simulate()` (F-026 again, now for `credit`)

- **When:** 2026-12-12 19:34 (Crédito module: dry run of `disburse` to show why Acta 3 cannot release its disbursement yet)
- **Category:** bug / unclear error
- **Severity:** medium
- **Where:** `@caatinga/client` `contract("credit").simulate("disburse", { credit_id: 1, milestone_id: 3 }, { sourceAccount })`
- **What I expected:** this time the generated binding does carry the names (`src/bindings/credit` exports `Error = { 9: { message: "ActaNotApproved" }, ... }`), so at least the variant name should reach the app.
- **What happened:** the same `Simulation for "credit.disburse" returned a contract error: .` as F-026, with an empty message. The binding's `Error` map is never used by the client, so neither the code nor the name survives. The CLI keeps the code: `ctg read credit.disburse ...` prints `HostError: Error(Contract, #9)` in the hint ([log](logs/20261212-193845-npx-ctg-read-credit-disburse-network-testnet-credit-id-1-mil.log)).
- **Time lost:** 10 min
- **Workaround:** re-simulate through the generated binding (`new Credit.Client({ publicKey }).disburse(...)`) and parse `tx.simulation.error` (`src/octoul/credit.ts`, `rawDisburseErrorCode`); the UI then maps 9 to "El acta no ha sido aprobada y pagada" and 8 to "La cobertura de preventas no está probada".
- **Suggested fix:** same as F-026, and use the registered binding's `Error` map to name the variant.

### F-035: Browser proving is wired for one circuit only

- **When:** 2026-12-12 19:20 (second circuit, `covenant_presales`, proven in the browser)
- **Category:** missing feature
- **Severity:** low
- **Where:** template `vite.config.ts` zk-artifacts plugin and `src/zk/prover.worker.ts`; `@caatinga/client/vite`
- **What happened:** the template serves one circuit's folder at `/zk-artifacts` (already patched for F-025) and the worker hardcodes its URLs. With `zk.circuits` declaring two circuits, nothing serves `.artifacts/zk/<circuit>/` per circuit, and nothing tells the browser which files it needs (only `main_js/main.wasm` and `circuit_final.zkey`; the folder also holds `input`-derived `proof.json`, `public.json`, `prove.json`).
- **Time lost:** 10 min
- **Workaround:** the plugin now serves `/zk-artifacts/<circuit>/` for the circuits in `caatinga.config.ts`, only the wasm, final zkey and verification key (404 for anything else), and the worker takes the circuit name per request.
- **Suggested fix:** a `zkArtifactsVitePlugin({ circuits })` in `@caatinga/client/vite` that reads `zk.circuits` and serves only the proving files.

### F-036: No browser helper to compute a circuit's public output without proving

- **When:** 2026-12-12 19:25 (Fiducia registers the presales commitment from the browser)
- **Category:** missing feature
- **Severity:** low
- **Where:** `@caatinga/zk/browser`
- **What happened:** the trust company has to register `presalesRoot = Poseidon(Poseidon(amount, salt)...)` over BLS12-381. There is no JS Poseidon for this field in Caatinga (same gap as F-031 on the circuit side), and `@caatinga/zk/browser` only serializes proofs. The only way to get the root in the browser is to run the circuit.
- **Time lost:** 10 min
- **Workaround:** run the witness only in the worker (`snarkjs.wtns.calculate` + `wtns.exportJson`) and read signal 1, the first public output; no proof is generated (`src/zk/prover.worker.ts`, mode `outputs`).
- **Suggested fix:** `computeOutputs(circuit, input)` in `@caatinga/zk/browser`, or a BLS12-381 Poseidon export matching the vendored circuit.

## Performance

Wall-clock times of every `ctg` command in this project, taken from `logs/` (macOS arm64, home connection, testnet). Nothing was slow enough to block work; the costly steps are the first builds.

| Command | Time | Note |
|---|---|---|
| `ctg zk build fair_price` (first) | 56 s | compile + dev trusted setup, see F-009 |
| `ctg zk build fair_price --embed-vk` | 5 s | setup reruns anyway (F-009) |
| `ctg zk prove fair_price` | 1 s | |
| `ctg zk build covenant_presales --embed-vk` (16 Poseidon leaves) | 484 s | dev ptau 15 + setup, F-032 |
| `ctg zk prove covenant_presales` | about 1 s | |
| Covenant proof in the browser (snarkjs in a web worker, 7.7 MB zkey cached) | 1.1 s | then `prove_covenant` on testnet, 6 to 9 s |
| `ctg deploy covenant_verifier` / `credit` | 22 s / 23 s | |
| `ctg build verifier` / `invoices` (cold) | 26 s each | Rust release build |
| `ctg build invoices` (warm) | 3 s | |
| `ctg deploy verifier` | 16 s | upload + deploy + bindings |
| `ctg deploy invoices --upgrade` (v2) | 24 s | upload + deploy + bindings |
| `ctg upgrade verifier` | 13 s | |
| `ctg invoke` (write, e.g. `create_milestone` with USDC transfer) | 6 to 9 s | |
| `ctg read` / `ctg zk invoke` (simulation) | 2 to 3 s | |
| `ctg estimate verify` | 2 s | |
| `ctg status`, `ctg doctor` | under 4 s | |

## What worked well

- `${contracts.verifier.contractId}` in `deployArgs` plus `dependsOn` wired `invoices` to the verifier on the first try ([log](logs/20261212-153842-npx-ctg-deploy-invoices-no-deps-network-testnet-source-octou.log)).
- The circom error hint (F-005) gave the exact install command.
- `ctg estimate verify` gave the budget (19.9% of CPU for 11 signals) before deploying.
- `ctg upgrade verifier` kept the contract ID and recorded the new WASM hash in artifacts ([log](logs/20261212-153600-npx-ctg-upgrade-verifier-network-testnet-source-octoul-zk-ad.log)).
- `ctg status` shows ZK drift and ceremony type next to the contracts.
- `ctg deploy invoices --upgrade` deployed v2 (new constructor arg `token`, new storage layout) in 24 s, kept v1 in the artifacts `history` with reason `upgrade`, and regenerated bindings; a v1 without an `upgrade()` function was no obstacle ([log](logs/20261212-174348-npx-ctg-deploy-invoices-upgrade-no-deps-verify-deps-network.log)).
- A literal contract ID in `deployArgs` (the USDC SAC) works next to `${...}` references.
- `ctg invoke` with `--source` per call made a 3-party flow (client, supervisor, contractor) scriptable without writing any signing code.
- `ctg zk invoke covenant_presales` picked the right verifier (`covenant_verifier`) from `verifierContract` and verified the proof on testnet in 3 s.
- Three levels of `dependsOn` (`credit` → `invoices` → `verifier`, plus `covenant_verifier`) resolved with `${{contracts.X.contractId}}` and `--verify-deps` on the first deploy.
- An unsatisfiable covenant (80 % coverage required, 70.9 % sold) fails at `ctg zk prove`, so a developer cannot even produce a proof ([log](logs/{pr})); the message itself is the raw snarkjs trace of F-010.
- Contract errors surface with their code in simulation (`Error(Contract, #3)`), which made the policy contract easy to debug.
- `@caatinga/zk/browser` `serializeProof` + `concatG1Bytes` / `concatG2Bytes` turned a browser snarkjs proof into the exact bytes of the contract's `Proof { a, b, c }` on the first try (byte for byte equal to `proof.soroban.json`).
- `createCaatingaClient` + generated bindings: contract IDs resolved from `caatinga.artifacts.json`, so `npm run reset` (new `invoices` ID) needed no change in the app; wallet-less `read()` worked without any funded account.
- `invoke()` returns `status: "confirmed"` and the `transactionHash`, enough for the toast link to stellar.expert (unlike the CLI, F-007 / F-023).
- `simulate(..., { sourceAccount })` let the app dry-run `submit_invoice` as the contractor before signing, so an invalid invoice is refused without sending anything.
- The generated binding's `sealedEventFilter()` built the RPC `getEvents` topic filter, which gave each on-chain seal its transaction hash.
- One `createCaatingaClient` with four registered bindings (`verifier`, `invoices`, `covenant_verifier`, `credit`): the new contract IDs came from `caatinga.artifacts.json` with no app change beyond the import.
- A `U256` argument passed as a JS `bigint` (`set_presales_root({ root })`) went through the client and binding on the first try, unlike the CLI string/number mismatch of F-033.
- `@caatinga/zk/browser` `serializeProof` + `concatG1Bytes` / `concatG2Bytes` worked unchanged for the second circuit: the browser covenant proof was accepted by `prove_covenant` on testnet.
- `ctg read` on a write function (`credit.disburse`) is a free dry run from the CLI and keeps the contract error code in the hint ([log](logs/20261212-193845-npx-ctg-read-credit-disburse-network-testnet-credit-id-1-mil.log)).
- The generated `disbursedEventFilter` and `covenantProvenEventFilter` gave each disbursement and covenant proof its transaction hash.
