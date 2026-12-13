import type { CompanyDirectory } from "../companies/directory.ts";
import type { Services } from "../tools/services.ts";
import { coinGeckoAttribution } from "../tools/coingecko.ts";
import type { ChangesResponse, MarketSnapshot } from "./market-types.ts";
export type { MarketSnapshot } from "./market-types.ts";

const day = 86_400_000;
const dateKey = (time: number) => new Date(time).toISOString().slice(0, 10);

async function collect(directory: CompanyDirectory, services: Services): Promise<MarketSnapshot | null> {
  const entries = (await directory.list()).filter(row => row.holdings);
  if (!entries.length) return null;
  const fetchedAt = entries[0].holdings!.fetchedAt;
  // The directory can keep an old successful result during an upstream outage.
  // Never describe that cached directory as today's market snapshot.
  if (services.now() - Date.parse(fetchedAt) > 300_000) return null;
  const snapshotDate = dateKey(Date.parse(fetchedAt));
  const quote = await services.gecko.price();
  const price = quote.status === "ok" && Date.parse(quote.data.quotedAt) <= services.now() ? quote.data : null;
  const year = Number(snapshotDate.slice(0, 4));
  const amounts = entries.map(row => Number(row.holdings!.value));
  const totalHeld = amounts.reduce((sum, amount) => sum + amount, 0);
  async function companyAt(i: number) {
    const { profile: { company } } = entries[i];
    const entity = company.coingeckoEntityId;
    const [history, treasury] = entity ? await Promise.all([services.gecko.history(entity), services.gecko.treasury(entity)]) : [];
    const details = treasury?.status === "ok" ? treasury.data : undefined;
    const rows = history?.status === "ok" ? history.data.filter(r => r.date <= snapshotDate) : [];
    const changes = rows.flatMap(row => row.delta === undefined || row.delta === 0 ? [] : [{
      date: row.date, companyId: company.id, delta: row.delta, balanceAfter: row.holdings,
      ...(row.sourceUrl && { sourceUrl: row.sourceUrl }),
    }]);
    return {
      id: company.id, name: company.name, ticker: company.ticker, shortName: company.ticker,
      coin: "SOL" as const, holdings: amounts[i], fetchedAt, snapshotDate,
      ...(price && { estimate: { quotedAt: price.quotedAt, solUsd: price.usd,
        usd: Math.round(amounts[i] * price.usd * 100) / 100 } }),
      ...(details && { mnav: details.mnav, costBasisUsd: details.costBasisUsd }),
      history: rows.map(r => ({ date: r.date, value: r.holdings })).reverse(),
      changes, lastChange: changes[0] ?? null, firstReportDate: changes.at(-1)?.date,
      reportCount: changes.length, attribution: coinGeckoAttribution,
    };
  }
  // Limit upstream concurrency and share the same snapshot across all public routes.
  const companies: Awaited<ReturnType<typeof companyAt>>[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < entries.length) {
      const index = next++;
      companies[index] = await companyAt(index);
    }
  }));
  const changes = companies.flatMap(c => c.changes).sort((a, b) => b.date.localeCompare(a.date));
  const mnav = companies.flatMap(c => c.mnav ? [{ companyId: c.id, label: c.ticker, value: c.mnav }] : [])
    .sort((a, b) => b.value - a.value);
  const monthlyNet = { year, values: Array<number>(Number(snapshotDate.slice(5, 7))).fill(0), boughtTotal: 0, soldTotal: 0 };
  for (const { date, delta } of changes) {
    if (Number(date.slice(0, 4)) !== year) continue;
    monthlyNet.values[Number(date.slice(5, 7)) - 1] += delta;
    if (delta > 0) monthlyNet.boughtTotal += delta;
    else monthlyNet.soldTotal += delta;
  }
  const activity = companies.flatMap(c => c.lastChange ?
    [{ id: c.id, days: (Date.parse(snapshotDate) - Date.parse(c.lastChange.date)) / day }] : []).sort((a, b) => a.days - b.days);
  const middle = Math.floor(activity.length / 2);
  const median = activity.length ? (activity[middle].days + activity[activity.length - 1 - middle].days) / 2 : null;
  const sorted = [...companies].sort((a, b) => b.holdings - a.holdings);
  const shares = totalHeld > 0 ? sorted.slice(0, 5).map(c => ({ label: c.ticker, share: c.holdings / totalHeld })) : [];
  const remaining = sorted.slice(5).reduce((sum, c) => sum + c.holdings, 0);
  if (remaining > 0) shares.push({ label: "Others", share: remaining / totalHeld });
  const summary = {
    snapshotDate, fetchedAt, coin: "SOL" as const, treasuryCount: entries.length,
    datasetCompanyCount: activity.length, medianDaysSinceLastChange: median,
    quiet: { quietCount: activity.filter(item => item.days > 90).length,
      activeCompanyIds: activity.filter(item => item.days <= 90).map(item => item.id) },
    noCostBasisCount: companies.filter(c => c.costBasisUsd === null).length,
    detailCount: companies.filter(c => c.costBasisUsd !== undefined).length,
    monthlyNet, concentration: { totalHeld, shares }, mnav, mnavCount: mnav.length,
    listing: Object.fromEntries(companies.map(c => [c.id, { id: c.id, lastChange: c.lastChange }])),
    attribution: coinGeckoAttribution,
  };
  return { summary, companies, changes };
}

export type MarketReader = () => Promise<MarketSnapshot | null>;

export function createMarket(directory: CompanyDirectory, services: Services): MarketReader {
  let pending: ReturnType<typeof collect> | undefined;
  let expires = 0;
  return () => {
    if (!pending || services.now() >= expires) {
      expires = Infinity;
      pending = collect(directory, services).then(data => {
        expires = services.now() + (data && data.summary.datasetCompanyCount ? 300_000 : 15_000);
        return data;
      }).catch(() => {
        expires = services.now() + 15_000;
        return null;
      });
    }
    return pending;
  };
}

export function activityFrom(snapshot: MarketSnapshot, since?: string | null): ChangesResponse {
  const { summary, changes } = snapshot;
  const start = since ?? dateKey(Date.parse(summary.snapshotDate) - 90 * day);
  return { since: start, snapshotDate: summary.snapshotDate, changes: changes.filter(c => c.date >= start),
    attribution: summary.attribution, reportingCount: summary.datasetCompanyCount, treasuryCount: summary.treasuryCount };
}
