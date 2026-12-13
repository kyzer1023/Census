import { evaluate } from "../calc/expression.ts";
import { decimal, display, serialize } from "../calc/rational.ts";
import type { Rational } from "../calc/rational.ts";
import type { CompanyProfile } from "../companies/profiles.ts";
import type {
  CheckResult, CrossSourceComparison, Figure, InputFigure, InsightDraft, MeasureId, PoolIdentity,
  StalenessInput, VerificationCriteria, ToolId,
} from "../report/types.ts";
import { measureLabels, measureUnits, perShareMeasures, reachable } from "../report/figures.ts";
import { ageMinutes, evaluateFreshness } from "../report/freshness.ts";
import { filingRatio, growthEndpoints } from "../report/comparison.ts";
import { netChange } from "../tools/evidence.ts";
import { balanceSheet } from "../tools/balance-sheet.ts";
import { isRecord } from "../tools/live.ts";
import { dateKey } from "../tools/sec.ts";
import type { ToolSession } from "../tools/session.ts";

export const inputsOf = (figures: Figure[]) => figures.filter((figure): figure is InputFigure => figure.kind === "input");

type OperandRule = { measure: MeasureId; sources: readonly InputFigure["sourceKind"][]; missing: string };
type FixedDefinition = {
  operands: readonly [OperandRule, OperandRule];
  timing: "same_measurement_date" | "same_provider_call" | "independent";
  formula: "left / right" | "left * right";
  wrongResult: string;
};

const fixedDefinitions: Partial<Record<MeasureId, FixedDefinition>> = {
  gross_sol_per_adjusted_share: {
    operands: [
      { measure: "sol_holdings", sources: ["filing"], missing: "Gross SOL per issuer share requires SOL holdings from an issuer filing." },
      { measure: "adjusted_common_shares", sources: ["filing"],
        missing: "Gross SOL per issuer share requires a share count from an issuer filing." },
    ],
    timing: "same_measurement_date",
    formula: "left / right",
    wrongResult: "The calculation must divide SOL holdings by the issuer share count.",
  },
  implied_share_count: {
    operands: [
      { measure: "sol_holdings", sources: ["coingecko_treasury"], missing: "Implied shares require CoinGecko's SOL holdings." },
      { measure: "coingecko_sol_per_share", sources: ["coingecko_treasury"], missing: "Implied shares require CoinGecko's SOL per share." },
    ],
    timing: "same_provider_call",
    formula: "left / right",
    wrongResult: "The calculation must divide CoinGecko's SOL holdings by its SOL per share.",
  },
  gross_treasury_usd: {
    operands: [
      { measure: "sol_holdings", sources: ["filing", "coingecko_treasury"], missing: "The USD estimate requires SOL holdings." },
      { measure: "sol_usd_price", sources: ["coingecko_price"], missing: "The USD estimate requires a CoinGecko SOL/USD quote." },
    ],
    timing: "independent",
    formula: "left * right",
    wrongResult: "The calculation must multiply SOL holdings by the SOL/USD quote.",
  },
};

function sameValue(left: Rational, right: Rational) {
  return left.numerator === right.numerator && left.denominator === right.denominator;
}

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
        else if (figure.measure === "net_sol_per_share_constant_price" && figure.unit === "percent" &&
          !netChange(figure.source.passage!, figure.source.datePassage ?? "", figure.value, figure.measuredAt)) {
          reason = "Cite the issuer's constant-price SPS change, direction and both comparison dates.";
        }
      } else if (proof.kind === "balance_sheet") {
        const rows = balanceSheet(proof.document, proof.period);
        if (figure.source.url !== proof.document.url || figure.unit !== "USD" || !rows.some(row =>
          row.label === figure.label && row.passage === figure.source.passage && row.datePassage === figure.source.datePassage &&
          row.value === figure.value && row.measuredAt === figure.measuredAt)) {
          reason = "The balance, scale or reporting column differs from the SEC table.";
        }
      } else if (serialize(decimal(proof.value)).value !== figure.value) {
        reason = "The input differs from the tool result.";
      }
    } else {
      try {
        const recomputed = recompute(figure);
        const result = serialize(recomputed);
        const recorded = session.values.get(figure.id);
        const definition = fixedDefinitions[figure.measure];
        if (figure.measure === "filing_ratio" && (!filingRatio(figure, byId) ||
          !figure.inputs.every(row => session.proofs.get(row.figureId)?.kind === "balance_sheet"))) {
          reason = "Use numerator / denominator with distinct rows from the same sec_balance_sheet result.";
        }
        if (figure.measure === "relative_difference") {
          const pair = growthEndpoints(figure, byId);
          if (!pair) reason = "Growth needs two distinct dates with the same measure, unit, source and share basis.";
          else {
            const { earlier, later } = pair;
            const expected = evaluate("(later - earlier) / earlier", new Map([
              ["earlier", { value: recompute(earlier.figure), unit: earlier.figure.unit }],
              ["later", { value: recompute(later.figure), unit: later.figure.unit }],
            ]), figure.unit);
            if (!sameValue(expected, recomputed)) reason = "Growth must equal (later - earlier) / earlier at full precision.";
          }
        }
        if (definition) {
          const direct = inputsOf(figure.inputs.flatMap(({ figureId }) => byId.get(figureId) ?? []));
          const [left, right] = definition.operands.map(rule => direct.find(input =>
            input.measure === rule.measure && rule.sources.includes(input.sourceKind)));
          if (!right) reason = definition.operands[1].missing;
          else if (!left) reason = definition.operands[0].missing;
          else if (figure.inputs.length !== 2) reason = "The measure requires exactly its two source inputs.";
          else if (definition.timing === "same_measurement_date" && left.measuredAt !== right.measuredAt) {
            reason = "The holdings and issuer share count have different measurement dates.";
          } else if (definition.timing === "same_provider_call" && left.callId !== right.callId) {
            reason = "CoinGecko's holdings and SOL per share must come from the same tool call.";
          } else {
            const canonical = evaluate(definition.formula, new Map([
              ["left", { value: recompute(left), unit: left.unit }],
              ["right", { value: recompute(right), unit: right.unit }],
            ]), figure.unit);
            if (!sameValue(canonical, recomputed)) reason = definition.wrongResult;
          }
        }
        const inputs = inputsOf(reachable(figure.inputs.map(input => input.figureId), id => byId.get(id)));
        if (!reason && inputs.some(input => input.measure === "coingecko_sol_per_share") &&
          inputs.some(input => input.sourceKind === "filing" && input.unit === "shares")) {
          reason = "CoinGecko's SOL per share uses an unconfirmed denominator that is incompatible with an issuer share count.";
        }
        if (!reason && (!recorded || result.value !== figure.value || result.exact !== figure.exact ||
          !sameValue(recorded, recomputed))) {
          reason = "The full-precision result differs from the recorded calculation.";
        }
      } catch {
        reason = "The calculation could not be repeated from its cited inputs.";
      }
    }
    if (reason) mismatches.push({ figureId: figure.id, reason });
  }
  const summary = mismatches.length ? "A cited input or calculation did not match its evidence."
    : figures.some(figure => figure.kind === "derived") ? "The cited inputs and calculations matched their evidence."
    : figures.every(figure => figure.kind === "input" && figure.sourceKind === "filing")
      ? "The cited filing passages contain the values and dates. No calculation was repeated."
      : "The cited input values matched their sources. No calculation was repeated.";
  return {
    check: "source_recomputation", outcome: mismatches.length ? "fail" : "pass",
    summary,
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

export function latestFilingBalance(session: ToolSession, at: number) {
  let latest: InputFigure | undefined;
  for (const item of session.figures.values()) {
    if (item.kind !== "input" || item.sourceKind !== "filing" || item.measure !== "sol_holdings" ||
      !item.measuredAt || ageMinutes(item.measuredAt, at) === null || (latest?.measuredAt && latest.measuredAt >= item.measuredAt)) continue;
    const proof = session.proofs.get(item.id);
    if (proof?.kind === "filing" && proof.match.dateBound) latest = item;
  }
  return latest;
}

export function staleness(insight: InsightDraft, figures: Figure[], criteria: VerificationCriteria, at: number,
  latest?: InputFigure) {
  const cited = inputsOf(figures);
  const period = insight.period;
  const superseded = new Set(cited.filter(input => period.kind === "current" && input.measure === "sol_holdings" &&
    latest?.measuredAt && input.measuredAt && input.measuredAt < latest.measuredAt).map(input => input.id));
  const current = period.kind === "current" ? evaluateFreshness(cited, criteria, at, superseded) : undefined;
  const inputs: StalenessInput[] = cited.map((figure, index) => {
    const evaluated = current?.inputs[index];
    const age = evaluated ? evaluated.ageMinutes : ageMinutes(figure.measuredAt, at);
    const matches = evaluated ? evaluated.status === "fresh"
      : figure.measuredAt !== null && age !== null &&
        period.kind === "historical" && period.dates.includes(dateKey(figure.measuredAt));
    return { figureId: figure.id, measuredAt: figure.measuredAt, publishedAt: figure.publishedAt, retrievedAt: figure.retrievedAt,
      ...(superseded.has(figure.id) && { supersededBy: latest?.id }),
      limitMinutes: evaluated?.limitMinutes ?? null, ageMinutes: age, matches };
  });
  const unavailableCurrent = current?.inputs.some((input, index) => {
    if (input.status !== "unavailable") return false;
    const figure = cited[index];
    if (figure.measure === "coingecko_sol_per_share") return false;
    return !(insight.measure === "implied_share_count" && figure.sourceKind === "coingecko_treasury" && figure.measuredAt === null);
  }) ?? false;
  const historicalDates = new Set(cited.flatMap(input => input.measuredAt ? [dateKey(input.measuredAt)] : []));
  for (const input of cited) {
    if (input.measure !== "net_sol_per_share_constant_price" || input.unit !== "percent") continue;
    const change = netChange(input.source.passage!, input.source.datePassage ?? "", input.value, input.measuredAt);
    if (change) historicalDates.add(change.start);
  }
  const unsupported = period.kind === "historical" && period.dates.some(date => !historicalDates.has(date));
  const outcome = unavailableCurrent ? "unavailable" : current?.outcome ??
    (unsupported || inputs.some(input => !input.matches) ? "fail" : "pass");
  const unconfirmedDate = current && cited.some(figure => figure.measure === "coingecko_sol_per_share")
    ? "CoinGecko's effective date for SOL per share is unconfirmed, so its freshness could not be evaluated." : "";
  const timingSummary = outcome === "unavailable"
    ? unavailableCurrent || !unconfirmedDate ? "Some input measurement times were missing, invalid or in the future." : ""
    : period.kind === "historical"
      ? outcome === "pass" ? "The inputs match the stated historical measurement dates." : "Some inputs fall outside the stated historical dates."
      : outcome === "pass" ? "All input measurement times meet their staleness limits." : "Some input measurement times fall outside their staleness limits.";
  const check: Extract<CheckResult, { check: "staleness" }> = {
    check: "staleness", outcome, summary: [superseded.size && latest
      ? "A newer filing balance dated " + latest.measuredAt + " supersedes the cited balance." : timingSummary,
    unconfirmedDate].filter(Boolean).join(" "),
    figureIds: [...new Set([...inputs.map(input => input.figureId), ...(superseded.size && latest ? [latest.id] : [])])],
    evidence: { inputs },
  };
  return { check, unavailableCurrent };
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

  async function compare(filing: InputFigure, filingDate: string, other: InputFigure): Promise<CrossSourceComparison> {
    const recordDate = other.source.recordDate;
    const row = {
      filingFigureId: filing.id, otherFigureId: other.id, filingDate, recordDate, disclosureUrl: other.source.disclosureUrl,
    };
    const otherDate = other.measuredAt;
    if (!otherDate) return { ...row, basis: "none", outcome: "unavailable", reason: "unknown_measurement_date" };
    if (otherDate !== filingDate) {
      const gapDays = (Date.parse(filingDate) - Date.parse(otherDate)) / 86_400_000;
      const recordGapDays = recordDate ? (Date.parse(filingDate) - Date.parse(recordDate)) / 86_400_000 : undefined;
      return { ...row, otherDate, basis: "carried_forward", gapDays, recordGapDays, outcome: "unavailable", reason: "earlier_record_only" };
    }
    const exact = { ...row, otherDate, basis: "exact_date" } as const;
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
      const filingDate = dateKey(filing.measuredAt!);
      const missing = { filingFigureId: filing.id, filingDate, basis: "none", outcome: "unavailable" } as const;
      const response = await (filing.measure === "sol_holdings" ? recent(filingDate)
        : current ??= session.call("coingecko_treasury", { entityId }, "runtime"));
      if (response.status !== "ok") {
        if (response.status === "unavailable") unavailableTools.add(response.tool);
        comparisons.push({ ...missing, reason: response.status === "unavailable" ? "tool_outage" : "no_record" });
        continue;
      }
      if (isRecord(response.data) && response.data.reason === "conflicting_records") {
        const recordDate = typeof response.data.recordDate === "string" ? response.data.recordDate : undefined;
        comparisons.push({ ...missing, recordDate, reason: "conflicting_records" });
        continue;
      }
      if (filing.measure === "sol_holdings") {
        const other = inputsOf(response.figures)[0];
        comparisons.push(other ? await compare(filing, filingDate, other) : { ...missing, reason: "no_record" });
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
    const unavailable = comparisons.flatMap(({ filingFigureId, filingDate, otherDate, recordDate, gapDays, reason }) => {
      if (!reason) return [];
      const why = reason === "earlier_record_only" && gapDays !== undefined
        ? "CoinGecko's record dated " + recordDate + " reflects a balance measured on " + otherDate +
          ", " + gapDays + (gapDays === 1 ? " day earlier" : " days earlier")
        : comparisonReasons[reason];
      return [measureLabels[session.figures.get(filingFigureId)!.measure] + " (" + filingDate +
        ") corroboration was unavailable because " + why];
    });
    const tolerancePercent = serialize({ numerator: tolerance.numerator * 100n, denominator: tolerance.denominator }).value;
    const toleranceDisplay = tolerancePercent + "%";
    const minimumPlaces = Math.max(2, tolerancePercent.split(".")[1]?.length ?? 0);
    const matches = comparisons.flatMap(row => {
      if (!row.match) return [];
      const balance = "The CoinGecko balance for " + row.filingDate;
      if (row.match === "exact") return [balance + " matches exactly."];
      const difference = row.differenceFigureId && session.values.get(row.differenceFigureId);
      let gap = "";
      if (difference) {
        const { numerator, denominator } = difference;
        const magnitude = numerator < 0n ? -numerator : numerator;
        const delta = magnitude * tolerance.denominator - tolerance.numerator * denominator;
        const distance = (delta < 0n ? -delta : delta) * 100n;
        let places = minimumPlaces;
        while (distance && 2n * distance * 10n ** BigInt(places) <= denominator * tolerance.denominator) places++;
        gap = " by " + display({ numerator: magnitude, denominator }, "fraction", places);
      }
      return row.match === "within_tolerance" ?
        [balance + " differs" + gap + ", within the " + toleranceDisplay + " provisional tolerance."] :
        [balance + " differs" + gap + ", beyond the " + toleranceDisplay + " provisional tolerance. " +
          "The sources may differ in measurement date or holdings perimeter."];
    });
    const headline = matches.length ? matches : ["CoinGecko corroboration was unavailable."];
    const disclosure = comparisons.some(row => row.disclosureUrl)
      ? ["CoinGecko lists a disclosure link for its record, so the balance may not be an independent measurement."]
      : [];
    return {
      check: "cross_source", outcome,
      figureIds: [...new Set(comparisons.flatMap(row =>
        [row.filingFigureId, row.otherFigureId, row.differenceFigureId].filter(id => id !== undefined)))],
      summary: [...headline, ...disclosure, ...unavailable.map(detail => detail + ".")].join(" "),
      evidence: { tolerance: criteria.crossSourceTolerance, comparisons, unavailableTools: [...unavailableTools] },
    };
  };
}

const comparisonReasons: Record<NonNullable<CrossSourceComparison["reason"]>, string> = {
  unknown_measurement_date: "the disclosure does not establish a measurement date for this CoinGecko record",
  earlier_record_only: "only an earlier provider record was available",
  no_record: "no provider record was available",
  conflicting_records: "provider records disagree for the same date",
  unknown_denominator: "CoinGecko's share denominator and its date are unconfirmed",
  zero_reference: "the filing balance was zero",
  tool_outage: "the CoinGecko tool was unavailable",
};
