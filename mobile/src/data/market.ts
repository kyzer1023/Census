// Hooks for the original UI's market sections (Home highlights, timeline, Activity,
// Insights charts, company holdings chart, at a glance, reported changes, list filters).
// Each tries the requested endpoint and, until Kyzer serves it, falls back to the
// labelled sample in market-sample.ts. Screens show <SampleNote> whenever `sample` is true.

import { daysBetween } from '../lib/format';
import { DEMO, useApi } from './api';
import { sample } from './market-sample';
import type { Change, ChangesResponse, MarketCompany, Summary } from './market-types';

export * from './market-types';

export type Market<T> = { data: T; sample: boolean; endpoint: string; loading: boolean };

function market<T>(endpoint: string, load: ReturnType<typeof useApi<T>>, fallback: T): Market<T> {
  return {
    data: load.data ?? fallback,
    sample: load.state !== 'live',
    endpoint,
    loading: load.state === 'loading',
  };
}

export const ACTIVITY_SINCE = sample.changes.since;

export function useSummary(): Market<Summary> {
  const path = '/api/summary?coin=SOL';
  return market(path, useApi<Summary>(path, sample.summary, DEMO), sample.summary);
}

export function useChanges(): Market<ChangesResponse> {
  const path = `/api/changes?coin=SOL&since=${ACTIVITY_SINCE}`;
  return market(path, useApi<ChangesResponse>(path, sample.changes, DEMO), sample.changes);
}

const sampleCompany = (id: string) => sample.companies.find((c) => c.id === id);

/** Treasury record + history for one company. `data` is undefined when neither the API nor the sample has it. */
export function useMarketCompany(id: string): Market<MarketCompany | undefined> {
  const path = `/api/companies/${encodeURIComponent(id)}`;
  const fallback = sampleCompany(id);
  const load = useApi<MarketCompany>(path, fallback, DEMO);
  return { data: load.data ?? fallback, sample: load.state !== 'live', endpoint: path, loading: load.state === 'loading' };
}

/** List fields for every company, keyed by Census id (sample until /api/companies carries them). */
export function marketListFields(id: string): MarketCompany | undefined {
  return sampleCompany(id);
}

/* ---------- Selection and totals over reported changes (no figure is recomputed) ---------- */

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
