import type { CaatingaWalletAdapter } from "@caatinga/client";

/** Project roles, as the invoices contract knows them. `client` is also the developer of the credit. */
export type ProjectRole = "client" | "supervisor" | "contractor";
/** Parties of the construction credit that are not part of the works contract. */
export type CreditRole = "bank" | "pool" | "fiduciary";
export type Role = ProjectRole | CreditRole;
export const PROJECT_ROLES: ProjectRole[] = ["client", "supervisor", "contractor"];
export const CREDIT_ROLES: CreditRole[] = ["bank", "pool", "fiduciary"];
export const ROLES: Role[] = [...PROJECT_ROLES, ...CREDIT_ROLES];
/** Roles the local signer accepts for calls to the `credit` contract. */
export const CREDIT_SIGNERS: Role[] = ["client", "bank", "pool", "fiduciary"];

export type DemoAccounts = Partial<Record<Role, string>> & Record<ProjectRole, string>;

/** Addresses of the demo accounts, served by the dev-only signer in vite.config.ts. */
export async function fetchDemoAccounts(): Promise<DemoAccounts> {
  const response = await fetch("/api/demo-accounts");
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? "No se pudieron cargar las cuentas demo.");
  }
  const body = (await response.json()) as { accounts: DemoAccounts };
  return body.accounts;
}

/**
 * Caatinga wallet adapter for a demo role: the public key is the role's address and
 * signing is delegated to the local dev server, which holds the secret. The browser
 * never sees a secret key.
 */
export function demoWalletAdapter(role: Role, address: string, networkPassphrase: string): CaatingaWalletAdapter {
  return {
    getPublicKey: async () => address,
    getNetworkPassphrase: async () => networkPassphrase,
    signTransaction: async ({ xdr, networkPassphrase: passphrase }) => {
      const response = await fetch("/api/demo-sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, xdr, networkPassphrase: passphrase }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || typeof body.signedTxXdr !== "string") {
        throw new Error(body.error ?? "El servicio de firma rechazó la transacción.");
      }
      return body.signedTxXdr as string;
    },
  };
}
