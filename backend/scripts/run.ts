import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { ResponsesApiModel } from "../src/agent/responses.ts";
import { createDirectory } from "../src/companies/directory.ts";
import { parseConfig } from "../src/config.ts";
import { createRunner } from "../src/runs/runner.ts";
import { createStore } from "../src/runs/store.ts";
import { createServices } from "../src/tools/services.ts";

async function main() {
  const args = parseArgs({ allowPositionals: true, options: { out: { type: "string" } } });
  const [companyId] = args.positionals;
  if (!companyId || args.positionals.length !== 1) {
    console.error("Usage: npm run agent:run -- <companyId> [--out file]");
    process.exitCode = 1;
    return;
  }
  const config = parseConfig(process.env);
  const services = createServices(config);
  const directory = createDirectory(config, services);
  const store = await createStore(null);
  const model = config.llmApiKey ? new ResponsesApiModel(config) : undefined;
  const runner = createRunner({ config, directory, services, store, model });
  const run = await runner.run(companyId, "on_demand");
  if (run.status !== "accepted") {
    console.log(JSON.stringify({ status: run.status }));
    process.exitCode = 1;
    return;
  }
  const result = await run.finished;
  console.log(JSON.stringify({
    status: result.lastRunStatus, error: result.lastRunError,
    insights: result.lastRunStatus === "completed" ? result.report?.insights.length : 0,
    unavailableTools: result.unavailableTools.map(entry => entry.tool),
  }));
  if (result.lastRunStatus !== "completed" || !result.report) process.exitCode = 1;
  else if (args.values.out) await writeFile(args.values.out, JSON.stringify(result.report, null, 2) + "\n", { flag: "wx" });
}

main().catch(() => {
  console.error("Census could not run the agent or write the requested report.");
  process.exitCode = 1;
});
