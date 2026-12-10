import type { FilingInput } from "./dfdv-inputs.ts";
import type { Change, FilingSnapshot, HistoricalComparison } from "./types.ts";

function calculateSnapshot(input: FilingInput): FilingSnapshot {
  return {
    ...input,
    grossSolPerAdjustedShare: input.solAndEquivalents / input.adjustedCommonShares,
  };
}

function change(start: number, end: number): Change {
  const absolute = end - start;
  return { start, end, absolute, relative: absolute / start };
}

export function calculateHistorical(
  inputs: [FilingInput, FilingInput],
  dfdvReportedNetMetric: HistoricalComparison["dfdvReportedNetMetric"],
): HistoricalComparison {
  const start = calculateSnapshot(inputs[0]);
  const end = calculateSnapshot(inputs[1]);
  return {
    snapshots: [start, end],
    changes: {
      solAndEquivalents: change(start.solAndEquivalents, end.solAndEquivalents),
      adjustedCommonShares: change(start.adjustedCommonShares, end.adjustedCommonShares),
      grossSolPerAdjustedShare: change(start.grossSolPerAdjustedShare, end.grossSolPerAdjustedShare),
    },
    calculation: {
      metric: "gross_sol_per_adjusted_share",
      formula: "Reported SOL and equivalents / adjusted common shares",
      steps: [
        "Divide reported SOL and equivalents by adjusted common shares for each filing date.",
        "Subtract the starting value from the ending value to get the absolute change.",
        "Divide the absolute change by the starting value to get the relative change.",
      ],
      caveats: [
        "DFDV's adjusted share count includes common shares outstanding, shares underlying restricted stock units, and vested options. It excludes convertible debt conversion and incremental warrant shares and makes no prepaid-forward adjustment.",
        "The disclosed adjusted share counts are rounded, so the per-share results are estimates.",
        "The gross calculation excludes cash, debt, and preferred claims.",
      ],
    },
    finding: "Adjusted common shares grew faster than reported SOL holdings, so gross SOL per adjusted share fell.",
    dfdvReportedNetMetric,
  };
}
