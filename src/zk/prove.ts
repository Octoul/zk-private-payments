import { Buffer } from "buffer";
import { concatG1Bytes, concatG2Bytes, serializeProof, type SnarkjsProof } from "@caatinga/zk/browser";
import type { Invoices } from "../caatinga.js";
import type { Circuit, ProveRequest, ProveResponse } from "./prover.worker.js";

export type ProveStage = "artifacts" | "witness" | "proof";

/** Circuit inputs of FairInvoice(4). Public values must come from the on-chain milestone. */
export type FairPriceInput = {
  total: bigint;
  markupBps: number;
  milestoneId: number;
  refPrice: bigint[];
  certQty: number[];
  qty: number[];
  price: bigint[];
};

let worker: Worker | null = null;
let nextId = 1;

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("./prover.worker.ts", import.meta.url), { type: "module" });
  }
  return worker;
}

function run(
  request: Omit<ProveRequest, "id">,
  onStage: (stage: ProveStage) => void,
): Promise<{ proof: SnarkjsProof; publicSignals: string[]; ms: number }> {
  const id = nextId++;
  const w = getWorker();
  return new Promise((resolve, reject) => {
    const handler = (event: MessageEvent<ProveResponse>) => {
      const data = event.data;
      if (data.id !== id) return;
      if (data.type === "progress") {
        onStage(data.stage);
        return;
      }
      w.removeEventListener("message", handler);
      if (data.type === "done") resolve({ proof: data.proof as SnarkjsProof, publicSignals: data.publicSignals, ms: data.ms });
      else reject(new ProofError(data.message));
    };
    w.addEventListener("message", handler);
    w.postMessage({ ...request, id } satisfies ProveRequest);
  });
}

/** Proves in a web worker; private qty and price never leave the browser. */
export function proveFairPrice(
  input: FairPriceInput,
  onStage: (stage: ProveStage) => void,
): Promise<{ proof: SnarkjsProof; publicSignals: string[]; ms: number }> {
  return run(
    {
      circuit: "fair_price" as Circuit,
      input: {
        total: input.total.toString(),
        markupBps: String(input.markupBps),
        milestoneId: String(input.milestoneId),
        refPrice: input.refPrice.map(String),
        certQty: input.certQty.map(String),
        qty: input.qty.map(String),
        price: input.price.map(String),
      },
    },
    onStage,
  );
}

/** Inputs of PresalesCovenant(16). Public values come from the on-chain credit terms. */
export type CovenantInput = {
  loanAmount: bigint;
  coverageBps: number;
  creditId: number;
  amount: string[];
  salt: string[];
};

const covenantInput = (input: CovenantInput) => ({
  loanAmount: input.loanAmount.toString(),
  coverageBps: String(input.coverageBps),
  creditId: String(input.creditId),
  amount: input.amount,
  salt: input.salt,
});

/** Presales covenant proof, in the browser. Public signals: presalesRoot, loanAmount, coverageBps, creditId. */
export function proveCovenant(input: CovenantInput, onStage: (stage: ProveStage) => void) {
  return run({ circuit: "covenant_presales", input: covenantInput(input) }, onStage);
}

/** Commitment to the presales (Poseidon root), computed from the witness without proving. */
export async function presalesRoot(input: CovenantInput, onStage: (stage: ProveStage) => void = () => {}): Promise<bigint> {
  const { publicSignals } = await run({ circuit: "covenant_presales", mode: "outputs", outputs: 1, input: covenantInput(input) }, onStage);
  return BigInt(publicSignals[0]!);
}

export class ProofError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProofError";
  }
}

/** snarkjs proof -> the contract's `Proof { a: G1 (96 B), b: G2 (192 B), c: G1 (96 B) }`, via @caatinga/zk. */
export function toContractProof(proof: SnarkjsProof): Invoices.Proof {
  const s = serializeProof(proof);
  return {
    a: Buffer.from(concatG1Bytes(s.a)),
    b: Buffer.from(concatG2Bytes(s.b)),
    c: Buffer.from(concatG1Bytes(s.c)),
  };
}
