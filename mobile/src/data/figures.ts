// Read-only helpers over report figures. Nothing here does arithmetic on figure
// values: the backend's calculation tool produced and checked every number.

import type { CheckOutcome, DerivedFigure, Figure, FigureId, InputFigure, Insight, ToolId } from './types';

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

/** Worst outcome first: fail, flag, unavailable, pass. */
const severity: Record<CheckOutcome, number> = { fail: 3, flag: 2, unavailable: 1, pass: 0 };
export function worstOutcome(insight: Insight): CheckOutcome {
  return insight.checks.reduce<CheckOutcome>(
    (worst, c) => (severity[c.outcome] > severity[worst] ? c.outcome : worst),
    'pass',
  );
}

/** Checks that cite a figure, so flags can sit next to the figures they affect. */
export function checksFor(insight: Insight, figureId: FigureId) {
  return insight.checks.filter((c) => c.figureIds.includes(figureId));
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
  cross_source: 'Matches CoinGecko',
  measure_distinction: 'Measure named correctly',
  staleness: 'Dates are current',
  pool_identity: 'Correct stake pool',
};

export const OUTCOME_LABEL: Record<CheckOutcome, string> = {
  pass: 'Pass',
  flag: 'Flag',
  fail: 'Fail',
  unavailable: 'Unavailable',
};

/* ---------- Key finding (original design's three tiles) ---------- */

const derived = (figure: Figure | undefined): figure is DerivedFigure => figure?.kind === 'derived';
const inputNamed = (figure: DerivedFigure, name: string, figures: FigureMap) =>
  figures[figure.inputs.find((input) => input.name === name)?.figureId ?? ''];

export type PerShareFinding = {
  insight: Insight;
  change: DerivedFigure;
  perShare: { start: DerivedFigure; end: DerivedFigure };
  sol: { start: Figure; end: Figure };
  shares: { start: Figure; end: Figure };
  /** Served relative changes for SOL and shares, when the report includes them */
  solChange?: Figure;
  sharesChange?: Figure;
};

/**
 * Picks the gross SOL-per-share insight and walks its served figures:
 * change = (end - start) / start, where start/end = sol / shares. Nothing is recomputed.
 */
export function perShareFinding(insights: Insight[], figures: FigureMap): PerShareFinding | null {
  const insight = insights.find((i) => i.measure === 'gross_sol_per_adjusted_share');
  if (!insight) return null;
  const change = insight.figureIds.map((id) => figures[id]).find(
    (f): f is DerivedFigure => derived(f) && f.measure === 'relative_difference',
  );
  if (!change) return null;
  const start = inputNamed(change, 'start', figures);
  const end = inputNamed(change, 'end', figures);
  if (!derived(start) || !derived(end)) return null;
  const sol = { start: inputNamed(start, 'sol', figures), end: inputNamed(end, 'sol', figures) };
  const shares = { start: inputNamed(start, 'shares', figures), end: inputNamed(end, 'shares', figures) };
  if (!sol.start || !sol.end || !shares.start || !shares.end) return null;
  const changeOf = (a: Figure, b: Figure) =>
    Object.values(figures).find(
      (f): f is DerivedFigure =>
        derived(f) && f.measure === 'relative_difference' &&
        inputNamed(f, 'start', figures)?.id === a.id && inputNamed(f, 'end', figures)?.id === b.id,
    );
  return {
    insight, change, perShare: { start, end }, sol, shares,
    solChange: changeOf(sol.start, sol.end), sharesChange: changeOf(shares.start, shares.end),
  };
}

/** Sign of a served decimal string: -1, 0 or 1. Reads the value; does no arithmetic. */
export function sign(value: string): -1 | 0 | 1 {
  if (/^-/.test(value)) return -1;
  return /[1-9]/.test(value) ? 1 : 0;
}
