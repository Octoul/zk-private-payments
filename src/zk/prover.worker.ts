/// <reference lib="webworker" />
// Generates Groth16 proofs off the main thread. The private inputs (the contractor's quantities
// and prices, or the presales amounts and salts) only exist in this worker's memory; nothing but
// the proof (or, in "outputs" mode, the circuit's public outputs) leaves it.
import * as snarkjs from "snarkjs";

export type Circuit = "fair_price" | "covenant_presales";
export type ProveRequest = {
  id: number;
  circuit?: Circuit;
  /** "prove" (default) or "outputs": only compute the witness and return the public outputs. */
  mode?: "prove" | "outputs";
  /** Number of public outputs to return in "outputs" mode (they follow the constant 1 in the witness). */
  outputs?: number;
  input: Record<string, string | string[]>;
};
export type ProveResponse =
  | { id: number; type: "progress"; stage: "artifacts" | "witness" | "proof" }
  | { id: number; type: "done"; proof: unknown; publicSignals: string[]; ms: number }
  | { id: number; type: "error"; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

const cache = new Map<Circuit, Promise<{ wasm: Uint8Array; zkey: Uint8Array }>>();
function loadArtifacts(circuit: Circuit) {
  let entry = cache.get(circuit);
  if (!entry) {
    entry = Promise.all([
      fetch(`/zk-artifacts/${circuit}/main_js/main.wasm`),
      fetch(`/zk-artifacts/${circuit}/circuit_final.zkey`),
    ]).then(async ([w, z]) => {
      if (!w.ok || !z.ok) throw new Error(`Faltan los artefactos del circuito ${circuit} (ctg zk build ${circuit}).`);
      return { wasm: new Uint8Array(await w.arrayBuffer()), zkey: new Uint8Array(await z.arrayBuffer()) };
    });
    entry.catch(() => cache.delete(circuit));
    cache.set(circuit, entry);
  }
  return entry;
}

ctx.onmessage = async (event: MessageEvent<ProveRequest>) => {
  const { id, input, circuit = "fair_price", mode = "prove", outputs = 1 } = event.data;
  const post = (msg: ProveResponse) => ctx.postMessage(msg);
  const started = performance.now();
  try {
    post({ id, type: "progress", stage: "artifacts" });
    const { wasm, zkey } = await loadArtifacts(circuit);
    post({ id, type: "progress", stage: "witness" });
    const wtns = { type: "mem" } as { type: "mem"; data?: Uint8Array };
    await snarkjs.wtns.calculate(input, wasm, wtns);
    if (mode === "outputs") {
      const w = (await snarkjs.wtns.exportJson(wtns as never)) as bigint[];
      const publicSignals = w.slice(1, 1 + outputs).map((x) => x.toString());
      post({ id, type: "done", proof: null, publicSignals, ms: Math.round(performance.now() - started) });
      return;
    }
    post({ id, type: "progress", stage: "proof" });
    const { proof, publicSignals } = await snarkjs.groth16.prove(zkey, wtns as never);
    post({ id, type: "done", proof, publicSignals: publicSignals as string[], ms: Math.round(performance.now() - started) });
  } catch (error) {
    post({ id, type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
