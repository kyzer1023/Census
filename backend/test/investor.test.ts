import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ScriptedModel } from "../src/agent/model.ts";
import { runAgent } from "../src/agent/runtime.ts";
import { dfdvProfile } from "../src/companies/profiles.ts";
import { createDirectory } from "../src/companies/directory.ts";
import { parseConfig } from "../src/config.ts";
import { benchmark, closeTime, dates, solPrice, stockPrices } from "../src/report/benchmark.ts";
import { coverage } from "../src/report/coverage.ts";
import { createMarket, activityFrom } from "../src/report/market.ts";
import { createRunner } from "../src/runs/runner.ts";
import { createStore } from "../src/runs/store.ts";
import { balanceSheet } from "../src/tools/balance-sheet.ts";
import { documentText } from "../src/tools/sec.ts";
import { createServices } from "../src/tools/services.ts";
import { replayRecordings } from "../scripts/recordings.ts";

const config = parseConfig({});
const stored = JSON.parse(readFileSync(new URL("../fixtures/dfdv-benchmark.json", import.meta.url), "utf8"));
const letter = documentText(readFileSync(new URL("../fixtures/recorded/letter.html", import.meta.url), "utf8"));

test("the investor benchmark ties both liabilities to the letter and uses unrounded per-share ratios", () => {
  const actual = benchmark(letter, stored.points, stored.retrievedAt);
  assert.deepEqual(actual, stored);
  assert.deepEqual([actual.grossChange, actual.afterChange, actual.issuerChange], ["-10.24%", "-4.07%", "+22.8%"]);
  assert.deepEqual(actual.points.map(p => p.borrowed), ["562000", "487000"]);
  assert.throws(() => benchmark(letter.replace("487,000", "unknown"), stored.points, stored.retrievedAt));
});

test("prices require two regular DFDV sessions and one matching SOL price per close", () => {
  const result = {
    meta: { symbol: "DFDV", instrumentType: "EQUITY", currency: "USD", exchangeTimezoneName: "America/New_York", dataGranularity: "1d" },
    timestamp: dates.map(d => Date.parse(d + "T13:30:00Z") / 1000),
    indicators: { quote: [{ close: [2.869999885559082, 5.369999885559082] }] },
  };
  const chart = (override = {}) => ({ chart: { result: [{ ...result, ...override }] } });
  assert.deepEqual(stockPrices(chart()), ["2.87", "5.37"]);
  assert.throws(() => stockPrices(chart({ timestamp: result.timestamp.slice(1) })));
  assert.throws(() => stockPrices(chart({ events: { splits: { event: {} } } })));
  assert.throws(() => stockPrices(chart({ meta: { ...result.meta, symbol: "OTHER" } })));
  const point = [closeTime(dates[0]), 75.69];
  assert.equal(solPrice({ prices: [point] }, dates[0]), "75.69");
  assert.throws(() => solPrice({ prices: [point, point] }, dates[0]));
  assert.throws(() => solPrice({ prices: [point] }, dates[1]));
  assert.throws(() => solPrice({ prices: [[point[0] + 1, 75]] }, dates[0]));
  assert.equal(stored.stockChange, "+87.11%");
  assert.equal(stored.solChange, "+54.9%");
});

const period = "2026-09-30";
const url = "https://www.sec.gov/Archives/edgar/data/123/000000012326000012/sample.htm";
const rows = ["September 30, 2026 December 31, 2025", "Assets", "Cash $ 10 $ 5",
  "Restricted digital assets 75 20", "Total assets $ 300 $ 500"];
const doc = (table: string[], caption = "Consolidated balance sheets (in thousands)") => ({
  documentId: "doc", url, cik: "123", accession: "0000000123-26-000012", title: "Balance sheet", filingDate: "2026-11-01",
  text: caption + " " + table.join(" "), tables: [table],
});

test("SEC column reader respects scale, split headers, duplicate rows and missing or conflicting dates", () => {
  assert.deepEqual(balanceSheet(doc(rows), period).map(r => r.value), ["10000", "75000", "300000"]);
  const split = ["September 30, December 31,", "2026 2025", ...rows.slice(1)];
  assert.equal(balanceSheet(doc(split, "Balance sheets"), period)[0].value, "10");
  assert.deepEqual(balanceSheet(doc(rows), "2025-12-31"), []);
  assert.deepEqual(balanceSheet(doc(rows.slice(1)), period), []);
  assert.deepEqual(balanceSheet(doc(rows, "Balance sheets (CAD in thousands)"), period), []);
  assert.deepEqual(balanceSheet(doc([rows[0] + " March 1, 2025", ...rows.slice(1)]), period), []);
  assert.ok(!balanceSheet(doc([...rows, "Cash $ 7 $ 4"]), period).some(r => r.label === "Cash"));
  assert.ok(!balanceSheet(doc([...rows, "Loans — 14", "Issued shares 450 80"]), period)
    .some(r => ["Loans", "Issued shares"].includes(r.label)));
});

const company = { id: "fixture-us", name: "Test issuer", ticker: "TEST", secCik: "123" };
function issuerServices() {
  return createServices(config, { fetch: async input => {
    if (String(input).includes("submissions")) return Response.json({ filings: { recent: {
      accessionNumber: ["0000000123-26-000012"], filingDate: ["2026-11-01"], reportDate: [period],
      form: ["10-Q"], primaryDocument: ["sample.htm"],
    } } });
    if (String(input) === url) return new Response("<h1>Consolidated Balance Sheets (in thousands)</h1><table>" +
      rows.map(row => "<tr><td>" + row + "</td></tr>").join("") + "</table>");
    return new Response(null, { status: 404 });
  }, now: () => Date.parse("2026-12-01T00:00Z") });
}

test("the model selects a pair, the runtime supplies the exact filing terms and checks the ratio", async () => {
  const services = issuerServices();
  const compare = (numerator: string, denominator: string) => new ScriptedModel(() => [
    { name: "submit_report", arguments: { comparisons: [{ numerator, denominator }], insights: [] } },
  ]);
  const run = (model: ScriptedModel) => runAgent({ config, services, model, profile: { company }, prepare: true, trigger: "on_demand" });
  const result = await run(compare("f2", "f3"));
  assert.equal(result.status, "completed");
  assert.ok(coverage(result.report).sufficient);
  const finding = result.report.insights[0];
  assert.equal(finding.claim, "TEST reported “Restricted digital assets” of $75,000 on 2026-09-30, equivalent to 25% of “Total assets” ($300,000).");
  assert.equal(result.report.sources[0].url, url);
  assert.ok(finding.checks.every(c => c.outcome === "pass"));
  assert.equal((await run(compare("f1", "f1"))).status, "failed");
  assert.equal((await run(compare("f2", "f99"))).status, "failed");
});

test("a weaker research batch never displaces an accepted company report", async () => {
  const services = issuerServices();
  const store = await createStore(null);
  const model = new ScriptedModel(() => [{ name: "submit_report", arguments: {
    comparisons: [{ numerator: "f1", denominator: "f3" }], insights: [],
  } }]);
  model.identity.model = "gpt-6-luna";
  const directory = createDirectory(config, services);
  for (const accepted of [true, false]) {
    const runner = createRunner({ config, model, directory, services, store, acceptReport: () => accepted });
    const run = runner.start({ company }, "on_demand");
    assert.equal(run.status, "accepted");
    const response = await run.finished;
    assert.equal(response.lastRunStatus, accepted ? "completed" : "failed");
    assert.ok(response.report);
    assert.ok(coverage(response.report).sufficient);
  }
});

test("the live market reader shares calls, shows partial coverage and never converts a missing history to a quiet company", async () => {
  let calls = 0;
  const replay = replayRecordings(config.solanaRpcUrl);
  const services = createServices(config, { fetch: async (url, options) => {
    if (String(url).includes("/defi-dev/transaction_history")) calls++;
    return replay(url, options);
  }, now: () => Date.parse("2026-12-10T20:00Z") });
  const market = createMarket(createDirectory(config, services), services);
  const [a, b] = await Promise.all([market(), market()]);
  assert.ok(a && a === b);
  assert.equal(calls, 1);
  assert.equal(a.summary.treasuryCount, 24);
  assert.equal(a.summary.datasetCompanyCount, 1);
  assert.equal(a.summary.quiet.quietCount, 0);
  assert.equal(a.summary.listing["fwdi-us"].lastChange, null);
  assert.equal(a.companies[0].history.at(-1)?.value, 2600948);
  assert.equal(a.companies[0].mnav, 0.88);
  assert.equal(a.companies[0].estimate?.solUsd, 59.26);
  const changes = activityFrom(a, "2026-11-02").changes;
  assert.equal(changes.length, 1);
  assert.equal(changes[0].delta, 5336);
  assert.match(changes[0].sourceUrl!, /^https:/);
  assert.equal(activityFrom(a, "2026-11-03").changes.length, 0);
});

test("historical hints require successful SEC reads and never supply unsupported balances", async () => {
  const replay = replayRecordings(config.solanaRpcUrl);
  const model = new ScriptedModel(() => [{ name: "submit_report", arguments: { insights: [] } }]);
  for (const outage of [false, true]) {
    const services = createServices(config, { fetch: (input, init) => outage && String(input).includes("sec.gov")
      ? Promise.resolve(new Response(null, { status: 503 })) : replay(input, init),
      now: () => Date.parse("2026-12-10T19:34Z") });
    const result = await runAgent({ config, services, profile: dfdvProfile(config), model, trigger: "on_demand", prepare: true });
    assert.equal(result.status, "completed");
    const gross = result.report.insights.find(i => i.measure === "gross_sol_per_adjusted_share");
    if (outage) {
      assert.equal(gross, undefined);
      assert.ok(result.report.unavailableTools.some(item => item.tool === "sec_filing"));
    } else {
      assert.match(gross!.claim, /fell 10\.24%/);
      assert.equal(Object.values(result.report.figures).filter(f => f.verification.status === "verified").length, 5);
    }
  }
});
