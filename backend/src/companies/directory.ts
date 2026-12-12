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

function holderId(symbol: string): string {
  const normalized = symbol.toLowerCase();
  const slug = normalized.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const reserved = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/;
  if (/^[a-z0-9]+(?:\.[a-z0-9]+)*$/.test(normalized) && !reserved.test(slug)) return slug;
  const hash = createHash("sha256").update(normalized).digest("hex").slice(0, 32);
  return (slug.slice(0, 40) || "holder") + "_" + hash;
}

export function createDirectory(config: Config, services: Services) {
  const dfdv = dfdvProfile(config);
  const seed: DirectoryEntry = { profile: dfdv, holdings: null };
  let previous: Awaited<ReturnType<Services["gecko"]["companies"]>> | undefined;
  let entityIds = new Map<string, string>();
  async function list(): Promise<DirectoryEntry[]> {
    const [fresh, entities] = await Promise.all([services.gecko.companies(), services.gecko.entities()]);
    if (entities.status === "ok") entityIds = new Map(entities.data.map(entry => [entry.symbol.toUpperCase(), entry.id]));
    const companies = fresh.status === "ok" ? fresh : previous;
    if (companies?.status !== "ok") return [seed];
    previous = companies;
    const entries = new Map<string, DirectoryEntry>([["dfdv", seed]]);
    const sorted = [...companies.data].sort((a, b) => b.holdings - a.holdings);
    for (const row of sorted) {
      const symbol = row.symbol.toUpperCase();
      const entityId = entityIds.get(symbol);
      const isDfdv = symbol === "DFDV.US" || symbol === "DFDV";
      const market = symbol.split(".").at(1);
      const listing = { listingSymbol: symbol, ...(market && { listingMarket: market }) };
      const profile = isDfdv ? { ...dfdv, company: { ...dfdv.company, ...listing } } : {
        company: {
          id: holderId(row.symbol),
          name: row.name,
          ticker: symbol.split(".")[0],
          ...listing,
          ...(entityId ? { coingeckoEntityId: entityId } : {}),
        },
      };
      if (!isDfdv && entries.has(profile.company.id)) continue;
      entries.set(profile.company.id, { profile, holdings: {
        status: "reported", value: String(row.holdings), fetchedAt: companies.fetchedAt, attribution: coinGeckoAttribution,
        measuredAt: null, freshness: "unavailable",
      } });
    }
    return [...entries.values()];
  }

  async function find(id: string): Promise<CompanyProfile | undefined> {
    if (id === "dfdv") return dfdv;
    return (await list()).find(entry => entry.profile.company.id === id)?.profile;
  }
  return { list, find };
}
export type CompanyDirectory = ReturnType<typeof createDirectory>;
