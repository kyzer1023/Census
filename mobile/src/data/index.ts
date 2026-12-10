// Data access and the deterministic calculations behind every screen.
// Today this reads the bundled fixture; point `dataset` at the report API later.
//
// API endpoints this file will call (full contract: docs/api-contract.md).
// Base URL comes from EXPO_PUBLIC_API_URL. The CoinGecko key stays on the backend, never here.
//
//   GET /api/summary?coin=SOL                → Summary       (Kyzer builds; Selina checks mNAV labelling)
//   GET /api/companies?coin=SOL              → Company[]     (list fields only)
//   GET /api/companies/{id}                  → Company       (+ history, finding, plainEnglish)
//                                                            Selina verifies `finding` inputs and sources
//   GET /api/changes?coin=SOL&since=YYYY-MM-DD → { since, changes: Change[] } newest first
//   GET /api/status                          → source freshness (optional, milestone 2)
//
// The backend sends raw inputs only. Totals, streaks, highlights and per-share
// math are computed below so they stay deterministic and testable.

import { daysBetween } from '../lib/format';
import { fixture } from './fixture';
import type { Change, Company, Finding } from './types';

export * from './types';

export const dataset = fixture;
export const { summary } = dataset;

export const QUIET_DAYS = 90;

export function getCompany(id: string): Company | undefined {
  return dataset.companies.find((c) => c.id === id);
}

export function companyName(id: string): string {
  return getCompany(id)?.name ?? id;
}

export function isQuiet(company: Company, asOf = summary.snapshotDate): boolean {
  return daysBetween(company.lastChange.date, asOf) > QUIET_DAYS;
}

export function companiesBySize(): Company[] {
  return [...dataset.companies].sort((a, b) => b.holdings - a.holdings);
}

export function changesFor(companyId: string): Change[] {
  return dataset.changes.filter((c) => c.companyId === companyId);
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

/** Number of consecutive buys, newest first, for one company. */
export function buyStreak(companyId: string): number {
  let streak = 0;
  for (const change of changesFor(companyId)) {
    if (change.delta > 0) streak += 1;
    else break;
  }
  return streak;
}

export function perShare(finding: Finding) {
  const before = finding.from.sol / finding.from.adjustedShares;
  const after = finding.to.sol / finding.to.adjustedShares;
  return {
    before,
    after,
    solChange: finding.to.sol / finding.from.sol - 1,
    sharesChange: finding.to.adjustedShares / finding.from.adjustedShares - 1,
    perShareChange: after / before - 1,
  };
}

export type Highlights = {
  latestBigAdd?: Change;
  biggestSale?: Change;
  flow: ReturnType<typeof flowTotals>;
  alsoMoved: Change[];
};

/** Big add = at least 100k SOL. Picks are made only from the activity window. */
export function highlights(): Highlights {
  const changes = dataset.changes;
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
