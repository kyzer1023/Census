import { createHash } from "node:crypto";
import { dfdvProfile } from "./profiles.ts";
import type { CompanyProfile } from "./profiles.ts";
import type { Config } from "../config.ts";
import type { ReportedHoldings } from "../report/types.ts";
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
  let entityIds = new Map<string, string>();
  async function list(): Promise<DirectoryEntry[]> {
    const [companies, entities] = await Promise.all([services.gecko.companies(), services.gecko.entities()]);
    if (entities.status === "ok") entityIds = new Map(entities.data.map(entry => [entry.symbol.toUpperCase(), entry.id]));
    if (companies.status !== "ok") return previous;
    const entries = new Map<string, DirectoryEntry>([["dfdv", seed]]);
    const sorted = [...companies.data].sort((a, b) => b.holdings - a.holdings);
    for (const row of sorted) {
      const symbol = row.symbol.toUpperCase();
      const entityId = entityIds.get(symbol);
      const isDfdv = entityId === dfdv.company.coingeckoEntityId || symbol === "DFDV.US";
      const profile = isDfdv ? dfdv : {
        company: {
          id: entityId ?? "holder-" + createHash("sha256").update(symbol).digest("hex"),
          name: row.name,
          ticker: symbol.split(".")[0],
          ...(entityId ? { coingeckoEntityId: entityId } : {}),
        },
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
