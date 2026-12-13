import { defineConfig } from "@caatinga/core";

export default defineConfig({
  project: "zk-private-payments",
  defaultNetwork: "testnet",
  contracts: {
    verifier: {
      path: "./contracts/verifier",
      wasm: "./contracts/verifier/target/wasm32v1-none/release/verifier.wasm",
      // The verifier's constructor stores the account allowed to call upgrade();
      // `ctg deploy --source <identity>` fills in that identity's address.
      deployArgs: { admin: "${source.address}" },
    },
    covenant_verifier: {
      path: "./contracts/covenant_verifier",
      wasm: "./contracts/covenant_verifier/target/wasm32v1-none/release/covenant_verifier.wasm",
      deployArgs: { admin: "${source.address}" },
    },
    invoices: {
      path: "./contracts/invoices",
      wasm: "./contracts/invoices/target/wasm32v1-none/release/invoices.wasm",
      dependsOn: ["verifier"],
      deployArgs: {
        admin: "${source.address}",
        verifier: "${contracts.verifier.contractId}",
        // Circle USDC on testnet (Stellar Asset Contract of USDC:GBBD47IF...).
        token: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
      },
    },
    credit: {
      path: "./contracts/credit",
      wasm: "./contracts/credit/target/wasm32v1-none/release/credit.wasm",
      // Reads acta status from invoices and checks the presales covenant proof.
      dependsOn: ["invoices", "covenant_verifier"],
      deployArgs: {
        admin: "${source.address}",
        invoices: "${contracts.invoices.contractId}",
        covenant_verifier: "${contracts.covenant_verifier.contractId}",
        token: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
      },
    },
  },
  networks: {
    testnet: {
      rpcUrl: "https://soroban-testnet.stellar.org",
      networkPassphrase: "Test SDF Network ; September 2015",
    },
    mainnet: {
      rpcUrl: "https://mainnet.sorobanrpc.com",
      networkPassphrase: "Public Global Stellar Network ; September 2015",
    },
  },
  frontend: {
    framework: "vite-react",
    // Written on `ctg deploy` / `ctg sync-env`; read by src/network.ts.
    envFile: ".env.local",
    env: {
      network: "VITE_CAATINGA_NETWORK",
      rpcUrl: "VITE_CAATINGA_RPC_URL",
      networkPassphrase: "VITE_CAATINGA_NETWORK_PASSPHRASE",
    },
    bindingsOutput: "./src/bindings",
  },
  zk: {
    circuits: {
      fair_price: {
        path: "./circuits/fair_price",
        protocol: "groth16",
        curve: "bls12381",
        verifierContract: "verifier",
      },
      covenant_presales: {
        path: "./circuits/covenant_presales",
        protocol: "groth16",
        curve: "bls12381",
        verifierContract: "covenant_verifier",
      },
    },
  },
});
