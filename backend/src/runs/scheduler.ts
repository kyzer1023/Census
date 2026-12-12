import type { CompanyDirectory } from "../companies/directory.ts";
import type { Config } from "../config.ts";
import type { Runner } from "./runner.ts";

export function startScheduler(
  config: Pick<Config, "agentScheduleMinutes" | "agentMaxCompanies">, directory: CompanyDirectory, runner: Runner,
  timers: { setTimeout: (run: () => void, delay: number) => NodeJS.Timeout; clearTimeout: (timer: NodeJS.Timeout) => void } = globalThis,
) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = (ms: number) => {
    timer = timers.setTimeout(() => { void cycle(); }, ms);
    timer.unref();
  };

  async function cycle() {
    try {
      const companies = (await directory.list()).map(({ profile }) => ({
        profile, lastRunAt: runner.lastRunAt(profile.company) ?? "",
      })).sort((a, b) =>
        Number(b.profile.company.id === "dfdv") - Number(a.profile.company.id === "dfdv") ||
        a.lastRunAt.localeCompare(b.lastRunAt));
      for (const { profile } of companies.slice(0, config.agentMaxCompanies)) {
        if (controller.signal.aborted) return;
        const run = runner.start(profile, "schedule", controller.signal);
        if (run.status === "accepted") await run.finished;
      }
    } catch {
      // Retry the directory and runner on the next tick.
    } finally {
      if (!controller.signal.aborted) schedule(config.agentScheduleMinutes * 60_000);
    }
  }

  if (runner.configured && config.agentScheduleMinutes > 0) schedule(0);
  return () => {
    controller.abort();
    if (timer !== undefined) timers.clearTimeout(timer);
  };
}
