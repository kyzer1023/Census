import type { Config } from "../config.ts";

export function secretDetector(config: Config) {
  const rpc = new URL(config.solanaRpcUrl);
  const headerAndQueryValues = [...Object.values(config.llmHttpHeaders), ...rpc.searchParams.values()];
  const secrets = [
    config.llmApiKey, config.coinGeckoApiKey, config.agentAdminToken,
    rpc.href.includes("?") ? rpc.href : undefined,
    ...headerAndQueryValues.filter(value => value.length >= 8),
  ].filter((value): value is string => Boolean(value));
  return function containsSecret(value: unknown): boolean {
    if (typeof value === "string") return secrets.some(secret => value.includes(secret));
    if (Array.isArray(value)) return value.some(containsSecret);
    if (value && typeof value === "object") {
      return Object.entries(value).some(([key, item]) => containsSecret(key) || containsSecret(item));
    }
    return false;
  };
}
