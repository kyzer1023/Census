import { isDate } from "../tools/sec.ts";
import { reachable } from "./figures.ts";
import type { Freshness, InputFigure, InsightReport, VerificationCriteria } from "./types.ts";
import { isInstant } from "./validate.ts";

export function ageMinutes(observedAt: unknown, at: number): number | null {
  if (!isDate(observedAt) && !isInstant(observedAt)) return null;
  const age = (at - Date.parse(observedAt)) / 60_000;
  return Number.isFinite(age) && age >= 0 ? age : null;
}

export function evaluateFreshness(figures: InputFigure[], criteria: VerificationCriteria, at: number): Freshness {
  const limits = {
    filing: criteria.staleFilingDays * 1440, coingecko_treasury: criteria.staleTreasuryDays * 1440,
    coingecko_price: criteria.stalePriceMinutes, onchain: criteria.staleOnchainMinutes,
  };
  const inputs = figures.map(({ id, measuredAt, sourceKind, measure }): Freshness["inputs"][number] => {
    const observedAt = measure === "coingecko_sol_per_share" ? null : measuredAt || null;
    const age = ageMinutes(observedAt, at);
    const limitMinutes = limits[sourceKind];
    return { figureId: id, sourceKind, observedAt, ageMinutes: age, limitMinutes,
      status: age === null ? "unavailable" : age > limitMinutes ? "stale" : "fresh" };
  });
  const outcome = inputs.some(input => input.status === "stale") ? "flag"
    : !inputs.length || inputs.some(input => input.status === "unavailable") ? "unavailable" : "pass";
  return { evaluatedAt: new Date(at).toISOString(), outcome, inputs };
}

export function withFreshness(report: InsightReport, at: number): InsightReport {
  return { ...report, insights: report.insights.map(insight => {
    if (insight.period.kind !== "current") return insight;
    const inputs = reachable(insight.figureIds, id => report.figures[id]).filter(figure => figure.kind === "input");
    return { ...insight, freshness: evaluateFreshness(inputs, report.criteria, at) };
  }) };
}
