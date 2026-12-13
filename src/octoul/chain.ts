// Typed access to the `invoices` contract through the Caatinga client and the generated binding.
// Every read and write goes through `caatingaClient.contract("invoices")`; the binding's types
// (Milestone, Invoice, Seal, Parties, Proof) give the shapes.
import { Buffer } from "buffer";
import { rpc } from "@stellar/stellar-sdk";
import { caatingaClient, caatingaClientFor, contractIdOf, Invoices } from "../caatinga.js";
import { appNetwork } from "../network.js";
import type { DemoAccounts, Role } from "./demo-accounts.js";

export const MILESTONE_ID = 3;
export const STAGE_PROGRESS = Invoices.Stage.Progress;
export const HORIZON_URL = "https://horizon-testnet.stellar.org";
export const EXPLORER = "https://stellar.expert/explorer/testnet";
/** Circle USDC on testnet, the asset behind the SAC the contract pays with. */
export const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

const invoices = () => caatingaClient.contract("invoices");

export type SealWithTx = Invoices.Seal & { txHash?: string };

export type ActaState = {
  contractId: string;
  milestone: Invoices.Milestone | null;
  invoice: Invoices.Invoice | null;
  seals: SealWithTx[];
  parties: Invoices.Parties | null;
  token: string;
  balances: Partial<Record<Role, number | null>>;
  loadedAt: number;
};

export async function loadActa(milestoneId = MILESTONE_ID): Promise<ActaState> {
  const contractId = contractIdOf("invoices");
  if (!contractId) throw new Error("El contrato de aprobaciones no está desplegado en esta red.");
  const c = invoices();
  const [milestone, invoice, seals, parties, token] = await Promise.all([
    c.read<Invoices.Milestone | null>("milestone", { milestone_id: milestoneId }),
    c.read<Invoices.Invoice | null>("invoice", { milestone_id: milestoneId }),
    c.read<Invoices.Seal[]>("seals", { stage: STAGE_PROGRESS, doc_id: milestoneId }),
    c.read<Invoices.Parties | null>("parties"),
    c.read<string>("token"),
  ]);
  const [withTx, balances] = await Promise.all([
    attachTxHashes(contractId, milestoneId, seals ?? []).catch(() => seals ?? []),
    parties ? loadBalances(parties).catch(() => ({})) : Promise.resolve({}),
  ]);
  return {
    contractId,
    milestone: milestone ?? null,
    invoice: invoice ?? null,
    seals: withTx,
    parties: parties ?? null,
    token,
    balances,
    loadedAt: Date.now(),
  };
}

/**
 * Seals store ledger and time but not the transaction hash. The contract emits a `Sealed`
 * event per seal; the generated binding builds the topic filter, RPC returns the tx hash.
 */
async function attachTxHashes(contractId: string, milestoneId: number, seals: Invoices.Seal[]): Promise<SealWithTx[]> {
  if (seals.length === 0) return [];
  const binding = new Invoices.Client({
    contractId,
    rpcUrl: appNetwork.rpcUrl,
    networkPassphrase: appNetwork.networkPassphrase,
  });
  const server = new rpc.Server(appNetwork.rpcUrl);
  const startLedger = Math.min(...seals.map((s) => s.ledger));
  const res = await server.getEvents({
    startLedger,
    filters: [
      {
        type: "contract",
        contractIds: [contractId],
        topics: [binding.sealedEventFilter({ stage: STAGE_PROGRESS, doc_id: milestoneId })],
      },
    ],
    limit: 100,
  });
  const byLedger = new Map<number, string[]>();
  for (const ev of res.events) {
    const list = byLedger.get(ev.ledger) ?? [];
    list.push(ev.txHash);
    byLedger.set(ev.ledger, list);
  }
  return seals.map((s) => {
    const list = byLedger.get(s.ledger);
    return { ...s, txHash: list?.shift() };
  });
}

/** USDC balances of the three parties, from Horizon (classic trustlines back the USDC SAC). */
async function loadBalances(parties: Invoices.Parties): Promise<Partial<Record<Role, number | null>>> {
  const entries = await Promise.all(
    (Object.entries(parties) as [Role, string][]).map(async ([role, address]) => {
      const acc = await fetch(`${HORIZON_URL}/accounts/${address}`).then((r) => (r.ok ? r.json() : null));
      const b = acc?.balances?.find(
        (x: { asset_code?: string; asset_issuer?: string }) => x.asset_code === "USDC" && x.asset_issuer === USDC_ISSUER,
      );
      return [role, b ? Number(b.balance) : null] as const;
    }),
  );
  return Object.fromEntries(entries);
}

export async function sha256(text: string): Promise<Buffer> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Buffer.from(digest);
}

export type SubmitArgs = { milestone_id: number; total: bigint; proof: Invoices.Proof; doc_hash: Buffer };

/** Dry run of submit_invoice as the contractor: proves the contract would accept it. */
export async function simulateSubmit(args: SubmitArgs, contractor: string): Promise<void> {
  try {
    await invoices().simulate("submit_invoice", args, { sourceAccount: contractor });
  } catch (error) {
    // Caatinga reports a contract error from simulation as "returned a contract error: ." with
    // no code: the SDK takes the message from the error enum's doc comments, which are empty.
    // Re-simulate through the generated binding to read the raw `Error(Contract, #N)`.
    if (contractErrorCode(error) === undefined) {
      const code = await rawContractErrorCode(args, contractor).catch(() => undefined);
      if (code !== undefined) {
        const wrapped = new Error(`Error(Contract, #${code})`) as Error & { cause?: unknown };
        wrapped.cause = error;
        throw wrapped;
      }
    }
    throw error;
  }
}

async function rawContractErrorCode(args: SubmitArgs, contractor: string): Promise<number | undefined> {
  const contractId = contractIdOf("invoices")!;
  const binding = new Invoices.Client({
    contractId,
    publicKey: contractor,
    rpcUrl: appNetwork.rpcUrl,
    networkPassphrase: appNetwork.networkPassphrase,
  });
  const tx = await binding.submit_invoice(args);
  const sim = tx.simulation as { error?: string } | undefined;
  const match = sim?.error?.match(/Error\(Contract, #(\d+)\)/);
  return match ? Number(match[1]) : undefined;
}

export type TxResult = { hash?: string; status: string };

export async function invokeAs(role: Role, accounts: DemoAccounts, method: string, args: Record<string, unknown>): Promise<TxResult> {
  return invokeOn("invoices", role, accounts, method, args);
}

export async function invokeOn(
  contract: "invoices" | "credit",
  role: Role,
  accounts: DemoAccounts,
  method: string,
  args: Record<string, unknown>,
): Promise<TxResult> {
  const result = await caatingaClientFor(role, accounts).contract(contract).invoke(method, args);
  if (result.status !== "confirmed") {
    const err = new Error(`La transacción terminó en estado ${result.status}.`) as Error & { cause?: unknown };
    err.cause = result;
    throw err;
  }
  return { hash: result.transactionHash, status: result.status };
}

export const submitInvoice = (accounts: DemoAccounts, args: SubmitArgs) =>
  invokeAs("contractor", accounts, "submit_invoice", args);

export const approveInvoice = (accounts: DemoAccounts, milestoneId: number, docHash: Buffer) =>
  invokeAs("supervisor", accounts, "approve", { milestone_id: milestoneId, doc_hash: docHash });

export const rejectInvoice = (accounts: DemoAccounts, milestoneId: number, docHash: Buffer) =>
  invokeAs("supervisor", accounts, "reject", { milestone_id: milestoneId, doc_hash: docHash });

// ---------------------------------------------------------------------------
// Errors

const CONTRACT_ERRORS: Record<number, string> = {
  1: "El hito no existe.",
  2: "Esta acta ya fue cobrada.",
  3: "Verificación de precios fallida: el cobro no respeta los precios o cantidades pactados.",
  4: "El número de ítems no coincide.",
  5: "El margen supera el máximo permitido.",
  6: "El hito ya existe.",
  7: "Falta que la interventoría certifique las cantidades.",
  8: "Una cantidad supera lo presupuestado.",
  9: "El acta no está en el estado correcto para esta acción.",
  10: "La cuenta no es parte del proyecto.",
  11: "Las partes del proyecto no están registradas.",
  12: "TRM inválida.",
  13: "Etapa incorrecta.",
};

export function collectText(value: unknown, seen = new Set<unknown>(), depth = 0): string {
  if (depth > 6 || value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value !== "object" || seen.has(value)) return "";
  seen.add(value);
  const v = value as Record<string, unknown>;
  return ["message", "hint", "error", "cause", "simulation", "result"]
    .map((k) => {
      try {
        return collectText(v[k], seen, depth + 1);
      } catch {
        return "";
      }
    })
    .join("\n");
}

export function contractErrorCode(error: unknown): number | undefined {
  const match = collectText(error).match(/Error\(Contract, #(\d+)\)/);
  return match ? Number(match[1]) : undefined;
}

/** Spanish messages of the `credit` contract errors (contracts/credit/src/lib.rs). */
export const CREDIT_ERRORS: Record<number, string> = {
  1: "El crédito no existe.",
  2: "El crédito ya existe.",
  3: "Las condiciones del crédito no son válidas.",
  4: "La cuenta no es el banco ni el fondo de inversionistas.",
  5: "El monto supera el compromiso del tramo.",
  6: "La fiducia todavía no ha registrado las preventas.",
  7: "La prueba de cobertura no es válida: no corresponde a las preventas registradas o a las condiciones del crédito.",
  8: "La cobertura de preventas no está probada: la promotora debe probarla antes del desembolso.",
  9: "El acta no ha sido aprobada y pagada: el desembolso se libera cuando la interventoría la apruebe.",
  10: "Esta acta ya tuvo su desembolso.",
  11: "Fondos insuficientes en el crédito para este desembolso.",
  12: "No hay nada por pagar: el crédito no tiene saldo ni intereses pendientes.",
  13: "El crédito está cerrado.",
};

/** Error names in the generated `credit` binding, for errors that arrive without the numeric code. */
const CREDIT_ERROR_NAMES: Record<string, number> = {
  UnknownCredit: 1, CreditExists: 2, InvalidTerms: 3, NotAFunder: 4, OverCommitment: 5, NoPresalesRoot: 6,
  InvalidCovenantProof: 7, CovenantNotMet: 8, ActaNotApproved: 9, AlreadyDisbursed: 10, InsufficientFunds: 11,
  NothingOwed: 12, Closed: 13,
};

export function creditErrorCode(error: unknown): number | undefined {
  const code = contractErrorCode(error);
  if (code !== undefined) return code;
  const text = collectText(error);
  for (const [name, n] of Object.entries(CREDIT_ERROR_NAMES)) {
    if (new RegExp(`\\b${name}\\b`).test(text)) return n;
  }
  return undefined;
}

export function describeError(
  error: unknown,
  domain: "invoices" | "credit" = "invoices",
): { code?: number; message: string; detail: string } {
  const code = domain === "credit" ? creditErrorCode(error) : contractErrorCode(error);
  const detail = collectText(error).split("\n").filter(Boolean).slice(0, 3).join(" · ");
  const table = domain === "credit" ? CREDIT_ERRORS : CONTRACT_ERRORS;
  if (code !== undefined) {
    return { code, message: `${table[code] ?? "Error del contrato."} (error ${code})`, detail };
  }
  const first = error instanceof Error ? error.message : String(error);
  return { message: first || "Error desconocido.", detail };
}
