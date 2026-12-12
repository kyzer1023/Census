import { mkdir, writeFile } from "node:fs/promises";
import { secretDetector } from "../src/agent/secrets.ts";
import { parseConfig } from "../src/config.ts";
import { dfdvFilings } from "../src/companies/profiles.ts";
import { createServices } from "../src/tools/services.ts";
import { isRecord } from "../src/tools/live.ts";
import { recordedDir, recordingFile } from "./recordings.ts";

async function record() {
  const config = parseConfig({ ...process.env, SEC_USER_AGENT: "Census Research research@example.com" });
  const forbidden = secretDetector(config);
  const snapshots = new Map<string, string>();
  const statuses = new Map<string, number>();
  const services = createServices(config, { timeoutMs: 20_000, fetch: async (input, init) => {
    const filename = recordingFile(String(input), init?.body, config.solanaRpcUrl);
    if (!filename) return new Response(null, { status: 404 });
    const response = await fetch(input, init);
    statuses.set(filename, response.status);
    if (response.ok) {
      const body = await response.clone().text();
      if (filename.endsWith(".html")) {
        if (forbidden(body)) throw new Error("The upstream response contained credentials.");
        snapshots.set(filename, body);
      } else {
        let data: unknown = JSON.parse(body);
        if (filename.startsWith("pool") && isRecord(data)) {
          data = { jsonrpc: data.jsonrpc, id: data.id, result: data.result };
        } else if (filename === "submissions.json" && isRecord(data)) {
          data = { filings: data.filings };
        }
        if (forbidden(data)) throw new Error("The upstream response contained credentials.");
        snapshots.set(filename, JSON.stringify(data) + "\n");
      }
    }
    return response;
  } });

  const [treasury, history, price, pool, earnings, letter, update, documents, entities, companies] = await Promise.all([
    services.gecko.treasury("defi-dev"), services.gecko.history("defi-dev"), services.gecko.price(),
    services.pool(config.stakePoolAddress), services.sec.document(dfdvFilings.earnings),
    services.sec.document(dfdvFilings.letter), services.sec.document(dfdvFilings.update),
    services.sec.documents("1805526/000180552626000166"), services.gecko.entities(), services.gecko.companies(),
  ]);
  for (const [file, status] of [...statuses].sort()) console.log(file, status);
  if ([treasury, history, price, pool, earnings, letter, update, documents, entities, companies]
    .some(result => result.status !== "ok") || (pool.status === "ok" && pool.data.currentEpoch === null)) {
    throw new Error("A live fixture input could not be read.");
  }
  if (treasury.status === "ok") console.log("DFDV SOL and SOL per share", treasury.data.holdings, treasury.data.solPerShare);
  if (history.status === "ok") console.log("DFDV SOL transaction records", history.data.length, history.data[0]);
  if (price.status === "ok") console.log("SOL/USD and quote time", price.data.usd, price.data.quotedAt);
  if (pool.status === "ok") console.log("dfdvSOL mint, epoch, read time, pool SOL, validator count, top validator share",
    pool.data.poolMint, pool.data.lastUpdateEpoch, pool.fetchedAt, pool.data.totalPoolSol,
    pool.data.validatorCount, pool.data.concentration.topValidatorShare);
  for (const file of [earnings, letter, update]) {
    if (file.status === "ok") console.log("EDGAR filing date and text length", file.data.filingDate, file.data.text.length);
  }

  await mkdir(recordedDir, { recursive: true });
  for (const [filename, body] of snapshots) await writeFile(new URL(filename, recordedDir), body);
  await writeFile(new URL("capture.json", recordedDir), JSON.stringify({
    capturedAt: new Date().toISOString(), poolAddress: config.stakePoolAddress,
  }, null, 2) + "\n");
}

record().catch(() => {
  console.error("Census could not record every required source response.");
  process.exitCode = 1;
});
