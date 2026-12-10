import type { Config } from "../config.ts";
import { latestDisclosedHoldings, sourceLinks } from "../report/dfdv-inputs.ts";
import type { LiveSource, SolPriceEvidence } from "../report/types.ts";
import { fetchJson, isRecord, readLive, SourceError } from "./live.ts";
import type { LiveDependencies } from "./live.ts";

export function readSolPrice(
  config: Pick<Config, "coinGeckoApiKey" | "coinGeckoApiTier">,
  deps: LiveDependencies,
): Promise<LiveSource<SolPriceEvidence>> {
  const { coinGeckoApiKey: key, coinGeckoApiTier: tier } = config;
  const pro = Boolean(key) && tier === "pro";
  const host = pro ? "pro-api.coingecko.com" : "api.coingecko.com";
  const headers = key ? { [pro ? "x-cg-pro-api-key" : "x-cg-demo-api-key"]: key } : undefined;
  const url = `https://${host}/api/v3/simple/price?ids=solana&vs_currencies=usd&include_last_updated_at=true`;
  return readLive(async (signal) => {
    const payload = await fetchJson(deps.fetch, url, { headers, signal });
    const solana = isRecord(payload) ? payload.solana : undefined;
    if (!isRecord(solana)) throw new SourceError("invalid_response");

    const { usd: solUsd, last_updated_at: timestamp } = solana;
    const holdings = latestDisclosedHoldings.solAndEquivalents;
    if (typeof solUsd !== "number" || solUsd <= 0 || !Number.isFinite(solUsd * holdings)
      || typeof timestamp !== "number" || !Number.isSafeInteger(timestamp)
      || timestamp <= 0 || timestamp > 8_640_000_000_000) {
      throw new SourceError("invalid_response");
    }

    return {
      solUsd,
      quotedAt: new Date(timestamp * 1000).toISOString(),
      estimatedGrossTreasuryUsd: {
        usd: holdings * solUsd,
        solAndEquivalents: holdings,
        holdingsAsOf: latestDisclosedHoldings.asOf,
        formula: "Latest disclosed SOL and equivalents × CoinGecko SOL/USD quote",
        caveat: "The estimate values each SOL equivalent at one SOL and shows gross value before debt and preferred claims.",
      },
      attribution: { text: "Data powered by CoinGecko", url: "https://www.coingecko.com/en/api" },
      sourceIds: [sourceLinks.price.id, latestDisclosedHoldings.sourceId],
    };
  }, deps);
}
