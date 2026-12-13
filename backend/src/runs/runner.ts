import { runAgent, runMessages } from "../agent/runtime.ts";
import type { AgentModel } from "../agent/model.ts";
import type { CompanyDirectory } from "../companies/directory.ts";
import type { CompanyProfile } from "../companies/profiles.ts";
import type { Config } from "../config.ts";
import type { CompanyReportResponse, InsightReport, RunError, Trigger } from "../report/types.ts";
import { reachable } from "../report/figures.ts";
import type { Services } from "../tools/services.ts";
import type { ReportStore } from "./store.ts";

type StartResult =
  | { status: "accepted"; finished: Promise<CompanyReportResponse> }
  | { status: "unconfigured" | "not_found" | "busy" };

export function createRunner(options: {
  acceptReport?: (report: InsightReport) => boolean;
  model?: AgentModel; directory: CompanyDirectory; store: ReportStore; services: Services; config: Config;
}) {
  const { model, directory, store, services, config } = options;
  const now = () => new Date(services.now()).toISOString();

  function start(profile: CompanyProfile, trigger: Exclude<Trigger, "fixture">, signal?: AbortSignal): StartResult {
    if (!model) return { status: "unconfigured" };
    const { company } = profile;
    const startedAt = now();
    if (!store.start(company.id, startedAt)) return { status: "busy" };
    const runModel = model;
    const finished = (async () => {
      try {
        const result = await runAgent({ profile, model: runModel, services, config, trigger, signal,
          prepare: runModel.identity.model === "gpt-6-luna" });
        if (result.status === "completed" && !result.report.insights.some(insight =>
          insight.measure !== "sol_usd_price" && reachable(insight.figureIds, id => result.report.figures[id])
            .some(figure => figure.kind === "input" && figure.sourceKind !== "coingecko_price"))) {
          await store.finish(company.id, { startedAt, finishedAt: result.report.run.finishedAt,
            status: "failed", error: { code: "no_insights", message: "No company-specific finding passed publication checks." },
            unavailableTools: result.report.unavailableTools }, null);
        } else if (result.status === "completed" && options.acceptReport && !options.acceptReport(result.report)) {
          await store.finish(company.id, { startedAt, finishedAt: result.report.run.finishedAt,
            status: "failed", error: { code: "no_insights", message: "The report did not meet the requested research coverage." },
            unavailableTools: result.report.unavailableTools }, null);
        } else if (result.status === "completed") {
          await store.finish(company.id, {
            startedAt, finishedAt: result.report.run.finishedAt,
            status: "completed", error: null, unavailableTools: result.report.unavailableTools,
          }, result.report);
        } else {
          await store.finish(company.id, { startedAt, finishedAt: now(), ...result }, null);
        }
      } catch {
        const error: RunError = { code: "internal_error", message: runMessages.internal_error };
        try {
          await store.finish(company.id, { startedAt, finishedAt: now(), status: "failed", error, unavailableTools: [] }, null);
        } catch {
          store.finishInMemory(company.id, { startedAt, finishedAt: now(), status: "failed", error, unavailableTools: [] });
        }
      }
      return store.response(company);
    })();
    return { status: "accepted", finished };
  }

  async function run(companyId: string, trigger: Exclude<Trigger, "fixture">, signal?: AbortSignal): Promise<StartResult> {
    if (!model) return { status: "unconfigured" };
    const profile = await directory.find(companyId);
    return profile ? start(profile, trigger, signal) : { status: "not_found" };
  }

  const lastRunAt = (company: CompanyReportResponse["company"]) => store.response(company).lastRunAt;
  return { start, run, lastRunAt, configured: model !== undefined };
}
export type Runner = ReturnType<typeof createRunner>;
