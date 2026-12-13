import { createCaatingaClient } from "@caatinga/client";
import type { CaatingaArtifacts } from "@caatinga/core/browser";
import artifactsJson from "../caatinga.artifacts.json";
import * as Invoices from "./bindings/invoices";
import * as Verifier from "./bindings/verifier";
import * as Credit from "./bindings/credit";
import * as CovenantVerifier from "./bindings/covenant_verifier";
import { appNetwork } from "./network.js";
import { demoWalletAdapter, type DemoAccounts, type Role } from "./octoul/demo-accounts.js";

export const artifacts = artifactsJson as CaatingaArtifacts;

const contracts = {
  verifier: { binding: Verifier },
  invoices: { binding: Invoices },
  covenant_verifier: { binding: CovenantVerifier },
  credit: { binding: Credit },
};

export type ContractName = keyof typeof contracts;

/** Reads and simulations: no wallet, Caatinga falls back to a local null source account. */
export const caatingaClient = createCaatingaClient({
  network: appNetwork,
  artifacts,
  contracts,
});

/** One Caatinga client per demo role, each signing through the local demo signer. */
const roleClients = new Map<string, ReturnType<typeof createCaatingaClient>>();
export function caatingaClientFor(role: Role, accounts: DemoAccounts) {
  const address = accounts[role];
  if (!address) throw new Error("La cuenta demo de este rol no está disponible. Ejecuta npm run seed:credit.");
  const key = `${role}:${address}`;
  let client = roleClients.get(key);
  if (!client) {
    client = createCaatingaClient({
      network: appNetwork,
      artifacts,
      contracts,
      wallet: demoWalletAdapter(role, address, appNetwork.networkPassphrase),
      walletTimeout: 30_000,
    });
    roleClients.set(key, client);
  }
  return client;
}

export function contractIdOf(name: ContractName): string | undefined {
  return artifacts.networks?.[appNetwork.name]?.contracts?.[name]?.contractId;
}

export { Invoices, Credit };
