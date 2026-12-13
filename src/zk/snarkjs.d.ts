declare module "snarkjs" {
  export const wtns: {
    calculate(input: unknown, wasm: Uint8Array | string, out: unknown): Promise<void>;
    exportJson(wtns: unknown): Promise<unknown[]>;
  };
  export const groth16: {
    prove(zkey: Uint8Array | string, witness: unknown): Promise<{ proof: unknown; publicSignals: string[] }>;
    fullProve(input: unknown, wasm: Uint8Array | string, zkey: Uint8Array | string): Promise<{ proof: unknown; publicSignals: string[] }>;
  };
}
