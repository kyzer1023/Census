// Shapes the report API returns. The app reads only these types, so swapping the
// local fixture for the backend only changes `src/data/index.ts`.
// Endpoint per type is noted on each one; full contract in docs/api-contract.md.

export type Coin = 'SOL' | 'BTC' | 'ETH' | 'Other';

/** verified = checked against the company's filing by the team; reported = CoinGecko record. */
export type Badge = 'verified' | 'reported';

export type Point = { date: string; value: number };

/** Item of GET /api/changes. Source: CoinGecko /public_treasury/{id}/transaction_history. */
export type Change = {
  companyId: string;
  /** ISO date of the report CoinGecko or the filing records */
  date: string;
  /** SOL added (+) or removed (−) */
  delta: number;
  balanceAfter: number;
  sourceUrl?: string;
};

export type Source = {
  title: string;
  detail: string;
  /** null while the link is still being confirmed */
  url: string | null;
};

/** Selina: values read from the company's filing on that date. */
export type PerShareSnapshot = { date: string; sol: number; adjustedShares: number };

/** Part of GET /api/companies/{id}. DFDV only for milestone 1; every field is verified by Selina. */
export type Finding = {
  from: PerShareSnapshot;
  to: PerShareSnapshot;
  sources: Source[];
  /** Shown on the evidence sheet while a figure is still being checked */
  caveat?: string;
};

/** GET /api/companies (list fields) and GET /api/companies/{id} (all fields). */
export type Company = {
  id: string;
  name: string;
  shortName: string;
  ticker: string;
  exchange?: string;
  badge: Badge;
  coin: Coin;
  holdings: number;
  holdingsDate: string;
  usdValue?: number;
  /** CoinGecko mNAV, shown as given. null when CoinGecko has none. */
  mnav?: number | null;
  /** null = not disclosed in the dataset */
  costBasisUsd?: number | null;
  reportCount?: number;
  firstReportDate?: string;
  lastChange: { date: string; delta: number; sourceUrl?: string };
  history?: Point[];
  finding?: Finding;
  /** Written by a model from the computed figures only */
  plainEnglish?: string;
};

/** GET /api/summary?coin=SOL. Pre-aggregated across all companies by the backend. */
export type Summary = {
  snapshotDate: string;
  coin: Coin;
  coinCounts: Record<Exclude<Coin, 'Other'>, number>;
  treasuryCount: number;
  datasetCompanyCount: number;
  medianDaysSinceLastChange: number;
  quiet: { quietCount: number; activeCompanyIds: string[] };
  noCostBasisCount: number;
  monthlyNet: { year: number; values: number[]; boughtTotal: number; soldTotal: number; troughNote?: string };
  concentration: { totalHeld: number; shares: { label: string; share: number }[] };
  mnav: { companyId: string; label: string; value: number }[];
  mnavCount: number;
};

/** What the fixture bundles today: summary + companies + changes in one object. */
export type Dataset = {
  summary: Summary;
  companies: Company[];
  /** Reported changes since the activity window start, newest first */
  changes: Change[];
  activitySince: string;
};
