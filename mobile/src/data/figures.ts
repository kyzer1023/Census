// Read-only helpers over report figures. Nothing here does arithmetic on figure
// values: the backend's calculation tool produced and checked every number.

import { growthEndpoints, operands } from '../../../backend/src/report/comparison.ts';
import type { CheckOutcome, CheckResult, DerivedFigure, Figure, FigureId, InputFigure, Insight, ToolId } from './types';

export type FigureMap = Record<FigureId, Figure>;

export const isVerified = (figure: Figure) => figure.verification.status === 'verified';

/** Figures cited by an insight, in claim order, skipping any missing IDs. */
export function citedFigures(insight: Insight, figures: FigureMap): Figure[] {
  return insight.figureIds.map((id) => figures[id]).filter((f): f is Figure => Boolean(f));
}

/** Deduplicate the complete evidence trail, even when two changes share an input. */
export function evidenceFigures(ids: FigureId[], figures: FigureMap): Figure[] {
  const seen = new Map<FigureId, Figure>();
  function visit(id: FigureId) {
    const figure = figures[id];
    if (!figure || seen.has(id)) return;
    seen.set(id, figure);
    if (figure.kind === 'derived') figure.inputs.forEach((input) => visit(input.figureId));
  }
  ids.forEach(visit);
  return [...seen.values()];
}

/** A single filing sentence may supply both dates. Keep each value with its own metadata. */
export function groupInputs(inputs: InputFigure[]): InputFigure[][] {
  const groups = new Map<string, InputFigure[]>();
  for (const input of inputs) {
    const key = input.sourceKind === 'filing' && input.source.passage
      ? JSON.stringify([input.source.url, input.source.passage]) : input.id;
    const group = groups.get(key);
    if (group) group.push(input);
    else groups.set(key, [input]);
  }
  return [...groups.values()];
}

/** Keep historical verification intact. Current claims age after the report was generated. */
export function displayChecks(insight: Insight): CheckResult[] {
  if (insight.period.kind !== 'current') return insight.checks;
  const freshness = insight.freshness;
  return insight.checks.map((check) => {
    if (check.check !== 'staleness' || check.outcome === 'fail') return check;
    const outcome = freshness?.outcome ?? 'unavailable';
    if (freshness && outcome === check.outcome) return check;
    const summary = outcome === 'flag' ? 'Some inputs are stale or have been superseded.'
      : outcome === 'pass' ? 'All inputs were fresh at the last check.'
      : 'Current freshness could not be confirmed.';
    return { ...check, outcome, summary };
  });
}

/** Worst outcome first: fail, flag, unavailable, pass. */
const severity: Record<CheckOutcome, number> = { fail: 3, flag: 2, unavailable: 1, pass: 0 };
export function worstOutcome(insight: Insight): CheckOutcome {
  return displayChecks(insight).reduce<CheckOutcome>(
    (worst, c) => (severity[c.outcome] > severity[worst] ? c.outcome : worst),
    'pass',
  );
}

export const TOOL_LABEL: Record<ToolId, string> = {
  sec_filing: 'SEC filings',
  coingecko_treasury: 'CoinGecko treasury data',
  coingecko_price: 'CoinGecko SOL price',
  solana_stake_pool: 'Solana stake pool',
  calculation: 'Calculation tool',
};

export const CHECK_LABEL: Record<string, string> = {
  source_recomputation: 'Recomputed from sources',
  cross_source: 'CoinGecko comparison',
  measure_distinction: 'Measure named correctly',
  staleness: 'Date and freshness check',
  pool_identity: 'Correct stake pool',
};

export const OUTCOME_LABEL: Record<CheckOutcome, string> = {
  pass: 'Pass',
  flag: 'Flag',
  fail: 'Fail',
  unavailable: 'Unavailable',
};

/* ---------- Key finding ---------- */

export type PerShareFinding = {
  insight: Insight;
  shareBasis: string;
  change: DerivedFigure;
  perShare: { start: DerivedFigure; end: DerivedFigure };
  sol: { start: InputFigure; end: InputFigure };
  shares: { start: InputFigure; end: InputFigure };
  /** Served relative changes for SOL and shares, when the report includes them */
  solChange?: Figure;
  sharesChange?: Figure;
};

/**
 * Picks the gross SOL-per-share insight and walks its served figures:
 * change = (end - start) / start, where start/end = sol / shares. Nothing is recomputed.
 */
export function perShareFinding(insights: Insight[], figures: FigureMap): PerShareFinding | null {
  const byId = new Map(Object.entries(figures));
  for (const insight of insights) {
    if (insight.measure !== 'gross_sol_per_adjusted_share') continue;
    const changes = citedFigures(insight, figures).flatMap((change) => {
      if (change.kind !== 'derived' || change.measure !== 'relative_difference') return [];
      const pair = growthEndpoints(change, byId);
      return pair ? [{ change, basis: pair.earlier.basis, start: pair.earlier.figure, end: pair.later.figure }] : [];
    });
    const growth = changes.find(({ start }) => start.measure === 'gross_sol_per_adjusted_share');
    if (!growth || growth.start.kind !== 'derived' || growth.end.kind !== 'derived') continue;
    const perShare = { start: growth.start, end: growth.end };
    const inputs = (figure: DerivedFigure) => operands(figure, byId).filter((f) => f.kind === 'input');
    const start = inputs(perShare.start);
    const end = inputs(perShare.end);
    function series(measure: 'sol_holdings' | 'adjusted_common_shares') {
      const a = start.find((f) => f.measure === measure);
      const b = end.find((f) => f.measure === measure);
      if (!a || !b) return;
      return { start: a, end: b, change: changes.find((c) => c.start.id === a.id && c.end.id === b.id)?.change };
    }
    const sol = series('sol_holdings');
    const shares = series('adjusted_common_shares');
    if (sol && shares) return { insight, shareBasis: growth.basis ?? 'issuer', change: growth.change, perShare, sol, shares,
      solChange: sol.change, sharesChange: shares.change };
  }
  return null;
}

/** Sign of a served decimal string: -1, 0 or 1. Reads the value; does no arithmetic. */
export function sign(value: string): -1 | 0 | 1 {
  if (!/[1-9]/.test(value)) return 0;
  return value.startsWith('-') ? -1 : 1;
}

/** Keep direction and the share basis tied to the published operands. */
export function findingTitle({ solChange, change }: PerShareFinding) {
  const held = solChange && sign(solChange.value);
  const perShare = sign(change.value);
  const subject = held === undefined ? '' : held > 0 ? 'More SOL' : held < 0 ? 'Less SOL' : 'Same SOL balance';
  const result = perShare < 0 ? 'less per share' : perShare > 0 ? 'more per share' : 'no change per share';
  if (!subject) return perShare < 0 ? 'SOL per share fell.' : perShare > 0 ? 'SOL per share rose.' : 'SOL per share held steady.';
  return subject + (held && perShare && held !== perShare ? ', but ' : ' and ') + result + '.';
}

/** Normalize units for the chart scale only. Text uses the published display value. */
export function chartRatio(change?: Figure) {
  if (!change) return 0;
  return Number(change.value) / (change.unit === 'percent' ? 100 : 1);
}

export function findingExplanation(finding: PerShareFinding) {
  const { solChange, sharesChange, change } = finding;
  if (solChange && sharesChange && sign(change.value) < 0 && chartRatio(solChange) > 0
    && chartRatio(sharesChange) > chartRatio(solChange)) return 'Shares grew faster than SOL holdings.';
  return findingTitle(finding);
}

export function signedDisplay(figure: Figure): string {
  return sign(figure.value) > 0 && !figure.display.startsWith('+') ? '+' + figure.display : figure.display;
}

/** A pass for one date does not establish that every row matched. */
export function partialComparison(check: CheckResult): boolean {
  return check.check === 'cross_source' && check.outcome === 'pass'
    && check.evidence.comparisons.some((row) => row.outcome !== 'pass');
}
