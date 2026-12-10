export type IsoDate = string;
export type IsoDateTime = string;

export interface SourceLink {
  id: string;
  title: string;
  publisher: string;
  url: string;
}

export interface Change {
  start: number;
  end: number;
  absolute: number;
  relative: number;
}

export interface FilingSnapshot {
  asOf: IsoDate;
  solAndEquivalents: number;
  adjustedCommonShares: number;
  grossSolPerAdjustedShare: number;
  sourceIds: string[];
  verification: { status: "provisional" | "verified"; note: string };
}

export interface DfdvReportedNetMetric {
  label: string;
  reportedBy: "DFDV";
  relativeChange: number;
  basis: string;
  period: string;
  methodologySourceId: string;
  note: string;
}

export interface HistoricalComparison {
  snapshots: [FilingSnapshot, FilingSnapshot];
  changes: {
    solAndEquivalents: Change;
    adjustedCommonShares: Change;
    grossSolPerAdjustedShare: Change;
  };
  calculation: {
    metric: "gross_sol_per_adjusted_share";
    formula: string;
    steps: string[];
    caveats: string[];
  };
  finding: string;
  dfdvReportedNetMetric: DfdvReportedNetMetric;
}

export type LiveErrorCode =
  | "timeout"
  | "unauthorized"
  | "rate_limited"
  | "http_error"
  | "network_error"
  | "invalid_response";

export type LiveSource<T> =
  | { status: "ok"; fetchedAt: IsoDateTime; data: T }
  | {
      status: "unavailable";
      checkedAt: IsoDateTime;
      error: { code: LiveErrorCode; message: string };
    };

export interface SolPriceEvidence {
  solUsd: number;
  quotedAt: IsoDateTime;
  estimatedGrossTreasuryUsd: {
    usd: number;
    solAndEquivalents: number;
    holdingsAsOf: IsoDate;
    formula: string;
    caveat: string;
  };
  attribution: { text: string; url: string };
  sourceIds: string[];
}

export interface StakePoolEvidence {
  scope: "pool_wide";
  poolAddress: string;
  poolMint: string;
  validatorListAddress: string;
  programId: string;
  lastUpdateEpoch: number;
  totalPoolSol: number;
  poolTokenSupply: number;
  solPerPoolToken: number;
  validatorStakeSol: number;
  reserveSol: number;
  validatorCount: number;
  activeValidatorCount: number;
  concentration: { topValidatorShare: number; top5Share: number; hhi: number };
  topValidators: {
    voteAccount: string;
    stakeSol: number;
    share: number;
    explorerUrl: string;
  }[];
  links: { pool: string; mint: string; sanctum: string };
}

export interface DfdvReport {
  schemaVersion: 1;
  generatedAt: IsoDateTime;
  company: { name: "DeFi Development Corp."; ticker: "DFDV"; secCik: string };
  historical: HistoricalComparison;
  live: {
    solPrice: LiveSource<SolPriceEvidence>;
    stakePool: LiveSource<StakePoolEvidence>;
  };
  sources: SourceLink[];
}
