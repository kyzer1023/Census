import { fileURLToPath } from "node:url";
import { ResponsesApiModel } from "../src/agent/responses.ts";
import { createDirectory } from "../src/companies/directory.ts";
import { parseConfig } from "../src/config.ts";
import { coverage, researchCompanies } from "../src/report/coverage.ts";
import { isReport } from "../src/report/validate.ts";
import { createRunner } from "../src/runs/runner.ts";
import { createStore } from "../src/runs/store.ts";
import { createServices } from "../src/tools/services.ts";

const config = parseConfig(process.env);
if (config.llmModel !== "gpt-6-luna" || !config.llmApiKey) throw Error("Research requires gpt-6-luna and LLM_API_KEY.");
const dir = config.reportStoreDir ?? fileURLToPath(new URL("../../.census/reports/", import.meta.url));
const ids = process.argv.length > 2 ? [...new Set(process.argv.slice(2))]
  : researchCompanies;
const services = createServices(config);
const directory = createDirectory(config, services);
const store = await createStore(null, dir);
const model = new ResponsesApiModel(config);
const runner = createRunner({ config, directory, services, store, model, acceptReport: report => coverage(report).sufficient });
const entries = await directory.list();
if (ids.some(id => !entries.some(entry => entry.profile.company.id === id))) {
  throw Error("Missing issuer in the CoinGecko directory. Check the API and IDs.");
}

async function research(id: string) {
  console.log("Researching", id, model.identity.model);
  const run = await runner.run(id, "on_demand");
  if (run.status !== "accepted") throw Error(run.status);
  const result = await run.finished;
  const report = result.report;
  if (result.lastRunStatus !== "completed" || !report || !isReport(report)) {
    console.error(id, result.lastRunError?.code ?? "invalid_report");
    process.exitCode = 1;
    return;
  }
  console.log(JSON.stringify({ id, ...coverage(report),
    claims: report.insights.map(i => i.claim), excluded: report.droppedInsights.length,
    outages: report.unavailableTools.map(t => t.tool) }));
}

// Bound concurrency and API usage. An unsuccessful run retains the previous report.
const queue = [...ids];
await Promise.all(Array.from({ length: Math.min(2, ids.length) }, async () => {
  while (queue.length) await research(queue.shift()!);
}));
