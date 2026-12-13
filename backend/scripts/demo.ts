import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import type { MarketSnapshot } from "../src/report/market.ts";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createHandler } from "../src/app.ts";
import { createDirectory } from "../src/companies/directory.ts";
import { parseConfig } from "../src/config.ts";
import { createRunner } from "../src/runs/runner.ts";
import { createStore } from "../src/runs/store.ts";
import { createServices } from "../src/tools/services.ts";
import { generateFixture } from "./fixture.ts";
import { replayRecordings } from "./recordings.ts";

// Use the normal report and API paths with a scripted model and captured inputs.
// Keep provider credentials, saved reports and the scheduler out of the demo.
const config = parseConfig({ PORT: process.env.PORT, HOST: "127.0.0.1" });
const fetch = replayRecordings(config.solanaRpcUrl);
const report = await generateFixture(fetch, { includeProviderObservation: true });
const services = createServices(config, { fetch, now: () => Date.parse(report.generatedAt) });
const directory = createDirectory(config, services);
const store = await createStore(report);
const runner = createRunner({ config, directory, store, services });

const mobile = new URL("../../mobile/", import.meta.url);
const expo = createRequire(new URL("package.json", mobile)).resolve("expo/bin/cli");
const staticDir = fileURLToPath(new URL(".expo/demo/", mobile));
execFileSync(process.execPath, [expo, "export", "--platform", "web", "--output-dir", staticDir], {
  cwd: mobile, stdio: "inherit",
  env: { ...process.env, EXPO_NO_DOTENV: "1", EXPO_NO_TELEMETRY: "1", EXPO_OFFLINE: "1",
    EXPO_PUBLIC_API_URL: "", EXPO_PUBLIC_DEMO: "1" },
});

const snapshot: MarketSnapshot = JSON.parse(readFileSync(new URL("../fixtures/recorded/market.json", import.meta.url), "utf8"));
const server = createServer(createHandler({ directory, store, runner, staticDir, market: async () => snapshot }));
server.listen(config.port, config.host, () => {
  console.log(`Census demo at http://${config.host}:${config.port} (recorded sources)`);
});
