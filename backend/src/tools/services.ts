import type { Config } from "../config.ts";
import { readStakePool } from "../tools/stake-pool.ts";
import type { LiveDependencies } from "../tools/live.ts";
import { cachedReader } from "./cache.ts";
import { createCoinGecko } from "./coingecko.ts";
import { createSec } from "./sec.ts";
import type { TreasuryDisclosure } from "../verify/treasury-disclosures.ts";

export function createServices(config: Config, overrides: Partial<LiveDependencies> & {
  disclosures?: readonly TreasuryDisclosure[];
} = {}) {
  const deps = { fetch: globalThis.fetch, now: Date.now, timeoutMs: 5_000, ...overrides };
  return {
    now: deps.now,
    sec: createSec(config.secUserAgent, deps),
    gecko: createCoinGecko(config, deps, overrides.disclosures),
    pool: cachedReader((stakePoolAddress: string) => readStakePool({ ...config, stakePoolAddress }, deps),
      deps.now, 300_000),
  };
}
export type Services = ReturnType<typeof createServices>;
