import { evaluate } from "../calc/expression.ts";
import { decimal, rational, serialize } from "../calc/rational.ts";
import type { Rational } from "../calc/rational.ts";
import type { CompanyProfile } from "../companies/profiles.ts";
import type {
  CheckResult, CrossSourceComparison, Figure, InputFigure, InsightDraft, PoolIdentity,
  StalenessInput, VerificationCriteria, ToolId,
} from "../report/types.ts";
import { measureLabels, measureUnits, perShareMeasures } from "../report/figures.ts";
import { ageMinutes, evaluateFreshness } from "../report/freshness.ts";
import { isRecord } from "../tools/live.ts";
import { dateKey } from "../tools/sec.ts";
import type { ToolSession } from "../tools/session.ts";
import { holdingsPerimeter } from "./holdings-perimeters.ts";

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
        return [name, { value: recompute(operand), unit: operand.unit }];
      }),
    ), figure.unit);
    calculated.set(figure.id, value);
    return value;
  }
  for (const figure of figures) {
    let reason: string | undefined;
    if (!measureUnits[figure.measure].includes(figure.unit)) {
      reason = "The unit is incompatible with the figure's measure.";
    } else if (figure.kind === "input") {
      const proof = session.proofs.get(figure.id);
      if (!proof) reason = "No tool result supports the input.";
      else if (proof.kind === "filing") {
        if (!proof.match.passageFound) reason = "The cited passage is absent from the filing.";
        else if (!proof.match.valueFound) reason = "The value is absent from the cited passage.";
        else if (!proof.match.dateFound) reason = "The measurement date is absent from the filing evidence.";
        else if (!proof.match.dateBound) reason = "The filing evidence does not pair the cited value with its measurement date.";
      } else if (serialize(decimal(proof.value)).value !== figure.value) {
        reason = "The input differs from the tool result.";
      }
    } else {
      try {
        const recomputed = recompute(figure);
        const result = serialize(recomputed);
        const recorded = session.values.get(figure.id);
        if (figure.measure === "gross_sol_per_adjusted_share") {
          const operands = inputsOf(figure.inputs.flatMap(({ figureId }) => byId.get(figureId) ?? []));
          const holdings = operands.find(operand => operand.measure === "sol_holdings" && operand.unit === "SOL");
          const shares = operands.find(operand => operand.measure === "adjusted_common_shares" &&
            operand.sourceKind === "filing" && operand.unit === "shares");
          if (!shares) reason = "Gross SOL per adjusted share requires an issuer filing's adjusted common shares denominator.";
          else if (!holdings || figure.inputs.length !== 2) reason = "Gross SOL per adjusted share requires one SOL holdings input.";
          else if (holdings.measuredAt !== shares.measuredAt) {
            reason = "The holdings and adjusted common shares have different measurement dates.";
          } else {
            const sol = recompute(holdings);
            const count = recompute(shares);
            const ratio = rational(sol.numerator * count.denominator, sol.denominator * count.numerator);
            if (figure.unit !== "SOL_per_share" || ratio.numerator !== recomputed.numerator ||
              ratio.denominator !== recomputed.denominator) reason = "The calculation must divide SOL holdings by adjusted common shares.";
          }
        }
        if (!reason && (!recorded || result.value !== figure.value || result.exact !== figure.exact ||
          recorded.numerator !== recomputed.numerator || recorded.denominator !== recomputed.denominator)) {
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
  const implied = figures.some(figure => figure.measure === "implied_share_count");
  const filedShares = inputsOf(figures).some(figure => figure.sourceKind === "filing" && figure.unit === "shares");
  if (implied && filedShares) {
    return {
      check: "measure_distinction", outcome: "fail",
      summary: "CoinGecko's implied share count has an unconfirmed date and share basis and cannot be compared with a filing share count.",
      figureIds: insight.figureIds, evidence: { measures: [...measures, "implied_share_count"] },
    };
  }
  return {
    check: "measure_distinction", outcome: measures.length > 1 ? "flag" : "pass",
    summary: measures.length > 1
      ? "The cited per-share figures use different definitions and cannot be compared directly."
      : "The insight identifies its measure as " + measureLabels[insight.measure] + ".",
    figureIds: insight.figureIds, evidence: { measures },
  };
}

export function staleness(insight: InsightDraft, figures: Figure[], criteria: VerificationCriteria, at: number): CheckResult {
  const cited = inputsOf(figures);
  const period = insight.period;
  const current = period.kind === "current" ? evaluateFreshness(cited, criteria, at) : undefined;
  const inputs: StalenessInput[] = cited.map((figure, index) => {
    const evaluated = current?.inputs[index];
    const age = evaluated ? evaluated.ageMinutes : ageMinutes(figure.measuredAt, at);
    const matches = evaluated ? evaluated.status === "fresh"
      : figure.measure !== "coingecko_sol_per_share" && age !== null &&
        period.kind === "historical" && period.dates.includes(dateKey(figure.measuredAt));
    return { figureId: figure.id, measuredAt: figure.measuredAt, publishedAt: figure.publishedAt,
      limitMinutes: evaluated?.limitMinutes ?? null, ageMinutes: age, matches };
  });
  const outcome = current?.outcome ?? (inputs.some(input => input.ageMinutes !== null && !input.matches) ? "fail"
    : inputs.some(input => input.ageMinutes === null) ? "unavailable" : "pass");
  const summary = outcome === "unavailable" ? "Some input measurement times were missing, invalid or in the future."
    : period.kind === "historical"
      ? outcome === "pass" ? "The inputs match the stated historical measurement dates." : "Some inputs fall outside the stated historical dates."
      : outcome === "pass" ? "All input measurement times meet their staleness limits." : "Some input measurement times fall outside their staleness limits.";
  return {
    check: "staleness", outcome, summary,
    figureIds: inputs.map(input => input.figureId), evidence: { inputs },
  };
}

export function poolIdentity(profile: CompanyProfile, figures: Figure[], session: ToolSession): CheckResult | undefined {
  const expected = profile.stakePool;
  if (!expected) return;
  const accounts = new Map<string, PoolIdentity>();
  const figureIds = [];
  for (const fig of figures) {
    const proof = session.proofs.get(fig.id);
    if (proof?.kind !== "pool") continue;
    accounts.set(proof.account.poolAddress, { ...proof.account, expectedMint: expected.mint });
    figureIds.push(fig.id);
  }
  if (!accounts.size) return;
  const observed = [...accounts.values()];
  const mismatch = ([
    ["poolAddress", expected.address, "address"],
    ["mint", expected.mint, "mint"],
    ["programId", expected.programId, "program owner"],
  ] as const).find(([key, value]) => observed.some(account => account[key] !== value))?.[2];
  const lagging = observed.some(account => account.epochStatus === "lagging");
  const unknownEpoch = observed.some(account => account.epochStatus === "unavailable");
  const summary = mismatch ? "The stake pool has a different " + mismatch + " from the company profile."
    : "The stake pool has the expected address, mint and program owner.";
  const epoch = lagging ? " The pool's last update lags the current finalized epoch."
    : unknownEpoch ? " The current finalized epoch was unavailable." : " The pool is current for the finalized epoch.";
  return {
    check: "pool_identity", outcome: mismatch ? "fail" : lagging ? "flag" : "pass",
    summary: summary + epoch, figureIds, evidence: { accounts: observed },
  };
}

export function createCrossSourceCheck(profile: CompanyProfile, session: ToolSession, criteria: VerificationCriteria) {
  const entityId = profile.company.coingeckoEntityId;
  const history = new Map<string, ReturnType<ToolSession["call"]>>();
  let current: ReturnType<ToolSession["call"]> | undefined;
  let implied: ReturnType<ToolSession["call"]> | undefined;
  const tolerance = decimal(String(criteria.crossSourceTolerance));
  const recent = (date: string) => {
    let pending = history.get(date);
    if (!pending) {
      pending = session.call("coingecko_holdings_history", { entityId, asOf: date }, "runtime");
      history.set(date, pending);
    }
    return pending;
  };

  async function compare(filing: InputFigure, other: InputFigure): Promise<CrossSourceComparison> {
    const filingDate = dateKey(filing.measuredAt);
    const otherDate = dateKey(other.measuredAt);
    const row = {
      filingFigureId: filing.id, otherFigureId: other.id, filingDate, otherDate, disclosureUrl: other.source.disclosureUrl,
    };
    if (otherDate !== filingDate) {
      const gapDays = (Date.parse(filingDate) - Date.parse(otherDate)) / 86_400_000;
      return { ...row, basis: "carried_forward", gapDays, outcome: "unavailable", reason: "earlier_record_only" };
    }
    const exact = { ...row, basis: "exact_date" } as const;
    const filingPerimeter = holdingsPerimeter(filing);
    const otherPerimeter = holdingsPerimeter(other);
    if (filingPerimeter && otherPerimeter && filingPerimeter !== otherPerimeter) {
      return { ...exact, outcome: "unavailable", reason: "incompatible_perimeter" };
    }
    if (filing.value === "0") {
      return other.value === "0" ? { ...exact, outcome: "pass", match: "exact" }
        : { ...exact, outcome: "unavailable", reason: "zero_reference" };
    }
    const result = await session.call("calculate", {
      label: "CoinGecko relative difference from the filing", measure: "relative_difference", unit: "fraction",
      expression: "(coingecko - filing) / filing", inputs: { coingecko: other.id, filing: filing.id },
    }, "runtime");
    const difference = result.status === "ok" ? result.figures[0] : undefined;
    const value = difference && session.values.get(difference.id);
    if (!value) throw new Error("Could not calculate the relative difference for the exact-date balance.");
    const gap = value.numerator < 0n ? -value.numerator : value.numerator;
    const match = gap === 0n ? "exact" : gap * tolerance.denominator > tolerance.numerator * value.denominator
      ? "beyond_tolerance" : "within_tolerance";
    return {
      ...exact, differenceFigureId: difference?.id, match, outcome: match === "beyond_tolerance" ? "flag" : "pass",
    };
  }

  return async function crossSource(figures: Figure[]): Promise<CheckResult | undefined> {
    if (!entityId) return;
    const eligible = inputsOf(figures).filter(figure => figure.sourceKind === "filing" &&
      (figure.measure === "sol_holdings" || figure.measure === "adjusted_common_shares"));
    if (!eligible.length) return;
    const comparisons: CrossSourceComparison[] = [];
    const unavailableTools = new Set<ToolId>();
    for (const filing of eligible) {
      const filingDate = dateKey(filing.measuredAt);
      const missing = { filingFigureId: filing.id, filingDate, basis: "none", outcome: "unavailable" } as const;
      const response = await (filing.measure === "sol_holdings" ? recent(filingDate)
        : current ??= session.call("coingecko_treasury", { entityId }, "runtime"));
      if (response.status !== "ok") {
        if (response.status === "unavailable") unavailableTools.add(response.tool);
        comparisons.push({ ...missing, reason: response.status === "unavailable" ? "tool_outage" : "no_record" });
        continue;
      }
      if (isRecord(response.data) && response.data.reason === "conflicting_records") {
        const otherDate = typeof response.data.recordDate === "string" ? response.data.recordDate : undefined;
        comparisons.push({ ...missing, otherDate, reason: "conflicting_records" });
        continue;
      }
      if (filing.measure === "sol_holdings") {
        const other = inputsOf(response.figures)[0];
        comparisons.push(other ? await compare(filing, other) : { ...missing, reason: "no_record" });
      } else {
        const amount = inputsOf(response.figures).find(figure => figure.measure === "sol_holdings");
        const perShare = response.figures.find(figure => figure.measure === "coingecko_sol_per_share");
        if (!amount || !perShare || perShare.value === "0") {
          comparisons.push({ ...missing, reason: "no_record" });
          continue;
        }
        const computed = await (implied ??= session.call("calculate", {
          label: "CoinGecko-implied common shares", measure: "implied_share_count", unit: "shares",
          expression: "holdings / per_share", inputs: { holdings: amount.id, per_share: perShare.id },
        }, "runtime"));
        comparisons.push({ ...missing, reason: "unknown_denominator", disclosureUrl: amount.source.disclosureUrl,
          otherFigureId: computed.status === "ok" ? computed.figures[0].id : undefined });
      }
    }

    const outcome = comparisons.some(row => row.outcome === "flag") ? "flag" :
      comparisons.some(row => row.outcome === "pass") ? "pass" : "unavailable";
    const unavailable = comparisons.flatMap(({ filingFigureId, filingDate, reason }) => reason
      ? [measureLabels[session.figures.get(filingFigureId)!.measure] + " (" + filingDate +
        ") was unavailable because " + comparisonReasons[reason]]
      : []);
    const headline = outcome === "flag" ? "An exact-date CoinGecko balance differs from the filing beyond the tolerance."
      : outcome === "pass" ? "Exact-date CoinGecko corroboration met the tolerance for at least one filing balance."
        : "CoinGecko corroboration was unavailable.";
    return {
      check: "cross_source", outcome,
      figureIds: [...new Set(comparisons.flatMap(row =>
        [row.filingFigureId, row.otherFigureId, row.differenceFigureId].filter(id => id !== undefined)))],
      summary: [headline, ...unavailable.map(detail => detail + ".")].join(" "),
      evidence: { tolerance: criteria.crossSourceTolerance, comparisons, unavailableTools: [...unavailableTools] },
    };
  };
}

const comparisonReasons: Record<NonNullable<CrossSourceComparison["reason"]>, string> = {
  earlier_record_only: "only an earlier balance was available",
  no_record: "no provider record was available",
  conflicting_records: "provider records disagree for the same date",
  unknown_denominator: "CoinGecko's share denominator and its date are unconfirmed",
  incompatible_perimeter: "the two sources cover different holdings",
  zero_reference: "the filing balance was zero",
  tool_outage: "the CoinGecko tool was unavailable",
};
