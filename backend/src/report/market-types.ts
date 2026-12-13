export type Point = { date: string; value: number };
export type Change = { date: string; companyId: string; delta: number; balanceAfter: number; sourceUrl?: string };
export type MarketListFields = { id: string; lastChange: Change | null };
type Attribution = { text: string; url: string };
export interface MarketCompany extends MarketListFields {
  name: string;
  ticker: string;
  shortName: string;
  coin: "SOL";
  holdings: number;
  snapshotDate: string;
  fetchedAt: string;
  estimate?: { solUsd: number; usd: number; quotedAt: string };
  mnav?: number | null;
  costBasisUsd?: number | null;
  history: Point[];
  changes: Change[];
  firstReportDate?: string;
  reportCount: number;
  attribution: Attribution;
}
export interface Summary {
  snapshotDate: string;
  fetchedAt: string;
  treasuryCount: number;
  coin: "SOL";
  datasetCompanyCount: number;
  medianDaysSinceLastChange: number | null;
  quiet: { quietCount: number; activeCompanyIds: string[] };
  noCostBasisCount: number;
  detailCount: number;
  monthlyNet: { year: number; values: number[]; boughtTotal: number; soldTotal: number };
  concentration: { totalHeld: number; shares: { label: string; share: number }[] };
  mnav: { companyId: string; label: string; value: number }[];
  mnavCount: number;
  listing: Record<string, MarketListFields>;
  attribution: Attribution;
}
export interface ChangesResponse {
  since: string;
  snapshotDate: string;
  reportingCount: number;
  treasuryCount: number;
  changes: Change[];
  attribution: Attribution;
}
export interface MarketSnapshot { summary: Summary; companies: MarketCompany[]; changes: Change[] }
