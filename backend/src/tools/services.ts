import type { Config } from "../config.ts";
import { readStakePool } from "../sources/stake-pool.ts";
import type { LiveDependencies } from "../sources/live.ts";
import { cachedReader } from "./cache.ts";
import { createCoinGecko } from "./coingecko.ts";
import { createSec } from "./sec.ts";

export function createServices(config: Config, overrides: Partial<LiveDependencies> = {}) {
  const deps = { fetch: globalThis.fetch, now: Date.now, timeoutMs: 5_000, ...overrides };
  return {
    now: deps.now,
    sec: createSec(config.secUserAgent, deps),
    gecko: createCoinGecko(config, deps),
    pool: cachedReader((stakePoolAddress: string) => readStakePool({ ...config, stakePoolAddress }, deps),
      deps.now, 300_000),
  };
}
export type Services = ReturnType<typeof createServices>;
