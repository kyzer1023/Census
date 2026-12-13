import { writeFile } from "node:fs/promises";
import { createDirectory } from "../src/companies/directory.ts";
import { parseConfig } from "../src/config.ts";
import { createMarket } from "../src/report/market.ts";
import { createServices } from "../src/tools/services.ts";

const config = parseConfig(process.env);
const services = createServices(config);
const snapshot = await createMarket(createDirectory(config, services), services)();
if (!snapshot?.summary.datasetCompanyCount) throw Error("No history to capture.");
console.log(snapshot.summary.treasuryCount, "companies,", snapshot.summary.datasetCompanyCount, "histories,",
  snapshot.changes.length, "changes,", snapshot.summary.mnavCount, "mNAV values");
await writeFile(new URL("../fixtures/recorded/market.json", import.meta.url), JSON.stringify(snapshot) + "\n");
