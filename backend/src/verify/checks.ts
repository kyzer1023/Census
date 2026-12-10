import { evaluate } from "../calc/expression.ts";
import { decimal, serialize } from "../calc/rational.ts";
import type { Rational } from "../calc/rational.ts";
import type { CompanyProfile } from "../companies/profiles.ts";
import type {
  CheckResult, CheckOutcome, CrossSourceComparison, Figure, InputFigure, InsightDraft, PoolIdentity,
  StalenessInput, VerificationCriteria, ToolId,
} from "../report/types.ts";
import { measureLabels, perShareMeasures } from "../report/figures.ts";
import { dateKey } from "../tools/sec.ts";
import type { ToolSession } from "../tools/session.ts";

export const inputsOf = (figures: Figure[]) => figures.filter((figure): figure is InputFigure => figure.kind === "input");

export function sourceRecomputation(figures: Figure[], session: ToolSession): CheckResult {
  const calculated = new Map<string, Rational>();
  const byId = new Map(figures.map(figure => [figure.id, figure]));
  const mismatches: { figureId: string; reason: string }[] = [];
  function recompute(figure: Figure): Rational {
    const known = calculated.get(figure.id);
    if (known) return known;
    const value = figure.kind === "input" ? decimal(figure.value) : evaluate(figure.formula, new Map(
      figure.inputs.map(({ name, figureId }) => {
        const operand = byId.get(figureId);
        if (!operand) throw new Error("Missing operand.");
        return [name, recompute(operand)];
      }),
    ));
    calculated.set(figure.id, value);
    return value;
  }
  for (const figure of figures) {
    let reason: string | undefined;
    if (figure.kind === "input") {
      const proof = session.proofs.get(figure.id);
      if (!proof) reason = "No tool result supports the input.";
      else if (proof.kind === "filing") {
        if (!proof.match.passageFound) reason = "The cited passage is absent from the filing.";
        else if (!proof.match.valueFound) reason = "The value is absent from the cited passage.";
        else if (!proof.match.dateFound) reason = "The measurement date is absent from the filing evidence.";
      } else if (serialize(decimal(proof.value)).value !== figure.value) {
        reason = "The input differs from the tool result.";
      }
    } else {
      try {
        const recomputed = recompute(figure);
        const result = serialize(recomputed);
        const recorded = session.values.get(figure.id);
        if (!recorded || result.value !== figure.value || result.exact !== figure.exact ||
          recorded.numerator !== recomputed.numerator || recorded.denominator !== recomputed.denominator) {
          reason = "The full-precision result differs from the recorded calculation.";
        }
      } catch {
        reason = "The calculation could not be repeated from its cited inputs.";
      }
    }
    if (reason) mismatches.push({ figureId: figure.id, reason });
  }
  return {
    check: "source_recomputation", outcome: mismatches.length ? "fail" : "pass",
    summary: mismatches.length ? "A cited input or calculation did not match its evidence." : "The cited inputs and calculations matched their evidence.",
    figureIds: figures.map(figure => figure.id), evidence: { mismatches },
  };
}

export function measureDistinction(insight: InsightDraft, figures: Figure[]): CheckResult {
  const measures = [...new Set(figures.map(figure => figure.measure).filter(measure => perShareMeasures.has(measure)))];
  return {
    check: "measure_distinction", outcome: measures.length > 1 ? "flag" : "pass",
    summary: measures.length > 1
      ? "The cited per-share figures use different definitions and cannot be compared directly."
      : "The insight identifies its measure as " + measureLabels[insight.measure] + ".",
    figureIds: insight.figureIds, evidence: { measures },
  };
}

export function staleness(insight: InsightDraft, figures: Figure[], criteria: VerificationCriteria, at: number): CheckResult {
  const limits = {
    filing: criteria.staleFilingDays * 1440, coingecko_treasury: criteria.staleTreasuryDays * 1440,
    coingecko_price: criteria.stalePriceMinutes, onchain: criteria.staleOnchainMinutes,
  };
  const period = insight.period;
  const inputs: StalenessInput[] = inputsOf(figures).map(figure => {
    const age = (at - Date.parse(figure.measuredAt)) / 60_000;
    const limitMinutes = period.kind === "current" ? limits[figure.sourceKind] : null;
    const matches = period.kind === "historical"
      ? period.dates.includes(dateKey(figure.measuredAt))
      : age >= 0 && age <= limits[figure.sourceKind];
    return { figureId: figure.id, measuredAt: figure.measuredAt, publishedAt: figure.publishedAt, limitMinutes, matches };
  });
  const matches = inputs.every(input => input.matches);
  return {
    check: "staleness", outcome: matches ? "pass" : "flag",
    summary: period.kind === "historical"
      ? matches ? "The inputs match the stated historical measurement dates." : "Some inputs fall outside the stated historical dates."
      : matches ? "All input measurement times meet their staleness limits." : "Some input measurement times fall outside their staleness limits.",
    figureIds: inputs.map(input => input.figureId), evidence: { inputs },
  };
}

export function poolIdentity(profile: CompanyProfile, figures: Figure[], session: ToolSession): CheckResult | undefined {
  if (!profile.stakePool) return;
  const expectedMint = profile.stakePool.mint;
  const accounts = new Map<string, PoolIdentity>();
  const figureIds = [];
  for (const fig of figures) {
    const proof = session.proofs.get(fig.id);
    if (proof?.kind !== "pool") continue;
    accounts.set(proof.account.poolAddress, { ...proof.account, expectedMint });
    figureIds.push(fig.id);
  }
  if (!accounts.size) return;
  const matches = [...accounts.values()].every(account => account.mint === account.expectedMint);
  return {
    check: "pool_identity", outcome: matches ? "pass" : "fail",
    summary: matches ? "The stake pool account has the expected mint." : "The stake pool account has a different mint from the one expected.",
    figureIds, evidence: { accounts: [...accounts.values()] },
  };
}

export function createCrossSourceCheck(profile: CompanyProfile, session: ToolSession, criteria: VerificationCriteria) {
  const entityId = profile.company.coingeckoEntityId;
  const history = new Map<string, ReturnType<ToolSession["call"]>>();
  let current: ReturnType<ToolSession["call"]> | undefined;
  const tolerance = decimal(String(criteria.crossSourceTolerance));
  const recent = (date: string) => {
    let pending = history.get(date);
    if (!pending) {
      pending = session.call("coingecko_holdings_history", { entityId, asOf: date }, "runtime");
      history.set(date, pending);
    }
    return pending;
  };

  async function compare(filing: InputFigure, other: Figure, otherDate: string): Promise<CrossSourceComparison> {
    const result = await session.call("calculate", {
      label: "CoinGecko relative difference from the filing", measure: "relative_difference", unit: "fraction",
      expression: "(coingecko - filing) / filing", inputs: { coingecko: other.id, filing: filing.id },
    }, "runtime");
    const difference = result.status === "ok" ? result.figures[0] : undefined;
    const value = difference && session.values.get(difference.id);
    const outcome: CheckOutcome = value
      ? (value.numerator < 0n ? -value.numerator : value.numerator) * tolerance.denominator >
        tolerance.numerator * value.denominator ? "flag" : "pass"
      : filing.value === other.value ? "pass" : "flag";
    return {
      filingFigureId: filing.id, otherFigureId: other.id, differenceFigureId: difference?.id,
      filingDate: dateKey(filing.measuredAt), otherDate, outcome,
    };
  }

  return async function crossSource(figures: Figure[], latestShareDate: string | undefined): Promise<CheckResult | undefined> {
    if (!entityId) return;
    const eligible = inputsOf(figures).filter(figure => figure.sourceKind === "filing" &&
      (figure.measure === "sol_holdings" || (figure.measure === "adjusted_common_shares" && figure.measuredAt === latestShareDate)));
    if (!eligible.length) return;
    const comparisons: CrossSourceComparison[] = [];
    const unavailableTools = new Set<ToolId>();
    for (const filing of eligible) {
      const filingDate = dateKey(filing.measuredAt);
      const missing: CrossSourceComparison = { filingFigureId: filing.id, filingDate, outcome: "unavailable" };
      if (filing.measure === "sol_holdings") {
        const response = await recent(filingDate);
        if (response.status === "unavailable") unavailableTools.add(response.tool);
        const other = response.status === "ok" ? response.figures.find(figure => figure.kind === "input") : undefined;
        comparisons.push(other ? await compare(filing, other, dateKey(other.measuredAt)) : missing);
      } else {
        current ??= session.call("coingecko_treasury", { entityId }, "runtime");
        const response = await current;
        if (response.status === "unavailable") unavailableTools.add(response.tool);
        const amount = response.status === "ok" ? response.figures.find(figure => figure.measure === "sol_holdings") : undefined;
        const perShare = response.status === "ok" ? response.figures.find(figure => figure.measure === "coingecko_sol_per_share") : undefined;
        const otherDate = amount?.kind === "input" ? amount.source.recordDate : undefined;
        if (!amount || !perShare || perShare.value === "0") {
          comparisons.push({ ...missing, otherDate });
          continue;
        }
        const implied = await session.call("calculate", {
          label: "CoinGecko-implied common shares", measure: "implied_share_count", unit: "shares",
          expression: "holdings / per_share", inputs: { holdings: amount.id, per_share: perShare.id },
        }, "runtime");
        if (implied.status !== "ok") comparisons.push(missing);
        else if (otherDate === filingDate) comparisons.push(await compare(filing, implied.figures[0], otherDate));
        else comparisons.push({ ...missing, otherDate, otherFigureId: implied.figures[0].id });
      }
    }

    const outcome = comparisons.some(row => row.outcome === "flag") ? "flag" :
      comparisons.some(row => row.outcome === "unavailable") ? "unavailable" : "pass";
    const figureIds = [...new Set(comparisons.flatMap(row => [row.filingFigureId, row.otherFigureId, row.differenceFigureId])
      .filter((id): id is string => Boolean(id)))];
    return {
      check: "cross_source", outcome, figureIds,
      summary: outcome === "flag" ? "A CoinGecko balance or implied share count differs from the filing beyond the tolerance." :
        outcome === "unavailable" ? "A dated CoinGecko comparison was unavailable." :
        "The CoinGecko comparisons were within the tolerance.",
      evidence: { tolerance: criteria.crossSourceTolerance, comparisons, unavailableTools: [...unavailableTools] },
    };
  };
}
