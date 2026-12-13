// Submits a milestone invoice with the FairPrice proof to the `invoices` contract.
//
//   node scripts/submit-invoice.mjs                       honest invoice (total from public.json)
//   node scripts/submit-invoice.mjs --total 200000000     inflated invoice, same proof
//   node scripts/submit-invoice.mjs --tamper-proof        valid total, corrupted proof
//
// An invalid invoice fails simulation, so wallets and the Stellar CLI never send it. To show the
// rejection happening in the ledger, invalid invoices are force-submitted: the transaction reuses
// the footprint and resources of the honest simulation and fails on-chain with InvalidProof (#3).
//
// Contract IDs come from caatinga.artifacts.json (written by `ctg deploy`), never hardcoded.
// The contractor's secret is read at runtime from the Stellar CLI keystore and never printed.

import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import {
  Address,
  Keypair,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";

const { values } = parseArgs({
  options: {
    network: { type: "string", default: "testnet" },
    source: { type: "string", default: "octoul-contractor" },
    milestone: { type: "string", default: "3" },
    total: { type: "string" },
    "tamper-proof": { type: "boolean", default: false },
    // Text identifying the billing document (acta); its SHA-256 is sealed with the submission.
    doc: { type: "string", default: "Altavista 93 / Acta 3 / Cimentacion y sotanos / v1" },
  },
});

const config = {
  testnet: {
    rpcUrl: "https://soroban-testnet.stellar.org",
    passphrase: "Test SDF Network ; September 2015",
    explorer: "https://stellar.expert/explorer/testnet/tx/",
  },
}[values.network];
if (!config) throw new Error(`Unknown network ${values.network}`);

const artifacts = JSON.parse(readFileSync("caatinga.artifacts.json", "utf8"));
const contractId = artifacts.networks[values.network]?.contracts?.invoices?.contractId;
if (!contractId) throw new Error(`invoices is not deployed on ${values.network}: run ctg deploy invoices`);

const dir = ".artifacts/zk/fair_price";
const proof = JSON.parse(readFileSync(`${dir}/proof.soroban.json`, "utf8"));
const publicSignals = JSON.parse(readFileSync(`${dir}/public.json`, "utf8"));
const honestTotal = BigInt(publicSignals[0]);
const total = values.total ? BigInt(values.total) : honestTotal;

const secret = execFileSync("stellar", ["keys", "show", values.source], { encoding: "utf8" }).trim();
const keypair = Keypair.fromSecret(secret);
const server = new rpc.Server(config.rpcUrl);

const proofScVal = (p) =>
  xdr.ScVal.scvMap(
    ["a", "b", "c"].map(
      (k) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: xdr.ScVal.scvBytes(Buffer.from(p[k], "hex")) }),
    ),
  );

const invoiceArgs = (t, p) => [
  nativeToScVal(Number(values.milestone), { type: "u32" }),
  nativeToScVal(t, { type: "u128" }),
  proofScVal(p),
  xdr.ScVal.scvBytes(createHash("sha256").update(values.doc).digest()),
];

// The contractor is the transaction source, so its require_auth uses source-account credentials.
const authFor = (args) =>
  new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({
          contractAddress: new Address(contractId).toScAddress(),
          functionName: "submit_invoice",
          args,
        }),
      ),
      subInvocations: [],
    }),
  });

const buildTx = async (args, fee = "1000000") =>
  new TransactionBuilder(await server.getAccount(keypair.publicKey()), {
    fee,
    networkPassphrase: config.passphrase,
  })
    .addOperation(
      Operation.invokeContractFunction({ contract: contractId, function: "submit_invoice", args, auth: [authFor(args)] }),
    )
    .setTimeout(60)
    .build();

let submitProof = proof;
if (values["tamper-proof"]) submitProof = { ...proof, a: proof.c };
const isHonest = total === honestTotal && !values["tamper-proof"];

console.log(`invoices ${contractId} (from caatinga.artifacts.json)`);
console.log(`milestone ${values.milestone}, total ${total}, proof ${values["tamper-proof"] ? "TAMPERED" : "as generated"}`);

let tx;
if (isHonest) {
  tx = await server.prepareTransaction(await buildTx(invoiceArgs(total, submitProof)));
} else {
  // Show the simulation verdict first, then force the transaction into the ledger.
  const sim = await server.simulateTransaction(await buildTx(invoiceArgs(total, submitProof)));
  console.log(`simulation: ${rpc.Api.isSimulationError(sim) ? sim.error.split("\n")[0] : "success"}`);
  const honest = await server.simulateTransaction(await buildTx(invoiceArgs(honestTotal, proof)));
  if (rpc.Api.isSimulationError(honest)) throw new Error(`honest simulation failed: ${honest.error}`);
  const data = honest.transactionData.build();
  const fee = (BigInt(honest.minResourceFee) + 100000n).toString();
  const raw = await buildTx(invoiceArgs(total, submitProof), fee);
  tx = TransactionBuilder.cloneFrom(raw, { fee, sorobanData: data }).build();
}

tx.sign(keypair);
const sent = await server.sendTransaction(tx);
console.log(`tx ${sent.hash}\n${config.explorer}${sent.hash}`);
if (sent.status === "ERROR") {
  console.log(`rejected at submission: ${sent.errorResult?.result().switch().name}`);
  process.exit(1);
}
const result = await server.pollTransaction(sent.hash, { attempts: 30 });
console.log(`status: ${result.status}`);
if (result.status !== "SUCCESS") {
  // RPC does not keep diagnostic events for failed transactions; the op result says why it failed:
  // `trapped` means the contract returned an error (here InvalidProof, see the simulation line).
  const op = result.resultXdr.result().results()[0].tr().invokeHostFunctionResult().switch().name;
  console.log(`operation result: ${op}`);
  process.exit(1);
}
console.log("invoice accepted: verified and sealed, waiting for the supervisor (status InReview)");
