// Typed access to the `credit` contract (construction credit) through the Caatinga client and the
// generated binding. Reads: credit(id) with interest accrued to now, disbursements(id), and a
// dry run of disburse() for the live acta, which tells the UI why a disbursement is blocked.
import { rpc } from "@stellar/stellar-sdk";
import { caatingaClient, contractIdOf, Credit } from "../caatinga.js";
import { appNetwork } from "../network.js";
import presales from "../../circuits/covenant_presales/input.json";
import { CREDIT_ID } from "./catalog.js";
import { creditErrorCode, describeError, HORIZON_URL, invokeOn, MILESTONE_ID, USDC_ISSUER, type TxResult } from "./chain.js";
import { CREDIT_SIGNERS, type DemoAccounts, type Role } from "./demo-accounts.js";
import { presalesRoot, proveCovenant, toContractProof, type ProveStage } from "../zk/prove.js";

const credit = () => caatingaClient.contract("credit");

export type DisbursementWithTx = Credit.Disbursement & { txHash?: string };

export type CreditState = {
  contractId: string;
  credit: Credit.Credit | null;
  disbursements: DisbursementWithTx[];
  /** Transaction of the last covenant proof, from the CovenantProven event. */
  covenantTx?: string;
  /** Dry run of disburse(credit, MILESTONE_ID): null if it would pass or already happened. */
  block: { code?: number; message: string } | null;
  balances: Partial<Record<Role, number | null>>;
  loadedAt: number;
};

export async function loadCredit(creditId = CREDIT_ID): Promise<CreditState> {
  const contractId = contractIdOf("credit");
  if (!contractId) throw new Error("El contrato del crédito no está desplegado en esta red.");
  const c = credit();
  const [state, list] = await Promise.all([
    c.read<Credit.Credit | null>("credit", { credit_id: creditId }),
    c.read<Credit.Disbursement[]>("disbursements", { credit_id: creditId }),
  ]);
  const disbursements = list ?? [];
  const already = disbursements.some((d) => d.milestone_id === MILESTONE_ID);
  const [withTx, covenantTx, block, balances] = await Promise.all([
    attachDisbursementTx(contractId, creditId, disbursements).catch(() => disbursements),
    state?.covenant_ok ? covenantTxHash(contractId, creditId, state.covenant_ledger).catch(() => undefined) : Promise.resolve(undefined),
    state && !already && !state.closed ? dryRunDisburse(creditId, MILESTONE_ID, state.terms.developer) : Promise.resolve(null),
    state ? loadBalances(state.terms).catch(() => ({})) : Promise.resolve({}),
  ]);
  return { contractId, credit: state ?? null, disbursements: withTx, covenantTx, block, balances, loadedAt: Date.now() };
}

/** Simulates disburse() and returns the contract error that would stop it, if any. */
async function dryRunDisburse(creditId: number, milestoneId: number, source: string) {
  try {
    const res = await credit().simulate<unknown>(
      "disburse",
      { credit_id: creditId, milestone_id: milestoneId },
      { sourceAccount: source },
    );
    // A contract `Result` can come back as an Err value instead of a thrown error.
    const r = res.result as { isErr?: () => boolean; unwrapErr?: () => unknown } | undefined;
    if (r && typeof r.isErr === "function" && r.isErr()) {
      const d = describeError(r.unwrapErr?.(), "credit");
      return { code: d.code, message: d.message };
    }
    return null;
  } catch (error) {
    // Caatinga drops the contract error code from simulation errors (F-026, F-034): the message is
    // "returned a contract error: ." even though the credit binding exports named errors.
    // Re-simulate through the generated binding and read `Error(Contract, #N)` from the RPC.
    let code = creditErrorCode(error);
    if (code === undefined) code = await rawDisburseErrorCode(creditId, milestoneId, source).catch(() => undefined);
    const d = describeError(code !== undefined ? new Error(`Error(Contract, #${code})`) : error, "credit");
    return { code: d.code, message: d.message };
  }
}

async function rawDisburseErrorCode(creditId: number, milestoneId: number, source: string): Promise<number | undefined> {
  const contractId = contractIdOf("credit")!;
  const client = new Credit.Client({
    contractId,
    publicKey: source,
    rpcUrl: appNetwork.rpcUrl,
    networkPassphrase: appNetwork.networkPassphrase,
  });
  const tx = await client.disburse({ credit_id: creditId, milestone_id: milestoneId });
  const sim = tx.simulation as { error?: string } | undefined;
  const match = sim?.error?.match(/Error\(Contract, #(\d+)\)/);
  return match ? Number(match[1]) : undefined;
}

const server = () => new rpc.Server(appNetwork.rpcUrl);
const binding = (contractId: string) =>
  new Credit.Client({ contractId, rpcUrl: appNetwork.rpcUrl, networkPassphrase: appNetwork.networkPassphrase });

/** Disbursement records keep ledger and time, not the tx hash: the Disbursed event has it. */
async function attachDisbursementTx(contractId: string, creditId: number, list: Credit.Disbursement[]): Promise<DisbursementWithTx[]> {
  if (list.length === 0) return [];
  const res = await server().getEvents({
    startLedger: Math.min(...list.map((d) => d.ledger)),
    filters: [{ type: "contract", contractIds: [contractId], topics: [binding(contractId).disbursedEventFilter({ credit_id: creditId })] }],
    limit: 100,
  });
  const byLedger = new Map<number, string>();
  for (const ev of res.events) byLedger.set(ev.ledger, ev.txHash);
  return list.map((d) => ({ ...d, txHash: byLedger.get(d.ledger) }));
}

async function covenantTxHash(contractId: string, creditId: number, ledger: number): Promise<string | undefined> {
  if (!ledger) return undefined;
  const res = await server().getEvents({
    startLedger: ledger,
    filters: [{ type: "contract", contractIds: [contractId], topics: [binding(contractId).covenantProvenEventFilter({ credit_id: creditId })] }],
    limit: 10,
  });
  return res.events.find((e) => e.ledger === ledger)?.txHash;
}

async function usdcOf(address: string): Promise<number | null> {
  const acc = await fetch(`${HORIZON_URL}/accounts/${address}`).then((r) => (r.ok ? r.json() : null));
  const b = acc?.balances?.find(
    (x: { asset_code?: string; asset_issuer?: string }) => x.asset_code === "USDC" && x.asset_issuer === USDC_ISSUER,
  );
  return b ? Number(b.balance) : null;
}

async function loadBalances(t: Credit.Terms): Promise<Partial<Record<Role, number | null>>> {
  const pairs: [Role, string][] = [["bank", t.bank], ["pool", t.pool], ["client", t.developer]];
  const values = await Promise.all(pairs.map(([, a]) => usdcOf(a).catch(() => null)));
  return Object.fromEntries(pairs.map(([r], i) => [r, values[i]]));
}

// ---------------------------------------------------------------------------
// Figures

const BPS = 10_000n;

/** Total loan in testnet stroops, with the contract's rounding. */
export function loanStroops(t: Credit.Terms): bigint {
  return (t.loan_cop * 10_000_000n * 100n) / t.rate / BigInt(t.scale_div);
}

/** Interest accrued to date: paid plus due, both tranches. */
export const interestAccrued = (c: Credit.Credit) =>
  c.senior.interest_due + c.senior.paid_interest + c.junior.interest_due + c.junior.paid_interest;

export const funded = (c: Credit.Credit) => c.senior.funded + c.junior.funded;
export const undisbursed = (c: Credit.Credit) => funded(c) - c.disbursed;

/** Disbursement split the contract applies: senior_bps to the bank, rest to the investors. */
export function split(amount: bigint, t: Credit.Terms) {
  const senior = (amount * BigInt(t.senior_bps)) / BPS;
  return { senior, junior: amount - senior };
}

/** Same senior-first waterfall as repay(): senior interest, senior principal, junior interest, junior principal. */
export function waterfall(c: Credit.Credit, amount: bigint) {
  let left = amount;
  const take = (owed: bigint) => {
    const x = left < owed ? left : owed;
    left -= x;
    return x > 0n ? x : 0n;
  };
  const si = take(c.senior.interest_due);
  const sp = take(c.senior.outstanding);
  const ji = take(c.junior.interest_due);
  const jp = take(c.junior.outstanding);
  return { si, sp, ji, jp, total: si + sp + ji + jp, rest: left };
}

export const owed = (c: Credit.Credit) =>
  c.senior.interest_due + c.senior.outstanding + c.junior.interest_due + c.junior.outstanding;

// ---------------------------------------------------------------------------
// Presales (demo): the trust company's file of presale amounts and salts. It stays in the browser:
// the amounts only go into the in-browser witness, never to the network or the local signer.

export const PRESALES_COUNT = presales.amount.filter((a) => a !== "0").length;

function covenantInputFor(c: Credit.Credit, creditId: number) {
  return {
    loanAmount: c.terms.loan_cop,
    coverageBps: c.terms.coverage_bps,
    creditId,
    amount: presales.amount,
    salt: presales.salt,
  };
}

/** Fiducia: Poseidon commitment to the presales, computed in the browser. */
export const computePresalesRoot = (c: Credit.Credit, creditId = CREDIT_ID, onStage?: (s: ProveStage) => void) =>
  presalesRoot(covenantInputFor(c, creditId), onStage);

/** Promotora: covenant proof, generated in the browser. */
export async function proveCovenantInBrowser(c: Credit.Credit, creditId: number, onStage: (s: ProveStage) => void) {
  const out = await proveCovenant(covenantInputFor(c, creditId), onStage);
  return { ...out, contractProof: toContractProof(out.proof) };
}

// ---------------------------------------------------------------------------
// Writes

/** Account that signs a credit call: the current role if it may sign credit calls, else the developer. */
export const creditSigner = (role: Role): Role => (CREDIT_SIGNERS.includes(role) ? role : "client");

export const setPresalesRoot = (accounts: DemoAccounts, root: bigint, creditId = CREDIT_ID): Promise<TxResult> =>
  invokeOn("credit", "fiduciary", accounts, "set_presales_root", { credit_id: creditId, root });

export const submitCovenant = (accounts: DemoAccounts, proof: Credit.Proof, creditId = CREDIT_ID): Promise<TxResult> =>
  invokeOn("credit", "client", accounts, "prove_covenant", { credit_id: creditId, proof });

export const disburse = (accounts: DemoAccounts, role: Role, milestoneId = MILESTONE_ID, creditId = CREDIT_ID): Promise<TxResult> =>
  invokeOn("credit", creditSigner(role), accounts, "disburse", { credit_id: creditId, milestone_id: milestoneId });

export const repay = (accounts: DemoAccounts, amount: bigint, creditId = CREDIT_ID): Promise<TxResult> =>
  invokeOn("credit", "client", accounts, "repay", { credit_id: creditId, amount });
