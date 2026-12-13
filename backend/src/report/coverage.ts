import { reachable } from "./figures.ts";
import type { InsightReport } from "./types.ts";
import { isReport } from "./validate.ts";

export const researchCompanies = ["dfdv", "fwdi-us", "upxi-us", "hsdt-us", "btgo-us"] as const;

export function coverage(report: InsightReport) {
  const published = reachable(report.insights.flatMap(item => item.figureIds), key => report.figures[key]);
  const filings = published.filter(f => f.kind === "input" && f.sourceKind === "filing").length;
  const calculations = published.filter(f => f.kind === "derived").length;
  const comparisons = report.insights.filter(item => item.measure === "filing_ratio").length;
  const checked = report.insights.every(item => item.checks.some(c => c.check === "source_recomputation" && c.outcome === "pass")
    && !item.checks.some(c => c.outcome === "fail"));
  const benchmark = report.company.id !== "dfdv" || report.insights.some(i => i.measure === "gross_sol_per_adjusted_share" &&
    i.period.kind === "historical" && i.period.dates.includes("2026-08-12") && i.period.dates.includes("2026-09-30") &&
    i.claim.includes("fell 10.24%"));
  const sufficient = checked && benchmark && filings >= 2 && comparisons > 0 && calculations > 0 && isReport(report);
  return { sufficient, filings, calculations, comparisons };
}
