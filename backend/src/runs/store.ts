import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { companyIdPattern } from "../companies/profiles.ts";
import type {
  CompanyRef, CompanyReportResponse, InsightReport, RunError, UnavailableTool,
} from "../report/types.ts";
import { isReport, isInstant, isRunError, isUnavailable } from "../report/validate.ts";
import { isRecord } from "../tools/live.ts";
import { reportBadges } from "../verify/manual-verifications.ts";

type FinishedRun = {
  startedAt: string;
  finishedAt: string;
  unavailableTools: UnavailableTool[];
} & ({ status: "completed"; error: null } | { status: "failed"; error: RunError });
type State = { latest: FinishedRun | null; report: InsightReport | null; runningSince?: string };

function isFinished(value: unknown): value is FinishedRun {
  return isRecord(value) && isInstant(value.startedAt) && isInstant(value.finishedAt) &&
    value.finishedAt >= value.startedAt && Array.isArray(value.unavailableTools) &&
    value.unavailableTools.every(isUnavailable) &&
    ((value.status === "completed" && value.error === null) || (value.status === "failed" && isRunError(value.error)));
}

export async function createStore(fixture: InsightReport | null, root?: string) {
  const states = new Map<string, State>();
  if (root) {
    await mkdir(root, { recursive: true });
    for (const filename of await readdir(root)) {
      const id = filename.endsWith(".json") && filename.slice(0, -5);
      if (!id || !companyIdPattern.test(id)) continue;
      try {
        const saved: unknown = JSON.parse(await readFile(join(root, filename), "utf8"));
        if (!isRecord(saved) || !isFinished(saved.latest) ||
          (saved.report !== null && (!isReport(saved.report) || saved.report.company.id !== id)) ||
          (saved.latest.status === "completed" && (saved.report === null || saved.report.run.trigger === "fixture" ||
            saved.report.run.finishedAt !== saved.latest.finishedAt))) continue;
        if (saved.report) {
          const badge = reportBadges(id);
          const proven = new Set(saved.report.insights.flatMap(insight => insight.checks.flatMap(check =>
            check.check === "source_recomputation" && check.outcome === "pass" && !check.evidence.mismatches.length
              ? check.figureIds : [])));
          for (const figure of Object.values(saved.report.figures)) {
            if (figure.verification.status !== "verified") continue;
            figure.verification = proven.has(figure.id) ? badge(figure, figure.verification) : { status: "unverified" };
          }
        }
        states.set(id, { latest: saved.latest, report: saved.report });
      } catch {
        // A corrupt state file cannot replace the fixture or other companies' reports.
      }
    }
  }
  const empty: State = { latest: null, report: null };
  const get = (id: string) => states.get(id) ?? empty;

  function start(id: string, startedAt: string): boolean {
    const prior = get(id);
    if (prior.runningSince) return false;
    states.set(id, { ...prior, runningSince: startedAt });
    return true;
  }

  async function finish(id: string, latest: FinishedRun, report: InsightReport | null) {
    const next = { latest, report: report ?? get(id).report };
    if (root) {
      const file = join(root, id + ".json");
      const temp = join(root, "." + id + "-" + randomUUID() + ".tmp");
      try {
        await writeFile(temp, JSON.stringify(next) + "\n", { flag: "wx", mode: 0o600 });
        await rename(temp, file);
      } finally {
        await unlink(temp).catch(() => {});
      }
    }
    states.set(id, next);
  }

  function finishInMemory(id: string, latest: FinishedRun) {
    states.set(id, { latest, report: get(id).report });
  }

  function response(company: CompanyRef): CompanyReportResponse {
    const { latest, report, runningSince } = get(company.id);
    const fallback = !report && company.id === fixture?.company.id ? fixture : null;
    return {
      company, usingFixture: fallback !== null, report: report ?? fallback,
      lastRunAt: runningSince ?? latest?.startedAt ?? null,
      lastRunFinishedAt: runningSince ? null : latest?.finishedAt ?? null,
      lastRunStatus: runningSince ? "running" : latest?.status ?? "never_run",
      lastRunError: runningSince ? null : latest?.error ?? null,
      unavailableTools: latest?.unavailableTools ?? fallback?.unavailableTools ?? [],
    };
  }

  const companies = () => [...states.values()].flatMap(state => state.report ? [state.report.company] : []);
  return { start, finish, finishInMemory, response, companies };
}
export type ReportStore = Awaited<ReturnType<typeof createStore>>;
