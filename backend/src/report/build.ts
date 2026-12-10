import { calculateHistorical } from "./calculate.ts";
import { company, dfdvReportedNetMetric, filingInputs, sourceLinks } from "./dfdv-inputs.ts";
import type { DfdvReport } from "./types.ts";

export type ReportSources = { [K in keyof DfdvReport["live"]]: () => Promise<DfdvReport["live"][K]> };

export async function buildReport(
  sources: ReportSources,
  now: () => number = Date.now,
): Promise<DfdvReport> {
  const historical = calculateHistorical(filingInputs, dfdvReportedNetMetric);
  const [solPrice, stakePool] = await Promise.all([sources.solPrice(), sources.stakePool()]);
  return {
    schemaVersion: 1,
    generatedAt: new Date(now()).toISOString(),
    company,
    historical,
    live: { solPrice, stakePool },
    sources: Object.values(sourceLinks),
  };
}
