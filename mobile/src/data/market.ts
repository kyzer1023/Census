import { daysBetween } from '../lib/format';
import { useApi } from './api';
import type { Change, ChangesResponse, MarketCompany, Summary } from './market-types';

export * from './market-types';

export const useSummary = () => useApi<Summary>('/api/summary?coin=SOL');
export const useChanges = () => useApi<ChangesResponse>('/api/changes?coin=SOL');
export const useMarketCompany = (id: string) => useApi<MarketCompany>('/api/companies/' + encodeURIComponent(id));

export const QUIET_DAYS = 90;


export function isQuiet(lastChangeDate: string, asOf: string): boolean {
  return daysBetween(lastChangeDate, asOf) > QUIET_DAYS;
}

/** Group changes (newest first) by calendar month. */
export function groupByMonth(changes: Change[]): { month: string; items: Change[] }[] {
  const groups: { month: string; items: Change[] }[] = [];
  for (const change of changes) {
    const month = change.date.slice(0, 7);
    const last = groups[groups.length - 1];
    if (last && last.month === month) last.items.push(change);
    else groups.push({ month, items: [change] });
  }
  return groups;
}

export function flowTotals(changes: Change[]) {
  const buys = changes.filter((c) => c.delta > 0);
  const sells = changes.filter((c) => c.delta < 0);
  const added = buys.reduce((sum, c) => sum + c.delta, 0);
  const reduced = sells.reduce((sum, c) => sum + c.delta, 0);
  return { added, reduced, net: added + reduced, buyCount: buys.length, sellCount: sells.length, count: changes.length };
}

/** Consecutive buys, newest first, for one company. */
export function buyStreak(changes: Change[], companyId: string): number {
  let streak = 0;
  for (const change of changes) {
    if (change.companyId !== companyId) continue;
    if (change.delta > 0) streak += 1;
    else break;
  }
  return streak;
}

export type Highlights = {
  latestBigAdd?: Change;
  biggestSale?: Change;
  flow: ReturnType<typeof flowTotals>;
  alsoMoved: Change[];
};

/** Big add = at least 100k SOL. Picks only from the activity window. */
export function highlights(changes: Change[]): Highlights {
  const latestBigAdd = changes.find((c) => c.delta >= 100_000);
  const biggestSale = changes.reduce<Change | undefined>(
    (min, c) => (c.delta < 0 && (!min || c.delta < min.delta) ? c : min),
    undefined,
  );
  const featured = new Set([latestBigAdd?.companyId, biggestSale?.companyId]);
  const alsoMoved: Change[] = [];
  for (const change of changes) {
    if (featured.has(change.companyId)) continue;
    featured.add(change.companyId);
    alsoMoved.push(change);
    if (alsoMoved.length === 2) break;
  }
  return { latestBigAdd, biggestSale, flow: flowTotals(changes), alsoMoved };
}
