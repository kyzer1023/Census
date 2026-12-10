import type { Config } from "../config.ts";

export function secretDetector(config: Config) {
  const rpc = new URL(config.solanaRpcUrl);
  const secrets = [
    config.llmApiKey, ...Object.values(config.llmHttpHeaders),
    config.coinGeckoApiKey, config.agentAdminToken, ...rpc.searchParams.values(),
    ...(rpc.search ? [rpc.href] : []),
  ].filter((value): value is string => value !== undefined && value.length >= 8);
  return function containsSecret(value: unknown): boolean {
    if (typeof value === "string") return secrets.some(secret => value.includes(secret));
    if (Array.isArray(value)) return value.some(containsSecret);
    if (value && typeof value === "object") {
      return Object.entries(value).some(([key, item]) => containsSecret(key) || containsSecret(item));
    }
    return false;
  };
}
