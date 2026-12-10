import { mkdir, writeFile } from "node:fs/promises";
import { parseConfig } from "../src/config.ts";
import { buildReport } from "../src/report/build.ts";
import { createLiveSources } from "../src/sources/index.ts";

const fixtures = new URL("../fixtures/", import.meta.url);
const report = await buildReport(createLiveSources(parseConfig(process.env)));
await mkdir(fixtures, { recursive: true });
await writeFile(new URL("dfdv-report.json", fixtures), JSON.stringify(report, null, 2) + "\n");
process.stdout.write(
  `Wrote fixtures/dfdv-report.json (SOL price: ${report.live.solPrice.status}, stake pool: ${report.live.stakePool.status}).\n`,
);
