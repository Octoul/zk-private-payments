// Seeds the Altavista 93 demo on testnet, end to end and without manual steps:
//
//   1. Demo identities in the Stellar CLI keystore: client, supervisor, contractor (funded by friendbot).
//   2. USDC trustlines for client and contractor.
//   3. USDC for the client: path payment XLM -> USDC on the testnet DEX (a helper account is
//      funded by friendbot and merged into the client to have enough XLM).
//   4. Contract calls through Caatinga (`ctg invoke`): set_parties, create_milestone (escrow),
//      certify. Each call is logged under logs/ by scripts/log.sh.
//
//   node scripts/seed.mjs [--milestone 3] [--skip-usdc]
//
// Secrets are read from the Stellar CLI keystore at runtime and never printed.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { Asset, Horizon, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

const { values } = parseArgs({
  options: {
    milestone: { type: "string", default: "3" },
    "skip-usdc": { type: "boolean", default: false },
  },
});

const NETWORK = "testnet";
const PASSPHRASE = "Test SDF Network ; September 2015";
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const USDC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");

// Milestone 3, Cimentacion y sotanos: concrete m3, rebar kg, excavation m3, formwork m2.
const TERMS = {
  project: "Altavista 93",
  milestone: Number(values.milestone),
  name: "Cimentacion y sotanos",
  markupBps: 500,
  rate: 410000, // 4.100,00 COP per USD, in cents
  refPrice: [680000, 5200, 38000, 42000],
  budgetQty: [125, 10000, 310, 460],
  certQty: [120, 9800, 300, 450],
};
const ESCROW_USDC = "43050"; // ceiling: 168.100.000 COP * 1,05 / 4.100
const BUY_USDC = "43100";

const ID = { admin: "octoul-zk-admin", client: "octoul-client", supervisor: "octoul-supervisor", contractor: "octoul-contractor" };

const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", ...opts }).trim();
const address = (alias) => sh("stellar", ["keys", "address", alias]);
const keypair = (alias) => Keypair.fromSecret(sh("stellar", ["keys", "show", alias]));
const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const step = (msg) => console.log(`\n== ${msg}`);

function ensureIdentity(alias) {
  const known = sh("stellar", ["keys", "ls"]).split("\n");
  if (!known.includes(alias)) {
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
  const res = await horizon.submitTransaction(tx);
  return res.hash;
}

async function balance(addr, asset) {
  const acc = await horizon.loadAccount(addr);
  const b = acc.balances.find((x) =>
    asset.isNative() ? x.asset_type === "native" : x.asset_code === asset.code && x.asset_issuer === asset.issuer,
  );
  return b ? Number(b.balance) : null;
}

async function ensureTrustline(alias) {
  const kp = keypair(alias);
  if ((await balance(kp.publicKey(), USDC)) === null) {
    const hash = await submit(kp, [Operation.changeTrust({ asset: USDC })]);
    console.log(`${alias}: USDC trustline ${hash}`);
  }
}

// Runs a Caatinga command through log.sh so every call leaves a log.
function ctg(args) {
  console.log(`$ ctg ${args.join(" ")}`);
  return sh("./scripts/log.sh", ["npx", "ctg", ...args], { stdio: ["ignore", "pipe", "inherit"] });
}
const invoke = (fn, source, args) =>
  ctg(["invoke", `invoices.${fn}`, "--network", NETWORK, "--source", source, "-y", "--", ...args]);
const read = (fn, args = []) => ctg(["read", `invoices.${fn}`, "--network", NETWORK, "--", ...args]);

// ---------------------------------------------------------------------------

step("1. identities");
const addr = {};
for (const [role, alias] of Object.entries(ID)) addr[role] = ensureIdentity(alias);
console.log(addr);

step("2. USDC trustlines");
await ensureTrustline(ID.client);
await ensureTrustline(ID.contractor);

if (!values["skip-usdc"]) {
  step("3. USDC for the client via the testnet DEX");
  const have = await balance(addr.client, USDC);
  if (have >= Number(BUY_USDC)) {
    console.log(`client already holds ${have} USDC`);
  } else {
    const client = keypair(ID.client);
    const missing = (Number(BUY_USDC) - (have ?? 0)).toFixed(7);
    // Roughly 0,42 XLM per USDC on the testnet DEX; keep a margin and 50 XLM for fees.
    const xlmNeeded = Number(missing) * 0.45 + 50;
    while ((await balance(addr.client, Asset.native())) < xlmNeeded) {
      const helper = Keypair.random();
      await fetch(`https://friendbot.stellar.org/?addr=${helper.publicKey()}`).then((r) => r.json());
      const h = await submit(helper, [Operation.accountMerge({ destination: addr.client })]);
      console.log(`helper merged into client (+10.000 XLM) ${h}`);
    }
    const hash = await submit(client, [
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: String(Math.floor(xlmNeeded)),
        destination: addr.client,
        destAsset: USDC,
        destAmount: missing,
        path: [],
      }),
    ]);
    console.log(`bought ${missing} USDC with XLM ${hash}`);
  }
  console.log(`client USDC: ${await balance(addr.client, USDC)} (escrow needs ${ESCROW_USDC})`);
}

step("4. contract calls via Caatinga");
const artifacts = JSON.parse(readFileSync("caatinga.artifacts.json", "utf8"));
console.log(`invoices ${artifacts.networks[NETWORK].contracts.invoices.contractId}`);

invoke("set_parties", ID.admin, [
  "--client", addr.client, "--supervisor", addr.supervisor, "--contractor", addr.contractor,
]);

const termsHash = sha256(JSON.stringify(TERMS));
const existing = read("milestone", ["--milestone_id", String(TERMS.milestone)]);
if (existing.includes("null") || existing.trim() === "") {
  invoke("create_milestone", ID.client, [
    "--milestone_id", String(TERMS.milestone),
    "--markup_bps", String(TERMS.markupBps),
    "--rate", String(TERMS.rate),
    "--ref_price", JSON.stringify(TERMS.refPrice),
    "--budget_qty", JSON.stringify(TERMS.budgetQty),
    "--terms_hash", termsHash,
  ]);
  invoke("certify", ID.supervisor, [
    "--milestone_id", String(TERMS.milestone),
    "--cert_qty", JSON.stringify(TERMS.certQty),
    "--doc_hash", sha256(`${TERMS.project} / Certificacion acta ${TERMS.milestone}`),
  ]);
} else {
  console.log(`milestone ${TERMS.milestone} already exists, skipping create and certify`);
}

step("5. state");
console.log(read("milestone", ["--milestone_id", String(TERMS.milestone)]));
console.log("\nNext: npm run invoice (contractor bills), then npm run approve (supervisor pays).");
