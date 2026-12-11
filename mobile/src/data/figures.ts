// Read-only helpers over report figures. Nothing here does arithmetic on figure
// values: the backend's calculation tool produced and checked every number.

import type { CheckOutcome, Figure, FigureId, InputFigure, Insight, ToolId } from './types';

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
