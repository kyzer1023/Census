import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { ResponsesApiModel } from "./agent/responses.ts";
import { createHandler } from "./app.ts";
import { createMarket } from "./report/market.ts";
import { createDirectory } from "./companies/directory.ts";
import { parseConfig } from "./config.ts";
import type { Config } from "./config.ts";
import { isReport } from "./report/validate.ts";
import { createRunner } from "./runs/runner.ts";
import { startScheduler } from "./runs/scheduler.ts";
import { createStore } from "./runs/store.ts";
import { createServices } from "./tools/services.ts";

async function main(config: Config) {
  const fixture: unknown = JSON.parse(await readFile(new URL("../fixtures/dfdv-report.json", import.meta.url), "utf8"));
  if (!isReport(fixture) || fixture.company.id !== "dfdv" || fixture.run.trigger !== "fixture") {
    throw new Error("The bundled DFDV report is invalid.");
  }
  const services = createServices(config);
  const directory = createDirectory(config, services);
  const store = await createStore(fixture, config.reportStoreDir);
  const model = config.llmApiKey ? new ResponsesApiModel(config) : undefined;
  const runner = createRunner({ config, directory, store, services, model });
  const shutdown = new AbortController();
  const server = createServer(createHandler({
    directory, store, runner, market: createMarket(directory, services),
    adminToken: config.agentAdminToken, signal: shutdown.signal, staticDir: config.staticDir,
  }));
  let stopSchedule = () => {};
  server.on("error", () => {
    stopSchedule();
    process.stderr.write("Census backend could not start the HTTP listener. Check HOST and PORT.\n");
    process.exitCode = 1;
  });
  server.listen(config.port, config.host, () => {
    process.stdout.write("Census backend is listening on port " + config.port + ".\n");
    stopSchedule = startScheduler(config, directory, runner);
  });
  const close = () => {
    stopSchedule();
    shutdown.abort();
    server.close();
  };
  process.once("SIGTERM", close);
  process.once("SIGINT", close);
}

let config: Config | undefined;
try {
  config = parseConfig(process.env);
} catch (error) {
  const message = error instanceof Error ? error.message : "Invalid backend configuration.";
  process.stderr.write(message + "\n");
  process.exitCode = 1;
}
if (config) {
  main(config).catch(() => {
    process.stderr.write("Census backend could not load the report fixture or report store.\n");
    process.exitCode = 1;
  });
}
