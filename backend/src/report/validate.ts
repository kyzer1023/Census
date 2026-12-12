import { companyIdPattern } from "../companies/profiles.ts";
import type { CheckResult, InsightReport, RunError, UnavailableTool } from "./types.ts";
import { checkFigureIds } from "./figures.ts";
import { measures, units } from "./types.ts";
import { isRecord } from "../tools/live.ts";
import { isDate } from "../tools/sec.ts";

const listing = <T>(value: unknown, test: (item: unknown) => item is T): value is T[] =>
  Array.isArray(value) && value.every(test);
const text = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const member = (value: unknown, allowed: readonly string[]) => typeof value === "string" && allowed.includes(value);
const tool = (value: unknown) => member(value, ["sec_filing", "coingecko_treasury", "coingecko_price", "solana_stake_pool", "calculation"]);
const outcome = (value: unknown) => member(value, ["pass", "flag", "fail", "unavailable"]);
const id = (value: unknown): value is string => typeof value === "string" && /^f[1-9]\d*$/.test(value);
const decimal = (value: unknown) => text(value) && /^-?\d+(?:\.\d+)?$/.test(value);
const lamports = (value: unknown) => text(value) && /^\d+$/.test(value);
const https = (value: unknown) => text(value) && /^https:\/\/[^/?#\s@]+(?:\/[^?#\s]*)?$/.test(value);

export const isInstant = (value: unknown): value is string =>
  text(value) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const timestamp = (value: unknown) => isDate(value) || isInstant(value);
const nullableTimestamp = (value: unknown) => value === null || timestamp(value);

function toolError(error: unknown) {
  return isRecord(error) && text(error.message) && member(error.code, [
    "unauthorized", "timeout", "rate_limited", "http_error", "network_error", "invalid_response",
  ]);
}
export function isUnavailable(value: unknown): value is UnavailableTool {
  return isRecord(value) && tool(value.tool) && toolError(value.error) && isInstant(value.at);
}
export function isRunError(value: unknown): value is RunError {
  return isRecord(value) && text(value.message) &&
    member(value.code, ["llm_error", "run_timeout", "step_limit", "no_report", "no_insights", "internal_error"]);
}

function isCheck(value: unknown): value is InsightReport["insights"][number]["checks"][number] {
  if (!isRecord(value) || !outcome(value.outcome) || !text(value.summary) ||
    !listing(value.figureIds, id) || !isRecord(value.evidence)) return false;
  const evidence = value.evidence;
  switch (value.check) {
    case "source_recomputation":
      return Array.isArray(evidence.mismatches) && evidence.mismatches.every(row =>
        isRecord(row) && id(row.figureId) && text(row.reason));
    case "cross_source":
      return finite(evidence.tolerance) && Array.isArray(evidence.unavailableTools) && evidence.unavailableTools.every(tool) &&
        Array.isArray(evidence.comparisons) && evidence.comparisons.every(row =>
          isRecord(row) && id(row.filingFigureId) && (row.otherFigureId === undefined || id(row.otherFigureId)) &&
          (row.differenceFigureId === undefined || id(row.differenceFigureId)) && isDate(row.filingDate) &&
          (row.otherDate === undefined || isDate(row.otherDate)) && (row.recordDate === undefined || isDate(row.recordDate)) &&
          member(row.basis, ["exact_date", "carried_forward", "none"]) && outcome(row.outcome) &&
          (row.outcome === "unavailable" || (row.basis === "exact_date" && row.otherDate === row.filingDate && id(row.otherFigureId))));
    case "measure_distinction":
      return Array.isArray(evidence.measures) && evidence.measures.every(item => member(item, measures));
    case "staleness":
      return Array.isArray(evidence.inputs) && evidence.inputs.every(row => isRecord(row) && id(row.figureId) &&
        nullableTimestamp(row.measuredAt) && nullableTimestamp(row.publishedAt) && isInstant(row.retrievedAt) &&
        (row.supersededBy === undefined || id(row.supersededBy)) &&
        (row.limitMinutes === null || finite(row.limitMinutes)) && typeof row.matches === "boolean");
    case "pool_identity":
      return Array.isArray(evidence.accounts) && evidence.accounts.every(row => isRecord(row) &&
        text(row.poolAddress) && text(row.expectedMint) && text(row.mint) && finite(row.epoch) && isInstant(row.readAt) &&
        (row.validatorStakes === undefined || (Array.isArray(row.validatorStakes) && row.validatorStakes.every(stake =>
          isRecord(stake) && text(stake.voteAccount) && lamports(stake.activeLamports) && lamports(stake.transientLamports) &&
          typeof stake.status === "number" && Number.isInteger(stake.status) && stake.status >= 0 && stake.status <= 255))));
    default:
      return false;
  }
}

function isSource(value: unknown): value is InsightReport["sources"][number] {
  return isRecord(value) && text(value.id) && text(value.title) && text(value.publisher) && https(value.url);
}
function isFigure(value: unknown): value is InsightReport["figures"][string] {
  if (!isRecord(value) || !id(value.id) || !text(value.label) || !member(value.measure, measures) ||
    !member(value.unit, units) || !decimal(value.value) || typeof value.exact !== "boolean" || !text(value.display) ||
    !tool(value.tool) || !text(value.callId) || !isRecord(value.verification)) return false;
  const verified = value.verification;
  if (verified.status !== "unverified" && (verified.status !== "verified" || verified.verifiedBy !== "Selina" ||
    !isDate(verified.verifiedAt) || !text(verified.note))) return false;
  if (value.kind === "derived") {
    return (value.retrievedAt === undefined || isInstant(value.retrievedAt)) &&
      text(value.formula) && Array.isArray(value.inputs) && value.inputs.length > 0 && value.inputs.every(row =>
      isRecord(row) && text(row.name) && id(row.figureId) && Number(row.figureId.slice(1)) < Number(String(value.id).slice(1)));
  }
  if (value.kind !== "input" || !isInstant(value.retrievedAt) || !nullableTimestamp(value.publishedAt) ||
    !(value.sourceKind === "coingecko_treasury" ? nullableTimestamp(value.measuredAt) : timestamp(value.measuredAt)) ||
    !member(value.sourceKind, ["filing", "coingecko_treasury", "coingecko_price", "onchain"]) ||
    !isRecord(value.source) || !text(value.source.sourceId) || !https(value.source.url) ||
    (value.source.passage !== undefined && !text(value.source.passage)) ||
    (value.source.datePassage !== undefined && !text(value.source.datePassage)) ||
    (value.source.recordDate !== undefined && !isDate(value.source.recordDate)) ||
    (value.reportedBy !== undefined && !text(value.reportedBy))) return false;
  if (value.sourceKind === "filing" && !text(value.source.passage)) return false;
  if (value.measure === "coingecko_sol_per_share" && value.measuredAt !== null) return false;
  if (value.sourceKind === "coingecko_treasury" && value.measuredAt !== null &&
    (!isDate(value.measuredAt) || !isDate(value.source.recordDate) || !https(value.source.evidenceUrl))) return false;
  if (value.sourceKind === "onchain" && value.scope !== "pool_wide") return false;
  if (value.sourceKind === "coingecko_treasury" || value.sourceKind === "coingecko_price") {
    return isRecord(value.attribution) && text(value.attribution.text) && https(value.attribution.url);
  }
  return true;
}

function isInsight(value: unknown): value is InsightReport["insights"][number] {
  if (!isRecord(value) || !text(value.id) || !text(value.claim) || !member(value.measure, measures) ||
    !text(value.measureLabel) || !listing(value.figureIds, id) || !value.figureIds.length ||
    !listing(value.checks, isCheck) || !listing(value.sourceIds, text) ||
    (value.reportedBy !== undefined && !text(value.reportedBy)) || !isRecord(value.period)) return false;
  return value.period.kind === "current" ||
    (value.period.kind === "historical" && listing(value.period.dates, isDate) && value.period.dates.length > 0);
}

function isCall(value: unknown): value is InsightReport["toolCalls"][number] {
  return isRecord(value) && text(value.id) && text(value.function) && tool(value.tool) &&
    member(value.initiator, ["agent", "runtime"]) && isRecord(value.arguments) &&
    isInstant(value.startedAt) && isInstant(value.finishedAt) && listing(value.figureIds, id) &&
    (value.status === "unavailable" ? toolError(value.error) : member(value.status, ["ok", "unsupported", "invalid"]));
}

export function isReport(value: unknown): value is InsightReport {
  if (!isRecord(value) || value.schemaVersion !== 2 || !text(value.reportId) || !isInstant(value.generatedAt) ||
    !isRecord(value.company) || !isRecord(value.run) || !isRecord(value.criteria) || !isRecord(value.figures) ||
    !listing(value.insights, isInsight) || !value.insights.length ||
    !listing(value.unavailableTools, isUnavailable) || !listing(value.sources, isSource) ||
    !listing(value.toolCalls, isCall) || !Array.isArray(value.droppedInsights)) return false;
  const { company, run, criteria, figures, sources, toolCalls, insights, droppedInsights } = value;
  if (!text(company.id) || !companyIdPattern.test(company.id) || !text(company.name) || !text(company.ticker) ||
    (company.secCik !== undefined && !text(company.secCik)) ||
    (company.coingeckoEntityId !== undefined && !text(company.coingeckoEntityId)) ||
    !text(run.id) || !member(run.trigger, ["schedule", "on_demand", "fixture"]) || !isInstant(run.startedAt) ||
    !isInstant(run.finishedAt) || run.finishedAt < run.startedAt || !isRecord(run.model) ||
    !text(run.model.provider) || !text(run.model.model)) return false;
  if (![criteria.crossSourceTolerance, criteria.staleFilingDays, criteria.staleOnchainMinutes, criteria.stalePriceMinutes,
    criteria.staleTreasuryDays].every(number => finite(number) && number >= 0)) return false;
  const hasFigure = (key: string) => Object.hasOwn(figures, key);
  const links = new Map(sources.map(source => [source.id, source.url]));
  const calls = new Map(toolCalls.map(call => [call.id, call]));
  for (const [key, figure] of Object.entries(figures)) {
    if (!isFigure(figure) || key !== figure.id) return false;
    const trace = calls.get(figure.callId);
    if (!trace || trace.status !== "ok" || trace.tool !== figure.tool || !trace.figureIds.includes(key)) return false;
    if (figure.kind === "input" && links.get(figure.source.sourceId) !== figure.source.url) return false;
    if (figure.kind === "derived" && !figure.inputs.every(input => hasFigure(input.figureId))) return false;
  }
  function consistent(check: CheckResult) {
    if (!checkFigureIds(check).every(hasFigure)) return false;
    if (check.check === "cross_source") return check.evidence.comparisons.every(row => {
      const filing = figures[row.filingFigureId];
      if (!isRecord(filing) || filing.sourceKind !== "filing" || filing.measuredAt !== row.filingDate) return false;
      if (!row.otherDate || !row.otherFigureId) return row.basis === "none";
      const other = figures[row.otherFigureId];
      return isRecord(other) && other.sourceKind === "coingecko_treasury" && other.measuredAt === row.otherDate &&
        isRecord(other.source) && other.source.recordDate === row.recordDate;
    });
    if (check.check !== "staleness") return true;
    return check.evidence.inputs.every(row => {
      const figure = figures[row.figureId];
      return isRecord(figure) && row.measuredAt === figure.measuredAt && row.retrievedAt === figure.retrievedAt &&
        row.publishedAt === figure.publishedAt && (!row.supersededBy || check.figureIds.includes(row.supersededBy));
    });
  }
  return insights.every(insight => insight.figureIds.every(hasFigure) && insight.sourceIds.every(key => links.has(key)) &&
    insight.checks.every(check => check.outcome !== "fail" && consistent(check))) &&
    droppedInsights.every((row: unknown) => isRecord(row) && typeof row.claim === "string" && text(row.detail) &&
      member(row.reason, ["unbacked_figure", "unbacked_number", "no_figures", "check_failed", "tool_unavailable", "invalid", "duplicate"]) &&
      (row.checks === undefined || (listing(row.checks, isCheck) && row.checks.every(consistent))));
}
