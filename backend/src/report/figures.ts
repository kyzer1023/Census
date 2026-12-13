import { units } from "./types.ts";
import type { CheckResult, Figure, FigureId, MeasureId, ToolId, Unit } from "./types.ts";

export const topFiveValidatorShare = {
  label: "Top five validators' share",
  claimTerm: /\btop[- ](?:five|5)(?=[- ]validators?\b)/gi,
};

export const measureLabels: Record<MeasureId, string> = {
  sol_holdings: "SOL holdings",
  adjusted_common_shares: "Issuer share count",
  gross_sol_per_adjusted_share: "Gross SOL per issuer share",
  net_sol_per_share_constant_price: "Company-reported net SOL per share at a constant SOL price",
  coingecko_sol_per_share: "CoinGecko-reported SOL per share",
  implied_share_count: "CoinGecko-implied share count",
  sol_usd_price: "SOL/USD quote",
  gross_treasury_usd: "Estimated gross treasury value in USD",
  pool_total_sol: "Pool-wide SOL",
  pool_validator_concentration: "Pool-wide validator concentration",
  pool_validator_count: "Pool-wide validator count",
  relative_difference: "Relative difference",
  filing_ratio: "Ratio of disclosed balances",
  other: "Other disclosed measure",
};
export const measureUnits: Record<MeasureId, readonly Unit[]> = {
  sol_holdings: ["SOL"],
  adjusted_common_shares: ["shares"],
  gross_sol_per_adjusted_share: ["SOL_per_share"],
  net_sol_per_share_constant_price: ["percent", "SOL_per_share"],
  coingecko_sol_per_share: ["SOL_per_share"],
  implied_share_count: ["shares"],
  sol_usd_price: ["USD_per_SOL"],
  gross_treasury_usd: ["USD"],
  pool_total_sol: ["SOL"],
  pool_validator_concentration: ["fraction", "index"],
  pool_validator_count: ["count"],
  relative_difference: ["fraction", "percent"],
  filing_ratio: ["fraction"],
  other: units,
};
export const perShareMeasures = new Set<MeasureId>([
  "gross_sol_per_adjusted_share", "net_sol_per_share_constant_price", "coingecko_sol_per_share",
]);
const measureDependencies: Partial<Record<MeasureId, ToolId[]>> = {
  net_sol_per_share_constant_price: ["sec_filing"],
  gross_treasury_usd: ["coingecko_price"],
  sol_usd_price: ["coingecko_price"],
  pool_total_sol: ["solana_stake_pool"],
  pool_validator_concentration: ["solana_stake_pool"],
  pool_validator_count: ["solana_stake_pool"],
  coingecko_sol_per_share: ["coingecko_treasury"],
  implied_share_count: ["coingecko_treasury"],
};
export function requiredTools(measure: MeasureId): ToolId[] {
  return measureDependencies[measure] ?? [];
}

export function checkFigureIds(check: CheckResult): FigureId[] {
  if (check.check !== "cross_source") return check.figureIds;
  const ids = [...check.figureIds];
  for (const { filingFigureId, otherFigureId, differenceFigureId } of check.evidence.comparisons) {
    ids.push(filingFigureId);
    if (otherFigureId) ids.push(otherFigureId);
    if (differenceFigureId) ids.push(differenceFigureId);
  }
  return ids;
}

export function reachable(ids: Iterable<string>, get: (id: string) => Figure | undefined): Figure[] {
  const figures = new Map<string, Figure>();
  function visit(id: string) {
    if (figures.has(id)) return;
    const figure = get(id);
    if (!figure) return;
    figures.set(id, figure);
    if (figure.kind === "derived") for (const input of figure.inputs) visit(input.figureId);
  }
  for (const id of ids) visit(id);
  return [...figures.values()];
}
