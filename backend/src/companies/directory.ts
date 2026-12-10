import { dfdvProfile } from "./profiles.ts";
import type { CompanyProfile } from "./profiles.ts";
import type { Config } from "../config.ts";
import type { ReportedHoldings } from "../report/contract.ts";
import { coinGeckoAttribution } from "../tools/coingecko.ts";
import type { Services } from "../tools/services.ts";

export interface DirectoryEntry {
  profile: CompanyProfile;
  holdings: ReportedHoldings | null;
}

export function createDirectory(config: Config, services: Services) {
  const dfdv = dfdvProfile(config);
  const seed: DirectoryEntry = { profile: dfdv, holdings: null };
  let previous = [seed];
  async function list(): Promise<DirectoryEntry[]> {
    const [companies, entities] = await Promise.all([services.gecko.companies(), services.gecko.entities()]);
    if (companies.status !== "ok" || entities.status !== "ok") return previous;
    const ids = new Map(entities.data.map(entry => [entry.symbol, entry.id]));
    const entries = new Map<string, DirectoryEntry>([["dfdv", seed]]);
    const sorted = [...companies.data].sort((a, b) => b.holdings - a.holdings);
    for (const row of sorted) {
      const id = ids.get(row.symbol);
      if (!id) continue;
      const isDfdv = id === dfdv.company.coingeckoEntityId;
      const profile = isDfdv ? dfdv : {
        company: { id, name: row.name, ticker: row.symbol.split(".")[0], coingeckoEntityId: id },
      };
      if (!isDfdv && entries.has(profile.company.id)) continue;
      entries.set(profile.company.id, { profile, holdings: {
        status: "reported", value: String(row.holdings), fetchedAt: companies.fetchedAt, attribution: coinGeckoAttribution,
      } });
    }
    previous = [...entries.values()];
    return previous;
  }

  async function find(id: string): Promise<CompanyProfile | undefined> {
    if (id === "dfdv") return dfdv;
    return (await list()).find(entry => entry.profile.company.id === id)?.profile;
  }
  return { list, find };
}
export type CompanyDirectory = ReturnType<typeof createDirectory>;
