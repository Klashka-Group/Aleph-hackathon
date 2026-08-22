import WDK from "@tetherto/wdk";
import WalletManagerEvm from "@tetherto/wdk-wallet-evm";

/**
 * Thin WDK bootstrap wrapper.
 *
 * This module owns exactly one thing: turning env config into a ready-to-use
 * WDK instance + EVM account. Business logic (balance formatting, transfer
 * orchestration, policy hooks, DB logging) lives in lib/wallet.ts (M1) — this
 * file stays a foundation layer so it's obvious which lines are "real WDK
 * calls" vs. app logic, for the WDK integration permalinks in the README.
 *
 * Real API surface used here (verified against node_modules/@tetherto/wdk
 * and node_modules/@tetherto/wdk-wallet-evm type declarations — nothing
 * below is guessed):
 *   - WDK.isValidSeed(seed): boolean
 *   - new WDK(seed).registerWallet(blockchain, WalletManagerEvm, config)
 *   - wdk.getAccount(blockchain, index): Promise<WdkAccount>
 *   - account.getAddress(): Promise<string>
 *   - account.getBalance(): Promise<bigint>                 (native token, wei)
 *   - account.getTokenBalance(tokenAddress): Promise<bigint> (ERC-20, base units)
 *   - account.transfer({ token, recipient, amount }): Promise<{ hash, fee }>
 *   - account.waitForTransaction(hash, { target }): Promise<TransactionReceipt>
 *   - wdk.dispose(): void
 */

// This is our own WDK instance's blockchain label — registerWallet() accepts
// any string here (see @tetherto/wdk's README). We use "sepolia" to match the
// wdk-cli's own network identifier for the same chain (`wdk network list`),
// so the label is consistent between the CLI docs in wallet-config/README.md
// and this in-process SDK usage.
export const BLOCKCHAIN = "sepolia";

export interface WdkEnvConfig {
  seed: string;
  rpcUrl: string;
}

function readEnvConfig(): WdkEnvConfig {
  const seed = process.env.WDK_WALLET_SEED;
  const rpcUrl = process.env.RPC_URL;

  if (!seed) {
    throw new Error(
      "WDK_WALLET_SEED is not set. Run `npx wdk wallet create --name agentpay-test --words 24` " +
        "to generate a test-only seed phrase, then copy it into .env.local. NEVER use a wallet " +
        "that holds real funds."
    );
  }
  if (!rpcUrl) {
    throw new Error(
      "RPC_URL is not set. Point it at a testnet RPC endpoint (e.g. Ethereum Sepolia) in .env.local."
    );
  }
  if (!WDK.isValidSeed(seed)) {
    throw new Error("WDK_WALLET_SEED is not a valid BIP-39 seed phrase.");
  }

  return { seed, rpcUrl };
}

let cachedWdk: WDK | null = null;

/**
 * Returns a process-wide WDK instance with the EVM wallet manager registered.
 * Safe to call repeatedly — the instance is created once and reused.
 */
export function getWdk(): WDK {
  if (cachedWdk) return cachedWdk;

  const { seed, rpcUrl } = readEnvConfig();

  // `WalletManagerEvm` is structurally the right shape — it's the exact class
  // from @tetherto/wdk's own README quick-start example, passed to
  // registerWallet the same way. TS's structural check on registerWallet's
  // `W extends typeof WalletManager` constraint still trips on private fields
  // declared across two separately-resolved copies of @tetherto/wdk-wallet's
  // ambient types between these beta packages. This is a type-level-only
  // mismatch (verified against both packages' .d.ts files), not a runtime one.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cachedWdk = new WDK(seed).registerWallet(BLOCKCHAIN, WalletManagerEvm as any, {
    provider: rpcUrl,
  });

  return cachedWdk;
}

/**
 * Returns the WDK account for the given BIP-44 index (default: 0).
 * This is the account AgentPay's agent operates on behalf of the user.
 */
export async function getAgentAccount(index = 0) {
  const wdk = getWdk();
  return wdk.getAccount(BLOCKCHAIN, index);
}

/**
 * Disposes the cached WDK instance, erasing key material from memory.
 * Call on process shutdown, not between requests.
 */
export function disposeWdk(): void {
  cachedWdk?.dispose();
  cachedWdk = null;
}

/** Converts a human decimal amount (e.g. "0.03") to base units for a token with `decimals`. */
export function toBaseUnits(amount: string | number, decimals: number): bigint {
  const [whole, fraction = ""] = String(amount).split(".");
  const paddedFraction = (fraction + "0".repeat(decimals)).slice(0, decimals);
  const normalizedWhole = whole === "" || whole === "-" ? "0" : whole;
  return BigInt(normalizedWhole + paddedFraction);
}

/** Converts base units (bigint) back to a human decimal string for a token with `decimals`. */
export function fromBaseUnits(amount: bigint, decimals: number): string {
  const negative = amount < 0n;
  const value = negative ? -amount : amount;
  const str = value.toString().padStart(decimals + 1, "0");
  const whole = str.slice(0, str.length - decimals) || "0";
  const fraction = str.slice(str.length - decimals).replace(/0+$/, "");
  const result = fraction ? `${whole}.${fraction}` : whole;
  return negative ? `-${result}` : result;
}
