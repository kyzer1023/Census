// Read-only helpers over report figures. Nothing here does arithmetic on figure
// values: the backend's calculation tool produced and checked every number.

import { growthEndpoints, operands } from '../../../backend/src/report/comparison.ts';
import type { CheckOutcome, CheckResult, DerivedFigure, Figure, FigureId, InputFigure, Insight, ToolId } from './types';

export type FigureMap = Record<FigureId, Figure>;

export const isVerified = (figure: Figure) => figure.verification.status === 'verified';

export const isCoinGecko = (figure: Figure): figure is InputFigure =>
  figure.kind === 'input' && (figure.sourceKind === 'coingecko_treasury' || figure.sourceKind === 'coingecko_price');

/** Figures cited by an insight, in claim order, skipping any missing IDs. */
export function citedFigures(insight: Insight, figures: FigureMap): Figure[] {
  return insight.figureIds.map((id) => figures[id]).filter((f): f is Figure => Boolean(f));
}

/** Every input figure a figure depends on, following derived formulas. */
export function inputsOf(figure: Figure, figures: FigureMap, seen = new Set<FigureId>()): InputFigure[] {
  if (seen.has(figure.id)) return [];
  seen.add(figure.id);
  if (figure.kind === 'input') return [figure];
  return figure.inputs.flatMap(({ figureId }) => (figures[figureId] ? inputsOf(figures[figureId], figures, seen) : []));
}

/** CoinGecko attribution for a figure or any CoinGecko input behind it. */
export function attributionFor(figure: Figure, figures: FigureMap): { text: string; url: string } | undefined {
  return inputsOf(figure, figures).find((f) => f.attribution)?.attribution;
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

/** Checks that cite a figure, so flags can sit next to the figures they affect. */
export function checksFor(insight: Insight, figureId: FigureId) {
  return displayChecks(insight).filter((c) => c.figureIds.includes(figureId));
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

/* ---------- Key finding (original design's three tiles) ---------- */

export type PerShareFinding = {
  insight: Insight;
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
      return pair ? [{ change, start: pair.earlier.figure, end: pair.later.figure }] : [];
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
    if (sol && shares) return { insight, change: growth.change, perShare, sol, shares,
      solChange: sol.change, sharesChange: shares.change };
  }
  return null;
}

/** Sign of a served decimal string: -1, 0 or 1. Reads the value; does no arithmetic. */
export function sign(value: string): -1 | 0 | 1 {
  if (/^-/.test(value)) return -1;
  return /[1-9]/.test(value) ? 1 : 0;
}
