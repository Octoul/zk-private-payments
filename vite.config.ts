import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { walletStubViteAliases } from "@caatinga/client/vite";
import { fileURLToPath } from "node:url";
import { Keypair, Networks, StrKey, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";

const stubsDir = fileURLToPath(new URL("./src/stubs", import.meta.url));

function templateManualChunks(id: string): string | undefined {
  if (!id.includes("node_modules")) {
    return undefined;
  }
  if (id.includes("@stellar/stellar-sdk")) {
    return "stellar-sdk";
  }
  if (id.includes("@creit.tech/stellar-wallets-kit")) {
    return "wallet-kit";
  }
  if (id.includes("@caatinga/zk")) {
    return "caatinga-zk";
  }
  if (id.includes("react-dom") || id.includes("/react/")) {
    return "react-vendor";
  }
  return undefined;
}

/**
 * Serves circuit artifacts so the browser can prove:
 *   /zk-artifacts/<circuit>/main_js/main.wasm and /zk-artifacts/<circuit>/circuit_final.zkey
 * for the circuits below, and the legacy /zk-artifacts/<file> paths for `fair_price`.
 * The template version served `.artifacts/zk/main` and forced every file to JSON, which
 * corrupts the binary witness generator (.wasm) and proving key (.zkey).
 */
const ZK_CIRCUITS = ["fair_price", "covenant_presales"] as const;
const ZK_DEFAULT = "fair_price";
const ZK_FILES = new Set(["main_js/main.wasm", "circuit_final.zkey", "verification_key.json"]);
const CONTENT_TYPES: Record<string, string> = {
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".zkey": "application/octet-stream",
  ".js": "text/javascript; charset=utf-8",
};

function zkArtifactsPlugin(): Plugin {
  const zkRoot = path.resolve(process.cwd(), ".artifacts/zk");

  const serveArtifacts = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const urlPath = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/");
    let relativePath = urlPath.replace(/^\/+/, "");
    if (!relativePath || relativePath.includes("..")) {
      next();
      return;
    }
    const [first, ...rest] = relativePath.split("/");
    const circuit = (ZK_CIRCUITS as readonly string[]).includes(first) ? first : ZK_DEFAULT;
    if (circuit === first) relativePath = rest.join("/");
    if (!ZK_FILES.has(relativePath)) {
      res.statusCode = 404;
      res.end();
      return;
    }
    const artifactsDir = path.join(zkRoot, circuit);

    const filePath = path.join(artifactsDir, relativePath);
    if (!filePath.startsWith(artifactsDir + path.sep)) {
      res.statusCode = 403;
      res.end();
      return;
    }

    fs.readFile(filePath, (error, data) => {
      if (error) {
        res.statusCode = 404;
        res.end();
        return;
      }
      const type = CONTENT_TYPES[path.extname(filePath)] ?? "application/octet-stream";
      res.setHeader("Content-Type", type);
      res.setHeader("Content-Length", String(data.length));
      res.setHeader("Cache-Control", "no-cache");
      res.end(data);
    });
  };

  return {
    name: "octoul-zk-artifacts",
    configureServer(server) {
      server.middlewares.use("/zk-artifacts", serveArtifacts);
    },
    configurePreviewServer(server) {
      server.middlewares.use("/zk-artifacts", serveArtifacts);
    },
  };
}

/**
 * Dev-only signing service for the demo accounts of the Altavista 93 demo.
 *
 * GET  /api/demo-accounts         -> { network, accounts: { client, supervisor, contractor, bank, pool, fiduciary } }
 *                                    (addresses only; roles without a local identity are left out)
 * POST /api/demo-sign {role, xdr} -> { signedTxXdr }
 *
 * Secrets are read from the Stellar CLI keystore (`stellar keys show octoul-<role>`), kept in
 * this process and never sent to the browser. Only testnet, only these roles, and only
 * transactions whose operations call a contract that role is allowed to use (IDs from
 * caatinga.artifacts.json): the works roles sign `invoices`; the developer (client), bank,
 * investor pool and trust company sign `credit`.
 */
const DEMO_ROLES = ["client", "supervisor", "contractor", "bank", "pool", "fiduciary"] as const;
type DemoRole = (typeof DEMO_ROLES)[number];
const ROLE_CONTRACTS: Record<DemoRole, readonly string[]> = {
  client: ["invoices", "credit"],
  supervisor: ["invoices"],
  contractor: ["invoices"],
  bank: ["credit"],
  pool: ["credit"],
  fiduciary: ["credit"],
};

function readContractIds(names: readonly string[]): string[] {
  const artifacts = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "caatinga.artifacts.json"), "utf8"));
  return names
    .map((n) => artifacts?.networks?.testnet?.contracts?.[n]?.contractId as string | undefined)
    .filter((id): id is string => typeof id === "string");
}

function demoSignPlugin(): Plugin {
  const secrets = new Map<DemoRole, Keypair>();
  const keypair = (role: DemoRole): Keypair => {
    let kp = secrets.get(role);
    if (!kp) {
      const secret = execFileSync("stellar", ["keys", "show", `octoul-${role}`], { encoding: "utf8" }).trim();
      kp = Keypair.fromSecret(secret);
      secrets.set(role, kp);
    }
    return kp;
  };
  const isRole = (value: unknown): value is DemoRole => DEMO_ROLES.includes(value as DemoRole);

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(body));
  };

  const readBody = (req: IncomingMessage) =>
    new Promise<string>((resolve, reject) => {
      let data = "";
      req.on("data", (chunk) => {
        data += chunk;
        if (data.length > 200_000) reject(new Error("body too large"));
      });
      req.on("end", () => resolve(data));
      req.on("error", reject);
    });

  return {
    name: "octoul-demo-sign",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/api/demo-accounts", (req, res) => {
        if (req.method !== "GET") return json(res, 405, { error: "method not allowed" });
        const accounts: Record<string, string> = {};
        for (const r of DEMO_ROLES) {
          try {
            accounts[r] = keypair(r).publicKey();
          } catch {
            // Identity not created yet (npm run seed / npm run seed:credit).
          }
        }
        if (!accounts.client || !accounts.supervisor || !accounts.contractor) {
          return json(res, 500, { error: "Demo identities missing. Run npm run seed." });
        }
        json(res, 200, { network: "testnet", networkPassphrase: Networks.TESTNET, accounts });
      });

      server.middlewares.use("/api/demo-sign", async (req, res) => {
        if (req.method !== "POST") return json(res, 405, { error: "method not allowed" });
        try {
          const body = JSON.parse(await readBody(req));
          if (!isRole(body.role)) return json(res, 400, { error: "unknown role" });
          if (body.networkPassphrase && body.networkPassphrase !== Networks.TESTNET) {
            return json(res, 400, { error: "testnet only" });
          }
          const tx = TransactionBuilder.fromXDR(String(body.xdr), Networks.TESTNET);
          if (!("operations" in tx)) return json(res, 400, { error: "fee bump not supported" });
          const kp = keypair(body.role);
          if ((tx as Transaction).source !== kp.publicKey()) {
            return json(res, 400, { error: "source account does not match role" });
          }
          const allowedIds = readContractIds(ROLE_CONTRACTS[body.role as DemoRole]);
          const allowed = (tx as Transaction).operations.every((op) => {
            if (op.type === "restoreFootprint") return true;
            if (op.type !== "invokeHostFunction") return false;
            const fn = op.func;
            if (fn.switch().name !== "hostFunctionTypeInvokeContract") return false;
            const target = fn.invokeContract().contractAddress();
            return target.switch().name === "scAddressTypeContract" &&
              allowedIds.includes(StrKeyContract(target.contractId()));
          });
          if (!allowed) {
            return json(res, 403, { error: `this role can only sign calls to: ${ROLE_CONTRACTS[body.role as DemoRole].join(", ")}` });
          }
          tx.sign(kp);
          json(res, 200, { signedTxXdr: tx.toXDR() });
        } catch (error) {
          json(res, 400, { error: error instanceof Error ? error.message : "invalid request" });
        }
      });
    },
  };
}

// Contract address bytes -> C... strkey.
function StrKeyContract(id: unknown): string {
  return StrKey.encodeContract(Buffer.from(id as Uint8Array));
}

export default defineConfig({
  plugins: [react(), zkArtifactsPlugin(), demoSignPlugin()],
  server: {
    fs: {
      allow: ["..", ".artifacts"],
    },
  },
  resolve: {
    alias: walletStubViteAliases(stubsDir),
  },
  worker: {
    format: "es",
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: templateManualChunks,
      },
    },
  },
});
