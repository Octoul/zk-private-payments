// Seeds the construction credit of Altavista 93 on testnet, through Caatinga (`ctg invoke`):
//
//   1. Identities: bank (senior), pool (junior investors), fiduciary (trust company). The developer
//      is the client of the invoices flow (octoul-client).
//   2. USDC for bank and pool via path payment XLM -> USDC on the testnet DEX.
//   3. create_credit (bank), fund senior (bank) and junior (pool).
//   4. set_presales_root (fiduciary) with the root output by the covenant circuit.
//   5. prove_covenant (developer) with the proof from `ctg zk prove covenant_presales`.
//
// Then, once Acta 3 is approved and paid in invoices: `npm run credit:disburse`.
//
//   node scripts/seed-credit.mjs [--credit 1]

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { Asset, Horizon, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

const { values } = parseArgs({ options: { credit: { type: "string", default: "1" } } });
const CREDIT = values.credit;
const NETWORK = "testnet";
const PASSPHRASE = "Test SDF Network ; September 2015";
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const USDC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");

const ID = {
  admin: "octoul-zk-admin",
  developer: "octoul-client",
  bank: "octoul-bank",
  pool: "octoul-pool",
  fiduciary: "octoul-fiduciary",
};

const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", ...opts }).trim();
const address = (alias) => sh("stellar", ["keys", "address", alias]);
const keypair = (alias) => Keypair.fromSecret(sh("stellar", ["keys", "show", alias]));
const step = (msg) => console.log(`\n== ${msg}`);

function ensureIdentity(alias) {
  if (!sh("stellar", ["keys", "ls"]).split("\n").includes(alias)) {
    sh("stellar", ["keys", "generate", alias, "--network", NETWORK, "--fund"]);
    console.log(`created and funded ${alias}`);
  }
  return address(alias);
}

async function submit(kp, ops) {
  const account = await horizon.loadAccount(kp.publicKey());
  const b = new TransactionBuilder(account, { fee: "10000", networkPassphrase: PASSPHRASE });
  ops.forEach((op) => b.addOperation(op));
  const tx = b.setTimeout(60).build();
  tx.sign(kp);
  return (await horizon.submitTransaction(tx)).hash;
}

async function usdcBalance(addr) {
  const acc = await horizon.loadAccount(addr);
  const b = acc.balances.find((x) => x.asset_code === "USDC" && x.asset_issuer === USDC.issuer);
  return b ? Number(b.balance) : null;
}

async function ensureUsdc(alias, amount) {
  const kp = keypair(alias);
  if ((await usdcBalance(kp.publicKey())) === null) {
    console.log(`${alias}: trustline ${await submit(kp, [Operation.changeTrust({ asset: USDC })])}`);
  }
  const have = await usdcBalance(kp.publicKey());
  if (have >= amount) return console.log(`${alias}: already ${have} USDC`);
  const missing = (amount - have).toFixed(7);
  const hash = await submit(kp, [
    Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(),
      sendMax: String(Math.floor(Number(missing) * 0.45 + 50)),
      destination: kp.publicKey(),
      destAsset: USDC,
      destAmount: missing,
      path: [],
    }),
  ]);
  console.log(`${alias}: bought ${missing} USDC ${hash}`);
}

function ctg(args) {
  console.log(`$ ctg ${args.join(" ")}`.slice(0, 220));
  return sh("./scripts/log.sh", ["npx", "ctg", ...args], { stdio: ["ignore", "pipe", "inherit"] });
}
const invoke = (fn, source, args) =>
  ctg(["invoke", `credit.${fn}`, "--network", NETWORK, "--source", source, "-y", "--", ...args]);
const read = (fn, args) => ctg(["read", `credit.${fn}`, "--network", NETWORK, "--", ...args]);
const lastJson = (out) => {
  const line = out.split("\n").filter((l) => l.startsWith("ℹ {") || l.startsWith("ℹ [") || l.startsWith("ℹ null")).pop();
  return line ? JSON.parse(line.slice(2)) : null;
};

// ---------------------------------------------------------------------------

step("1. identities");
const addr = {};
for (const [role, alias] of Object.entries(ID)) addr[role] = ensureIdentity(alias);
console.log(addr);

const terms = {
  developer: addr.developer,
  bank: addr.bank,
  pool: addr.pool,
  fiduciary: addr.fiduciary,
  loan_cop: 48000000000,
  rate: 410000,
  senior_bps: 7000,
  senior_rate_bps: 1200,
  junior_rate_bps: 1800,
  coverage_bps: 6000,
  scale_div: 1000,
};

step("2. USDC for bank and pool");
// Commitments at 1:1.000 of 48.000 M COP / 4.100: senior 8.195,12 and junior 3.512,20 USDC.
await ensureUsdc(ID.bank, 8200);
await ensureUsdc(ID.pool, 3520);

step("3. credit");
let credit = lastJson(read("credit", ["--credit_id", CREDIT]));
if (!credit) {
  invoke("create_credit", ID.bank, ["--credit_id", CREDIT, "--terms", JSON.stringify(terms)]);
  credit = lastJson(read("credit", ["--credit_id", CREDIT]));
}
const owe = (t) => (BigInt(t.commitment) - BigInt(t.funded)).toString();
if (owe(credit.senior) !== "0") invoke("fund", ID.bank, ["--credit_id", CREDIT, "--from", addr.bank, "--amount", owe(credit.senior)]);
if (owe(credit.junior) !== "0") invoke("fund", ID.pool, ["--credit_id", CREDIT, "--from", addr.pool, "--amount", owe(credit.junior)]);

step("4. presales commitment (fiduciary) and covenant proof (developer)");
const dir = ".artifacts/zk/covenant_presales";
const [root] = JSON.parse(readFileSync(`${dir}/public.json`, "utf8"));
const proof = readFileSync(`${dir}/proof.soroban.json`, "utf8");
invoke("set_presales_root", ID.fiduciary, ["--credit_id", CREDIT, "--root", root]);
invoke("prove_covenant", ID.developer, ["--credit_id", CREDIT, "--proof", proof]);

step("5. state");
credit = lastJson(read("credit", ["--credit_id", CREDIT]));
console.log({
  covenant_ok: credit.covenant_ok,
  senior_funded: credit.senior.funded,
  junior_funded: credit.junior.funded,
  disbursed: credit.disbursed,
});
console.log("\nNext: approve Acta 3 in invoices, then `npm run credit:disburse`.");
