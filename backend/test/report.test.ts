import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { buildReport } from "../src/report/build.ts";
import { parseConfig } from "../src/config.ts";
import { createLiveSources } from "../src/sources/index.ts";

const now = () => Date.parse("2026-12-10T00:00:00Z");
const sources = createLiveSources(parseConfig({}), {
  fetch: async () => new Response(null, { status: 503 }),
  now,
});

test("the dated inputs produce the MVP's gross per-share comparison", async () => {
  const { historical } = await buildReport(sources, now);
  const [august, september] = historical.snapshots;
  assert.equal(august.asOf, "2026-08-12");
  assert.equal(september.asOf, "2026-09-30");
  assert.equal(august.solAndEquivalents, 2_311_523);
  assert.equal(september.solAndEquivalents, 2_549_137);
  assert.equal(august.adjustedCommonShares, 32_800_000);
  assert.equal(september.adjustedCommonShares, 40_300_000);
  assert.equal(august.grossSolPerAdjustedShare.toFixed(4), "0.0705");
  assert.equal(september.grossSolPerAdjustedShare.toFixed(4), "0.0633");
  assert.equal(historical.changes.solAndEquivalents.absolute, 237_614);
  assert.equal(Math.round(historical.changes.solAndEquivalents.relative * 100), 10);
  assert.equal(Math.round(historical.changes.adjustedCommonShares.relative * 100), 23);
  assert.equal(Math.round(historical.changes.grossSolPerAdjustedShare.relative * 100), -10);
  assert.equal(historical.dfdvReportedNetMetric.relativeChange, 0.228);
  assert.equal(historical.dfdvReportedNetMetric.reportedBy, "DFDV");
});

test("the committed fixture matches the report's filing inputs and source links", async () => {
  const url = new URL("../fixtures/dfdv-report.json", import.meta.url);
  const fixture: unknown = JSON.parse(await readFile(url, "utf8"));
  assert.ok(fixture && typeof fixture === "object");
  assert.ok("historical" in fixture && "company" in fixture && "sources" in fixture);
  const { historical, company, sources: reportSources } = await buildReport(sources, now);
  assert.deepEqual(fixture.historical, historical);
  assert.deepEqual(fixture.company, company);
  assert.deepEqual(fixture.sources, reportSources);
});

test("configuration defaults and failures identify the variable without leaking its value", () => {
  const defaults = parseConfig({});
  assert.equal(defaults.port, 8787);
  assert.equal(defaults.host, "0.0.0.0");
  assert.equal(defaults.coinGeckoApiTier, "demo");
  assert.equal(defaults.coinGeckoApiKey, undefined);
  assert.equal(defaults.solanaRpcUrl, "https://api.mainnet-beta.solana.com/");
  assert.equal(parseConfig({ PORT: "9000", HOST: "::1" }).port, 9000);
  assert.throws(() => parseConfig({ PORT: "65536" }), /PORT must/);
  assert.throws(() => parseConfig({ HOST: "https://localhost" }), /HOST must/);
  assert.throws(() => parseConfig({ COINGECKO_API_TIER: "private" }), /COINGECKO_API_TIER must/);
  assert.throws(() => parseConfig({ COINGECKO_API_KEY: "secret\nvalue" }), {
    message: "COINGECKO_API_KEY must contain only visible ASCII characters.",
  });
  assert.throws(() => parseConfig({ SOLANA_RPC_URL: "ftp://secret.example" }), {
    message: "SOLANA_RPC_URL must be an HTTP or HTTPS URL without userinfo or a fragment.",
  });
  assert.throws(() => parseConfig({ DFDVSOL_STAKE_POOL_ADDRESS: "invalid" }), /DFDVSOL_STAKE_POOL_ADDRESS must/);
});
