// Report API types, copied from backend/src/report/types.ts (Kyzer owns the contract).
// Keep this file in sync with the backend; do not add app-only fields here.
// Endpoint envelopes are at the bottom.

export type IsoDate = string;
export type IsoDateTime = string;
export interface SourceLink { id: string; title: string; publisher: string; url: string }
export type ToolErrorCode = 'unauthorized' | 'timeout' | 'rate_limited' | 'http_error' | 'network_error' | 'invalid_response';

export type FigureId = string;
export type MeasureId =
  | 'sol_holdings' | 'adjusted_common_shares' | 'gross_sol_per_adjusted_share'
  | 'net_sol_per_share_constant_price' | 'coingecko_sol_per_share' | 'implied_share_count'
  | 'sol_usd_price' | 'gross_treasury_usd' | 'pool_total_sol' | 'pool_validator_concentration'
  | 'pool_validator_count' | 'relative_difference' | 'other';
export type Unit = 'SOL' | 'shares' | 'USD' | 'USD_per_SOL' | 'SOL_per_share' | 'fraction' | 'percent' | 'count';
export type ToolId = 'sec_filing' | 'coingecko_treasury' | 'coingecko_price' | 'solana_stake_pool' | 'calculation';
export type ToolError = { code: ToolErrorCode; message: string };
export type CheckOutcome = 'pass' | 'flag' | 'fail' | 'unavailable';
export type Trigger = 'schedule' | 'on_demand' | 'fixture';

export interface CompanyRef {
  id: string;
  name: string;
  ticker: string;
  secCik?: string;
  coingeckoEntityId?: string;
}

export type Verification =
  | { status: 'unverified' }
  | { status: 'verified'; verifiedBy: 'Selina'; verifiedAt: IsoDate; note: string };

interface FigureBase {
  id: FigureId;
  label: string;
  measure: MeasureId;
  unit: Unit;
  value: string;
  exact: boolean;
  /** Rounded string for presentation. The app shows this and never recalculates. */
  display: string;
  tool: ToolId;
  callId: string;
  verification: Verification;
}

export interface InputFigure extends FigureBase {
  kind: 'input';
  /** When the figure was measured. */
  measuredAt: IsoDate | IsoDateTime;
  /** When EDGAR published the filing or Census fetched the record. */
  publishedAt: IsoDate | IsoDateTime | null;
  sourceKind: 'filing' | 'coingecko_treasury' | 'coingecko_price' | 'onchain';
  source: { sourceId: string; url: string; passage?: string; datePassage?: string; recordDate?: IsoDate };
  attribution?: { text: string; url: string };
  reportedBy?: string;
  scope?: 'pool_wide';
}

export interface DerivedFigure extends FigureBase {
  kind: 'derived';
  formula: string;
  inputs: { name: string; figureId: FigureId }[];
}
export type Figure = InputFigure | DerivedFigure;
export type Period = { kind: 'current' } | { kind: 'historical'; dates: IsoDate[] };
export interface InsightDraft { claim: string; measure: MeasureId; figureIds: FigureId[]; period: Period }

type CheckDetail =
  | { check: 'source_recomputation'; evidence: { mismatches: { figureId: FigureId; reason: string }[] } }
  | { check: 'cross_source'; evidence: { tolerance: number; comparisons: CrossSourceComparison[]; unavailableTools: ToolId[] } }
  | { check: 'measure_distinction'; evidence: { measures: MeasureId[] } }
  | { check: 'staleness'; evidence: { inputs: StalenessInput[] } }
  | { check: 'pool_identity'; evidence: { accounts: PoolIdentity[] } };

export interface CrossSourceComparison {
  filingFigureId: FigureId;
  otherFigureId?: FigureId;
  differenceFigureId?: FigureId;
  filingDate: IsoDate;
  otherDate?: IsoDate;
  outcome: CheckOutcome;
}
export interface StalenessInput {
  figureId: FigureId;
  measuredAt: IsoDate | IsoDateTime;
  publishedAt: IsoDate | IsoDateTime | null;
  limitMinutes: number | null;
  matches: boolean;
}
export interface PoolIdentity {
  poolAddress: string;
  mint: string;
  expectedMint: string;
  epoch: number;
  readAt: IsoDateTime;
}

export type CheckId = CheckDetail['check'];
export type CheckResult = CheckDetail & {
  outcome: CheckOutcome;
  /** Plain sentence suitable for the evidence view. */
  summary: string;
  figureIds: FigureId[];
};

export interface Insight extends InsightDraft {
  id: string;
  /** Display-ready sentence with figure placeholders resolved. */
  claim: string;
  measureLabel: string;
  reportedBy?: string;
  checks: CheckResult[];
  sourceIds: string[];
}

export interface DroppedInsight {
  claim: string;
  reason: 'unbacked_figure' | 'unbacked_number' | 'no_figures' | 'check_failed' | 'tool_unavailable' | 'invalid';
  detail: string;
  checks?: CheckResult[];
}
export interface UnavailableTool { tool: ToolId; error: ToolError; at: IsoDateTime }
export interface ToolCallRecord {
  id: string;
  function: string;
  tool: ToolId;
  initiator: 'agent' | 'runtime';
  arguments: Record<string, unknown>;
  status: 'ok' | 'unavailable' | 'invalid';
  startedAt: IsoDateTime;
  finishedAt: IsoDateTime;
  figureIds: FigureId[];
  error?: ToolError;
}
export interface VerificationCriteria {
  crossSourceTolerance: number;
  stalePriceMinutes: number;
  staleOnchainMinutes: number;
  staleTreasuryDays: number;
  staleFilingDays: number;
}
export interface InsightReport {
  schemaVersion: 2;
  reportId: string;
  company: CompanyRef;
  generatedAt: IsoDateTime;
  run: {
    id: string; trigger: Trigger; startedAt: IsoDateTime; finishedAt: IsoDateTime;
    model: { provider: string; model: string };
  };
  insights: Insight[];
  droppedInsights: DroppedInsight[];
  unavailableTools: UnavailableTool[];
  figures: Record<FigureId, Figure>;
  toolCalls: ToolCallRecord[];
  sources: SourceLink[];
  criteria: VerificationCriteria;
}
export type RunErrorCode = 'llm_error' | 'run_timeout' | 'step_limit' | 'no_report' | 'no_insights' | 'internal_error';
export type RunError = { code: RunErrorCode; message: string };
export type RunStatus = 'never_run' | 'running' | 'completed' | 'failed';

/** GET /api/companies/{id}/report (and GET /api/reports/dfdv). */
export interface CompanyReportResponse {
  company: CompanyRef;
  /** True while the DFDV fixture is the newest report available. */
  usingFixture: boolean;
  lastRunAt: IsoDateTime | null;
  lastRunFinishedAt: IsoDateTime | null;
  lastRunStatus: RunStatus;
  lastRunError: RunError | null;
  /** Outages observed on the latest finished run. */
  unavailableTools: UnavailableTool[];
  /** The last completed report, or the DFDV fixture before its first completion. */
  report: InsightReport | null;
}

export interface ReportedHoldings {
  status: 'reported';
  value: string;
  fetchedAt: IsoDateTime;
  attribution: { text: string; url: string };
}
export interface CompanyListItem {
  company: CompanyRef;
  holdings: ReportedHoldings | null;
  lastRunAt: IsoDateTime | null;
  lastRunStatus: RunStatus;
  usingFixture: boolean;
  generatedAt: IsoDateTime | null;
  insightCount: number;
  checkOutcomes: Record<CheckOutcome, number>;
}

/* ---------- Endpoint envelopes (shapes from backend/src/app.ts) ---------- */

/** GET /api/companies. DFDV first; render in the order received. */
export interface CompaniesResponse {
  agentConfigured: boolean;
  companies: CompanyListItem[];
}

/** One item of GET /api/insights: the insight plus every figure it and its checks cite. */
export interface InsightFeedItem {
  company: CompanyRef;
  reportId: string;
  generatedAt: IsoDateTime;
  usingFixture: boolean;
  insight: Insight;
  figures: Record<FigureId, Figure>;
}

/** GET /api/insights, sorted by company with DFDV first. */
export interface InsightsResponse {
  items: InsightFeedItem[];
}
