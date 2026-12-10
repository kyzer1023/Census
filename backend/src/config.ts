import { isIP } from "node:net";
import { resolve } from "node:path";
import { DFDVSOL_POOL_ADDRESS, isPublicKey } from "./sources/solana-addresses.ts";

export function parseConfig(env: NodeJS.ProcessEnv) {
  const port = Number(env.PORT ?? "8787");
  if (!/^\d+$/.test(env.PORT ?? "8787") || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer from 1 to 65535.");
  }

  const host = env.HOST ?? "0.0.0.0";
  const hostname = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.?$/i;
  if (!isIP(host) && (host.length > 253 || !hostname.test(host))) {
    throw new Error("HOST must be a hostname or an IP address.");
  }

  const coinGeckoApiTier = env.COINGECKO_API_TIER ?? "demo";
  if (coinGeckoApiTier !== "demo" && coinGeckoApiTier !== "pro") {
    throw new Error("COINGECKO_API_TIER must be demo or pro.");
  }
  const coinGeckoApiKey = env.COINGECKO_API_KEY?.trim() || undefined;
  if (coinGeckoApiKey && /[^\x21-\x7E]/.test(coinGeckoApiKey)) {
    throw new Error("COINGECKO_API_KEY must contain only visible ASCII characters.");
  }

  const rpcUrl = URL.parse(env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com");
  if (!rpcUrl || !["https:", "http:"].includes(rpcUrl.protocol)
    || rpcUrl.username || rpcUrl.password || rpcUrl.hash) {
    throw new Error("SOLANA_RPC_URL must be an HTTP or HTTPS URL without userinfo or a fragment.");
  }

  const stakePoolAddress = env.DFDVSOL_STAKE_POOL_ADDRESS ?? DFDVSOL_POOL_ADDRESS;
  if (!isPublicKey(stakePoolAddress)) {
    throw new Error("DFDVSOL_STAKE_POOL_ADDRESS must be a Solana public key.");
  }

  const staticDir = env.STATIC_DIR?.trim();
  if (staticDir?.includes("\0")) {
    throw new Error("STATIC_DIR must be a valid filesystem path.");
  }

  return {
    port,
    host,
    coinGeckoApiTier,
    coinGeckoApiKey,
    solanaRpcUrl: rpcUrl.href,
    stakePoolAddress,
    staticDir: staticDir ? resolve(staticDir) : undefined,
  };
}

export type Config = ReturnType<typeof parseConfig>;
