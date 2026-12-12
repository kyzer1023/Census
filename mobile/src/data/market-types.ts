// Treasury market data the original UI needs and the backend does not serve yet.
// Requested from Kyzer on PR #1; full list in docs/api-contract.md ("Requested endpoints").
// All of it is CoinGecko-reported data, labelled as CoinGecko's, never as Verified.
//
//   GET /api/summary?coin=SOL                    → Summary
//   GET /api/changes?coin=SOL&since=YYYY-MM-DD   → ChangesResponse (newest first)
//   GET /api/companies/{id}                      → MarketCompany (with history)
//   GET /api/companies  (extra fields per item)  → MarketListFields
//
// Until each one exists, the app shows the bundled sample (market-sample.ts) and labels it.

export type Coin = 'SOL' | 'BTC' | 'ETH' | 'Other';

export type Point = { date: string; value: number };

/** One reported change. Source: CoinGecko /public_treasury/{id}/transaction_history. */
export type Change = {
  /** Census company id, same as /api/companies (e.g. "dfdv", "fwdi-us") */
  companyId: string;
  /** ISO date CoinGecko records for the change */
  date: string;
  /** SOL added (+) or removed (−): CoinGecko's holding_net_change */
  delta: number;
  /** CoinGecko's holding_balance after the change */
  balanceAfter: number;
  /** CoinGecko's source_url for the change, when it has one */
  sourceUrl?: string;
};

export type ChangesResponse = { since: string; changes: Change[] };

/** Fields the Companies list, Watchlist and Home need on each /api/companies item. */
export type MarketListFields = {
  id: string;
  shortName: string;
  exchange?: string;
  coin: Coin;
  holdings: number;
  /** Date CoinGecko's holdings figure applies to (not the fetch time) */
  holdingsDate: string;
  lastChange: { date: string; delta: number; sourceUrl?: string };
};

/** GET /api/companies/{id}: list fields plus the company's treasury record and history. */
export type MarketCompany = MarketListFields & {
  name: string;
  ticker: string;
  /** holdings × CoinGecko SOL quote, with the quote time */
  usdValue?: number;
  usdQuotedAt?: string;
  /** CoinGecko's mNAV, shown as given. null when CoinGecko has none. */
  mnav?: number | null;
  /** CoinGecko total_entry_value_usd. null = none recorded */
  costBasisUsd?: number | null;
  reportCount?: number;
  firstReportDate?: string;
  /** Balance after each reported change, oldest first. Drawn as a step chart. */
  history?: Point[];
};

/** GET /api/summary?coin=SOL. Aggregated across companies by the backend. */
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
