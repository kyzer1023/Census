import { isIP } from "node:net";
import { resolve } from "node:path";
import { DFDVSOL_POOL_ADDRESS, isPublicKey } from "./tools/solana-addresses.ts";

function boundedNumber(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number, integer = true) {
  const raw = env[name] ?? String(fallback);
  const value = Number(raw);
  if (!/^\d+(?:\.\d+)?$/.test(raw) || value < min || value > max || (integer && !Number.isInteger(value))) {
    throw new Error(name + " is outside the accepted range.");
  }
  return value;
}

const forbiddenHeaders = new Set([
  "authorization", "content-type", "content-length", "host", "connection", "keep-alive",
  "proxy-connection", "proxy-authenticate", "proxy-authorization", "te", "trailer",
  "transfer-encoding", "upgrade", "expect",
]);
const controls = /[\x00-\x1f\x7f-\x9f]/;
function parseLlmHeaders(raw: string | undefined): Record<string, string> {
  if (!raw?.trim()) return {};
  const invalid = () => new Error("LLM_HTTP_HEADERS must be a JSON object with valid, permitted HTTP headers.");
  let decoded: unknown;
  try { decoded = JSON.parse(raw); } catch { throw invalid(); }
  if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) throw invalid();
  const result = new Map<string, string>();
  for (const [name, value] of Object.entries(decoded)) {
    const key = name.toLowerCase();
    if (!/^[!#$%&'*+.^_|~0-9A-Za-z\x60-]+$/.test(name) || forbiddenHeaders.has(key) || result.has(key) ||
      typeof value !== "string" || controls.test(value) || /[^\x00-\xff]/.test(value)) throw invalid();
    result.set(key, value);
  }
  return Object.fromEntries(result);
}

function visibleSecret(env: NodeJS.ProcessEnv, name: string) {
  const value = env[name]?.trim() || undefined;
  if (value && /[^\x21-\x7e]/.test(value)) throw new Error(name + " must contain only visible ASCII characters.");
  return value;
}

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

  const llmBaseUrl = URL.parse(env.LLM_BASE_URL ?? "https://codex.dexai.link/v1");
  const loopback = llmBaseUrl && ["localhost", "127.0.0.1", "[::1]"].includes(llmBaseUrl.hostname);
  if (!llmBaseUrl || (llmBaseUrl.protocol !== "https:" && !(loopback && llmBaseUrl.protocol === "http:")) ||
    llmBaseUrl.username || llmBaseUrl.password || llmBaseUrl.href.includes("#") || llmBaseUrl.href.includes("?")) {
    throw new Error("LLM_BASE_URL must be HTTPS or loopback HTTP, without userinfo, query or fragment.");
  }
  const llmModel = env.LLM_MODEL?.trim() || "gpt-6.2-sol";
  if (controls.test(llmModel) || llmModel.length > 200) throw new Error("LLM_MODEL must be a valid model name.");
  const secUserAgent = env.SEC_USER_AGENT ?? "Census Research research@example.com";
  if (!secUserAgent.trim() || /[^\x20-\x7e]/.test(secUserAgent)) throw new Error("SEC_USER_AGENT must be a valid User-Agent.");
  const reportStoreDir = env.REPORT_STORE_DIR?.trim();
  if (reportStoreDir?.includes("\0")) throw new Error("REPORT_STORE_DIR must be a valid filesystem path.");
  const agentAdminToken = visibleSecret(env, "AGENT_ADMIN_TOKEN");
  if (agentAdminToken && agentAdminToken.length < 16) {
    throw new Error("AGENT_ADMIN_TOKEN must contain at least 16 visible ASCII characters.");
  }

  return {
    port,
    host,
    coinGeckoApiTier,
    coinGeckoApiKey,
    solanaRpcUrl: rpcUrl.href,
    stakePoolAddress,
    llmBaseUrl: llmBaseUrl.href.replace(/\/+$/, ""),
    llmModel,
    llmApiKey: visibleSecret(env, "LLM_API_KEY"),
    llmHttpHeaders: parseLlmHeaders(env.LLM_HTTP_HEADERS),
    secUserAgent,
    reportStoreDir: reportStoreDir ? resolve(reportStoreDir) : undefined,
    agentAdminToken,
    agentMaxSteps: boundedNumber(env, "AGENT_MAX_STEPS", 40, 1, 160),
    agentRunTimeoutMs: boundedNumber(env, "AGENT_RUN_TIMEOUT_MS", 600_000, 1, 1_800_000),
    agentScheduleMinutes: boundedNumber(env, "AGENT_SCHEDULE_MINUTES", 360, 0, 10080),
    agentMaxCompanies: boundedNumber(env, "AGENT_MAX_COMPANIES", 10, 1, 100),
    criteria: {
      crossSourceTolerance: boundedNumber(env, "CROSS_SOURCE_TOLERANCE", 0.02, 0, 1, false),
      stalePriceMinutes: boundedNumber(env, "STALE_PRICE_MINUTES", 60, 1, 525600),
      staleOnchainMinutes: boundedNumber(env, "STALE_ONCHAIN_MINUTES", 60, 1, 525600),
      staleTreasuryDays: boundedNumber(env, "STALE_TREASURY_DAYS", 30, 1, 3650),
      staleFilingDays: boundedNumber(env, "STALE_FILING_DAYS", 120, 1, 3650),
    },
    staticDir: staticDir ? resolve(staticDir) : undefined,
  };
}

export type Config = ReturnType<typeof parseConfig>;
