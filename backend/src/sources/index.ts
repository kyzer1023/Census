import type { Config } from "../config.ts";
import type { ReportSources } from "../report/build.ts";
import type { LiveSource, SolPriceEvidence, StakePoolEvidence } from "../report/types.ts";
import { readSolPrice } from "./coingecko.ts";
import type { LiveDependencies } from "./live.ts";
import { readStakePool } from "./stake-pool.ts";

type LiveData = { solPrice: SolPriceEvidence; stakePool: StakePoolEvidence };

type CacheEntry<T> =
  | { pending: Promise<LiveSource<T>> }
  | { value: LiveSource<T>; expiresAt: number };

const successTtlMs: Record<keyof LiveData, number> = { solPrice: 60_000, stakePool: 300_000 };
const failureTtlMs = 15_000;

export function createLiveSources(
  config: Config,
  overrides: Partial<LiveDependencies> = {},
): ReportSources {
  const { fetch = globalThis.fetch, now = Date.now, timeoutMs = 5_000 } = overrides;
  const deps = { fetch, now, timeoutMs };
  const cache: { [K in keyof LiveData]: { entry?: CacheEntry<LiveData[K]> } } = {
    solPrice: {},
    stakePool: {},
  };

  function cached<K extends keyof LiveData>(
    key: K,
    read: () => Promise<LiveSource<LiveData[K]>>,
  ): Promise<LiveSource<LiveData[K]>> {
    const slot: { entry?: CacheEntry<LiveData[K]> } = cache[key];
    const { entry } = slot;
    if (entry && "pending" in entry) return entry.pending;
    if (entry && now() < entry.expiresAt) return Promise.resolve(entry.value);

    const pending = read().then((value) => {
      const ttl = value.status === "ok" ? successTtlMs[key] : failureTtlMs;
      slot.entry = { value, expiresAt: now() + ttl };
      return value;
    });
    slot.entry = { pending };
    return pending;
  }

  return {
    solPrice: () => cached("solPrice", () => readSolPrice(config, deps)),
    stakePool: () => cached("stakePool", () => readStakePool(config, deps)),
  };
}
