# Octoul: sealed approvals and construction credit on Stellar, with zero-knowledge proofs

Construction runs on approvals: a contractor bills progress (an *acta*), the site supervisor
(*interventoría*) certifies and signs, the developer pays, and a bank disburses its construction
loan against that certified progress. Today this lives in paper and email, versions get disputed,
and every party has to trust everyone else's records.

Octoul turns each approval into a **sealed approval**: signed by a project role, timestamped and
verifiable by anyone on Stellar. Two zero-knowledge proofs make the seals worth trusting without
exposing anyone's business data:

| Proof | Who proves | What it shows | What stays private |
|---|---|---|---|
| **FairPrice** (`circuits/fair_price`) | Contractor | The billed total respects agreed reference prices (+ markup) and certified quantities | Unit prices and quantities per item (the contractor's cost analysis) |
| **Presales covenant** (`circuits/covenant_presales`) | Developer | Presales registered by the trust company cover at least 60 % of the construction loan | The price of every unit and who bought it |

Both are Groth16 over BLS12-381, built, proven, deployed and verified with
[Caatinga](https://caatinga.xyz). Proofs are generated **in the browser**, so private data never
leaves the user's machine.

## Verify in two commands

```bash
npm ci && npm test   # 7 circuit cases + 42 contract tests, offline, from a fresh clone
```

Each contract crate also passes alone (`cargo test --manifest-path contracts/<crate>/Cargo.toml`).
Requirements and the per-suite breakdown are in [AGENTS.md](AGENTS.md).

## How it fits together

```
 contractor ──FairPrice proof──▶ invoices ◀── supervisor approves / rejects (sealed)
                                   │  escrow USDC: pays contractor, refunds developer
                                   ▼  status Paid
 bank (senior 70 %) ─┐          credit ◀── developer: presales covenant proof
 pool (junior 30 %) ─┴─ fund ──▶   │      fiduciary: presales commitment (Poseidon root)
                                   ▼
                     disbursement per sealed, paid acta (70/30) ──▶ developer
                     repayment from sales: senior interest, senior principal, junior...
```

| Contract | Deployed with | Role |
|---|---|---|
| `verifier` | `ctg zk build fair_price --embed-vk`, `ctg deploy` | Groth16 verifier for FairPrice |
| `invoices` | `ctg deploy invoices --upgrade` (`dependsOn: verifier`) | Sealed approvals: parties, milestone escrow in USDC, certification, invoice with proof, approve (pays total ÷ fixed rate, refunds the rest) or reject, and a seal history for offer, progress, change order and closeout stages |
| `covenant_verifier` | `ctg zk build covenant_presales --embed-vk`, `ctg deploy` | Groth16 verifier for the presales covenant |
| `credit` | `ctg deploy credit` (`dependsOn: invoices, covenant_verifier`) | Construction loan: senior and junior tranches, presales commitment, covenant proof, one disbursement per approved and paid acta, simple interest, senior-first repayment waterfall, close |
| USDC | Circle, Stellar Asset Contract | Money |

## Testnet (Stellar testnet, 12 Dec 2026)

Contract IDs are read by the app and scripts from [`caatinga.artifacts.json`](caatinga.artifacts.json), never hardcoded. Every command output is in [`logs/`](logs/).

| Contract | ID |
|---|---|
| verifier | `CDYIPQ6MLC4UGB4OISDHSI4RGYLZCEHNA4QVD54EBO7YOPUTA3SRGSWX` |
| invoices | `CCY5J5EZ3INOAMWDMCOC6KUPDU2CTJJGIMAFTUBT3S7Z6M4LHH35PQTX` |
| covenant_verifier | `CCI2WODKYCNXURI33JWGPATKL3IIKCONL2MGHOAJUD3N72UCKNU5DJJP` |
| credit | `CBAM53BQXO6OZBCZOCATBIQ2SIPV2GFUEJCFCRQBGFLCMNKTJYS7SL5W` |

Full flow recorded on a previous `invoices` deployment (same code), milestone 3 of Altavista 93:

| Step | Transaction |
|---|---|
| Developer creates milestone, 43.050 USDC into escrow | [`23060b97…`](https://stellar.expert/explorer/testnet/tx/23060b97b38d6d927eced554d5fda4242da87c5b3f4b8a959763877c5d4ce2f7) |
| Supervisor certifies quantities | [`a01cd427…`](https://stellar.expert/explorer/testnet/tx/a01cd427b4ea63fbd41a707c5704c3d383eba5ecb19071059978a371a0a8e645) |
| Tampered proof, forced into the ledger | **FAILED** `Error(Contract, #3)`: [`0696786c…`](https://stellar.expert/explorer/testnet/tx/0696786c6f39996f9c03942f946fb78b8e76d11a83fe16d6144b1250650083f2) |
| Honest invoice, verified and sealed | [`5ec14a2e…`](https://stellar.expert/explorer/testnet/tx/5ec14a2e3539c5e7cc82dfe914f519c96457dffc7ae4d9bc5496a6fd9f45da39) |
| Supervisor rejects with observations | [`699f4937…`](https://stellar.expert/explorer/testnet/tx/699f493710d408a1bd20cb21609febe4ac99f53902226660735e7d4e091f7aa4) |
| Inflated total (200 M instead of 164,4 M COP), forced into the ledger | **FAILED** `Error(Contract, #3)`: [`70949c53…`](https://stellar.expert/explorer/testnet/tx/70949c531afee9070016d1136f6446a5c75438eaf06ce3281ed98a61d8eb787a) |
| Honest resubmission | [`acafa44c…`](https://stellar.expert/explorer/testnet/tx/acafa44c58605a687b9df607fdb8199fbf4f9ed97d0c50b3c7d2fd5d5235d357) |
| Supervisor approves: 40.106,0975609 USDC to contractor, 2.943,90 back to developer | [`540236b0…`](https://stellar.expert/explorer/testnet/tx/540236b0505a7dbe0177fff081426d31349bef1bca690c428cfd992abb6a4715) |

Recorded in the demo video, current deployment, from the browser app:

| Step | Transaction |
|---|---|
| Contractor submits Acta 3 with a FairPrice proof generated in the browser | [`bac84be0…`](https://stellar.expert/explorer/testnet/tx/bac84be02eaf33e6edf56c901f789443c5d25ad96240eba9672b85ac8c202f08) |
| Supervisor approves: escrow pays the contractor, refunds the developer | [`a55482df…`](https://stellar.expert/explorer/testnet/tx/a55482dfa39e19272bc986a8578f0a2b9a572651de60daac9e811f2ad5180443) |
| Credit disburses Acta 3, 70 % bank / 30 % pool | [`80d3c043…`](https://stellar.expert/explorer/testnet/tx/80d3c0439e15037e23345b9b48daab425dd1e313d1d57e9547894ab961d4596b) |

Construction credit 1 before that run: bank funded 8.195,12 USDC (senior), pool
3.512,20 USDC (junior), presales commitment registered, covenant proven on chain; disbursement of
Acta 3 stays blocked with `Error(Contract, #9)` until the acta is approved and paid. The demo runs the
credit at 1:1.000 of its real size (48.000 M COP) so testnet USDC is enough (`scale_div`).

Earlier FairPrice v1 evidence (invoices without escrow): inflated [`55b880e1…`](https://stellar.expert/explorer/testnet/tx/55b880e14373282591a416d96bea5fdc5e2445495996122d7b06a5ac5cb1f8f7), tampered [`7c590a23…`](https://stellar.expert/explorer/testnet/tx/7c590a23d1fe832f674648dbaba9f8708d4625cb70589b6ec673de407be15133), honest [`60fb8755…`](https://stellar.expert/explorer/testnet/tx/60fb8755931c378bc6aa473b236ca8d616ab10507557acf44cbe59ebb4157730).

## FairPrice statement (`circuits/fair_price/main.circom`)

Public: total, markupBps, milestoneId, refPrice[4], certQty[4]. Private: qty[4], price[4].
For every item: `qty <= certQty`, `price * 10000 <= refPrice * (10000 + markupBps)`, and
`total == sum(qty * price)`. Everything is range checked; `milestoneId` is bound so a proof cannot
be replayed on another milestone. The `invoices` contract rebuilds the 11 public signals from its
own storage, so a caller cannot swap the statement.

## Presales covenant statement (`circuits/covenant_presales/main.circom`)

Public: presalesRoot (output), loanAmount, coverageBps, creditId. Private: amount[16], salt[16].
`presalesRoot = Poseidon(Poseidon(amount_i, salt_i) ...)` and
`sum(amount) * 10000 >= loanAmount * coverageBps`. The trust company registers the root; a new
root suspends the covenant until the developer proves it again. Poseidon is vendored from
circomlib (see `circuits/covenant_presales/lib/README.md` and friction F-031).

## Roadmap

- Ramps and anchors: SEP-10/12/24/31 with a local Anchor Platform; COP (PSE) in Bogotá and BRL
  by PIX for a second project in São Paulo.
- Yield on undisbursed credit funds (Blend), split by a rule sealed per milestone.
- Tokenized junior participations of the credit pool (SEP-41) and investor solvency proof.
- Real seals for offer, change order and closeout documents in the app (the contract already
  supports them with `seal`), and a "reset demo" action.
- Production: MPC ceremony instead of the dev trusted setup, Poseidon parameters for BLS12-381.

## Reproduce

Requirements: Node 22+, Rust stable with `wasm32v1-none`, Stellar CLI 23+, circom 2.1.9+ on
PATH (on Apple Silicon: `cargo install --locked --git https://github.com/iden3/circom --tag v2.2.2 circom`).

```bash
npm install
npx ctg doctor --network testnet

# Tests (no network): 7 circuit cases + 42 contract tests with the committed proofs
npm test

# Circuits: compile, dev trusted setup, embed each verification key, prove
npx ctg zk build fair_price --embed-vk
npx ctg zk prove fair_price && node scripts/gen-fixtures.mjs
# covenant_presales: --embed-vk writes into contracts/verifier (F-029); move the new vk.rs to
# contracts/covenant_verifier/src/ and restore the FairPrice one before building
npx ctg zk build covenant_presales --embed-vk
npx ctg zk prove covenant_presales && node scripts/gen-fixtures.mjs covenant_presales

# Deploy: verifier, invoices (dependsOn verifier), covenant_verifier, credit (dependsOn both)
stellar keys generate octoul-zk-admin --network testnet --fund
npx ctg build
npx ctg deploy --network testnet --source octoul-zk-admin -y

# Demo data: identities, USDC from the testnet DEX, milestone 3 funded and certified,
# credit 1 funded, presales committed and covenant proven
npm run seed
npm run seed:credit

# CLI walkthrough (same as the app)
npm run invoice:tampered   # FairPrice: fails on chain with #3
npm run invoice:inflated   # FairPrice: fails on chain with #3
npm run invoice            # verified and sealed, InReview
npm run approve            # supervisor: pays the contractor from escrow
npm run credit:disburse    # credit: releases the Acta 3 disbursement, 70 % bank / 30 % pool
npm run seals && npm run credit:disbursements
```

`npm run reset` redeploys `invoices` for a fresh milestone 3; redeploy `credit` afterwards
(`npx ctg deploy credit --upgrade --network testnet --source octoul-zk-admin` and
`npm run seed:credit`) so it reads the new `invoices`.

## Run the app

The web app ("Aprobación sellada", Spanish UI) talks to the live testnet contracts through
`@caatinga/client` and the generated bindings in `src/bindings/`. Contract IDs come from
`caatinga.artifacts.json`.

```bash
npm install
npm run seed      # once: demo identities, USDC, milestone 3 funded and certified
npm run dev       # http://localhost:5173/#acta-3
npm run reset     # back to a fresh milestone 3 (redeploys invoices, ~2 min)

# Construction credit (module Crédito, http://localhost:5173/#credito)
npm run seed:credit      # once: bank, pool and trust identities, USDC, credit 1 created and funded,
                         # presales commitment registered and covenant proven
npm run credit           # read credit 1 (interest accrued to now)
npm run credit:disburse  # release the Acta 3 disbursement, once Acta 3 is approved and paid
npm run credit:disbursements
```

**Demo roles.** The avatar menu at the top right ("Ver como") picks who signs. Works: Cliente, who is also the
developer of the credit (`octoul-client`), Interventoría (`octoul-supervisor`) and Contratista
(`octoul-contractor`). Credit: Banco (`octoul-bank`), Inversionistas (`octoul-pool`) and Fiducia
(`octoul-fiduciary`). Signing happens in a dev-only Vite middleware (`POST /api/demo-sign`, see
`vite.config.ts`) that reads the secret with `stellar keys show` and returns the signed XDR. It only
signs on testnet, only for those roles, only transactions whose source is that role and whose
operations call a contract the role may use: `invoices` for the works roles, `credit` for the
developer, bank, pool and trust company. Secrets never reach the browser; `GET /api/demo-accounts` returns addresses only. The
middleware does not exist in `vite build` / `vite preview`.

**What you see.**

1. *Aprobaciones*: the document list of Altavista 93. The Acta 3 row (status, Ball in Court,
   seals, amount) is read from the chain.
2. *Acta 3*: status and Ball in Court from the milestone status, a timeline and the *Firmas* and
   *Change History* tabs built from the on-chain seals (ledger, time, role, document hash and
   stellar.expert link per seal, tx hashes found through the binding's `Sealed` event filter),
   and the *Sello* panel with escrow, payment, refund and the USDC balances of the 3 parties.
3. As *Contratista* (status Certified or Rejected): 4 items with the public price caps and
   certified quantities, private quantity and unit price inputs, live checks and totals in COP
   and USDC. "Generar verificación y presentar" proves FairPrice in a web worker with snarkjs
   (private prices never leave the browser), converts the proof with `@caatinga/zk/browser`,
   simulates `submit_invoice` and then sends it. "Intentar cobrar de más" presents an inflated
   total with the honest proof: the contract simulation fails with error 3 and the attempt is
   shown as blocked; nothing is sent.
4. As *Interventoría* (status InReview): "Aprobar y liberar pago" (pays total ÷ TRM in USDC and
   refunds the rest of the escrow) or "Rechazar con observaciones" (the SHA-256 of the text is
   sealed). Every transaction shows a toast with its stellar.expert link and refreshes the data.
5. Technical data (contract IDs, addresses, exact amounts, tx hashes) sits under
   *Verificación > Detalle técnico*. Theme follows the system, with Sistema/Claro/Oscuro in Ajustes.
6. *Crédito* (tool menu > Gestión financiera, or `#credito`): the construction credit of 48.000 M COP
   read live from `credit(1)` and `disbursements(1)`. KPIs (credit, committed, disbursed, to
   disburse, interest accrued) in full-scale COP with USDC below; the senior (bank, 70 %, 12 % EA)
   and junior (investors, 30 %, 18 % EA) tranches; the presales covenant ("cumple" or "por
   probar", only the 60 % threshold and the ledger are shown, never a unit price); disbursements
   per acta (Acta 3 is live, locked until it is approved and
   paid, with the reason taken from a dry run of `disburse`, for example error 9); and the
   repayment waterfall (bank interest, bank principal, investor interest, investor principal).
   As *Fiducia*, "Registrar preventas" computes the presales commitment in the browser and calls
   `set_presales_root`; this resets the covenant. As *Cliente* (developer), "Probar cobertura"
   proves `covenant_presales` in a web worker from the demo presales file
   (`circuits/covenant_presales/input.json`, amounts and salts stay in the browser) and calls
   `prove_covenant`; "Pagar con ventas" previews the waterfall split and calls `repay` (only useful
   after a disbursement). "Liberar desembolso" calls `disburse` once Acta 3 is approved. The acta
   detail links to the credit: what its approval releases (70 % bank, 30 % investors) and, after
   the disbursement, its transaction. On testnet the credit moves at 1:1.000 (`scale_div`);
   *Detalle técnico* shows the exact on-chain amounts.

## Threat model

**What the proof guarantees**

- No billed item exceeds its certified quantity or its reference price plus the markup.
- The invoiced total is exactly the sum of the private lines.
- The proof is bound to one milestone's terms: the contract builds the public signals from its
  own storage, so changing the total, the price list, the certified quantities, the markup or the
  milestone id invalidates it.
- Only the milestone's contractor can submit, and each milestone is invoiced once, so a proof
  seen in the mempool cannot be front-run or replayed by someone else.
- Unit prices and per-item quantities are never published.

**What it does not guarantee**

- **Trusted setup.** The keys come from Caatinga's single-party dev ceremony. Whoever ran it can
  forge proofs. Production needs a multi-party ceremony imported with `ctg zk import-ceremony`.
- **Truth of the inputs.** The proof says the numbers are consistent, not that the work was done.
  Reference prices and certified quantities are only as good as the admin (client) and the
  supervisor who set them.
- **Leakage from public values.** With few items and public caps, the total narrows the possible
  breakdowns; one-item invoices reveal the price. Real invoices should use more items per proof.
- **No commitment to the breakdown.** The contract does not store a hash of the private lines, so
  the contractor could later disclose a different breakdown that also satisfies the proof. A
  Poseidon commitment as an extra public signal would close this.
- **Admin powers.** The admin can upgrade the verifier and can edit milestone terms until the
  invoice is accepted. Production should move both to a multisig or remove the upgrade path.
- **Testnet only**, unaudited.

## Caatinga friction log

[`FRICTION_LOG.md`](FRICTION_LOG.md): every problem hit while building this, with raw logs.
