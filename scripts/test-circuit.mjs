// Circuit tests: an honest invoice yields a witness; every cheating invoice makes witness
// generation fail, so no proof can exist for it. Uses the WASM witness generator that
// `ctg zk build` compiles into .artifacts/zk/fair_price/main_js. That generator is CommonJS and
// the project is "type": "module", so a copy with a .cjs extension is loaded through createRequire.
import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const js = ".artifacts/zk/fair_price/main_js";
const honest = JSON.parse(readFileSync("circuits/fair_price/input.json", "utf8"));
const cjs = join(mkdtempSync(join(tmpdir(), "fair-price-")), "witness_calculator.cjs");
copyFileSync(`${js}/witness_calculator.js`, cjs);
const builder = createRequire(import.meta.url)(cjs);
const calculator = await builder(readFileSync(`${js}/main.wasm`));

const witness = async (input) => {
  try {
    await calculator.calculateWTNSBin(input, 0);
    return true;
  } catch {
    return false;
  }
};

const variant = (patch) => structuredClone({ ...honest, ...patch(structuredClone(honest)) });
const cases = [
  ["honest invoice", honest, true],
  ["unit price above reference + markup", variant((h) => ({ price: ["720000", ...h.price.slice(1)], total: "166795000" })), false],
  ["price exactly at the cap (680000 * 1.05)", variant((h) => ({ price: ["714000", ...h.price.slice(1)], total: "166087000" })), true],
  ["quantity above certified quantity", variant((h) => ({ qty: ["121", ...h.qty.slice(1)], total: "165135000" })), false],
  ["total does not match the breakdown", variant(() => ({ total: "200000000" })), false],
  ["negative price (field wrap-around)", variant((h) => ({ price: ["-1", ...h.price.slice(1)] })), false],
  ["markup outside 16 bits", variant(() => ({ markupBps: "70000" })), false],
];

let failed = 0;
for (const [name, input, expected] of cases) {
  const ok = (await witness(input)) === expected;
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: witness ${expected ? "accepted" : "rejected"} as expected${ok ? "" : " (did not happen)"}`);
}
if (failed) process.exit(1);
console.log(`${cases.length} circuit cases passed`);
