// Prints USDC and XLM balances of the demo parties and the escrow held by the contract.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const H = "https://horizon-testnet.stellar.org";
const ids = { cliente: "octoul-client", interventoria: "octoul-supervisor", contratista: "octoul-contractor" };
for (const [role, alias] of Object.entries(ids)) {
  const a = execFileSync("stellar", ["keys", "address", alias], { encoding: "utf8" }).trim();
  const acc = await fetch(`${H}/accounts/${a}`).then((r) => r.json());
  const get = (code) => acc.balances?.find((b) => (code ? b.asset_code === code : b.asset_type === "native"))?.balance ?? "-";
  console.log(`${role.padEnd(14)} ${a.slice(0, 4)}…${a.slice(-4)}  USDC ${get("USDC").padStart(16)}  XLM ${get()}`);
}
const id = JSON.parse(readFileSync("caatinga.artifacts.json", "utf8")).networks.testnet.contracts.invoices.contractId;
console.log(`contrato       ${id.slice(0, 4)}…${id.slice(-4)}  (escrow: npm run milestone)`);
