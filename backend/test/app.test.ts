import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { createServer, request } from "node:http";
import type { RequestListener } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { createHandler } from "../src/app.ts";
import type { MarketSnapshot } from "../src/report/market.ts";
import { parseConfig } from "../src/config.ts";
import { readFile } from "node:fs/promises";
import { ScriptedModel } from "../src/agent/model.ts";
import type { AgentModel } from "../src/agent/model.ts";
import { createDirectory } from "../src/companies/directory.ts";
import type { CompanyListItem, CompanyReportResponse, Figure, Insight, SourceLink } from "../src/report/types.ts";
import { isReport } from "../src/report/validate.ts";
import { createStore } from "../src/runs/store.ts";
import { createRunner } from "../src/runs/runner.ts";
import { replayRecordings } from "../scripts/recordings.ts";
import { benchmarkModel } from "../scripts/fixture.ts";
import { createServices } from "../src/tools/services.ts";

async function listen(t: TestContext, handler: RequestListener) {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return { port: address.port, url: `http://127.0.0.1:${address.port}` };
}

function rawStatus(port: number, path: string) {
  return new Promise<number | undefined>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path }, (response) => {
      response.resume();
      response.on("end", () => resolve(response.statusCode));
    });
    req.on("error", reject);
    req.end();
  });
}

async function readFixture() {
  const data: unknown = JSON.parse(await readFile(new URL("../fixtures/dfdv-report.json", import.meta.url), "utf8"));
  assert.ok(isReport(data));
  return data;
}
const fixture = await readFixture();
const body = async <T>(response: Response) => await response.json() as T;
type DirectoryJson = { agentConfigured: boolean; companies: CompanyListItem[] };
type FeedJson = { items: ({
  company: { id: string }; reportId: string; insight: Insight; figures: Record<string, Figure>; sources: SourceLink[];
} & Pick<CompanyReportResponse, "lastRunStatus" | "lastRunError" | "unavailableTools">)[] };
const config = parseConfig({});
async function dependencies(fetch: typeof globalThis.fetch, model?: AgentModel) {
  const services = createServices(config, { fetch, now: () => Date.parse(fixture.generatedAt) });
  const directory = createDirectory(config, services);
  const store = await createStore(fixture);
  const runner = createRunner({ config, directory, store, services, model });
  return { store, directory, runner };
}

test("serves the export's files, route fallbacks, and 404 page within the static directory", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "census-static-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const staticDir = join(root, "site");
  const privateDir = join(root, "private");
  await Promise.all([
    mkdir(join(staticDir, "guide"), { recursive: true }),
    mkdir(join(staticDir, "company"), { recursive: true }),
    mkdir(join(staticDir, "evidence"), { recursive: true }),
    mkdir(join(staticDir, "api"), { recursive: true }),
    mkdir(privateDir),
  ]);
  await Promise.all([
    writeFile(join(staticDir, "index.html"), "<h1>Home</h1>"),
    writeFile(join(staticDir, "about.html"), "<h1>About</h1>"),
    writeFile(join(staticDir, "route.html"), "<h1>Route</h1>"),
    writeFile(join(staticDir, "guide", "index.html"), "<h1>Guide</h1>"),
    writeFile(join(staticDir, "company", "[id].html"), "<h1>Company</h1>"),
    writeFile(join(staticDir, "evidence", "[id].html"), "<h1>Evidence</h1>"),
    writeFile(join(staticDir, "+not-found.html"), "<h1>Missing</h1>"),
    writeFile(join(staticDir, "style.css"), "body { color: black; }"),
    writeFile(join(staticDir, "health.html"), "<h1>Static health</h1>"),
    writeFile(join(staticDir, "api", "other.html"), "<h1>Static API</h1>"),
    writeFile(join(privateDir, "hidden.txt"), "private"),
  ]);
  await symlink(privateDir, join(staticDir, "linked"), "junction");
  const deps = await dependencies(async () => new Response(null, { status: 503 }));
  const { port, url } = await listen(t, createHandler({ ...deps, staticDir }));

  for (const [path, body] of [
    ["/", "<h1>Home</h1>"],
    ["/about?from=test", "<h1>About</h1>"],
    ["/route/", "<h1>Route</h1>"],
    ["/guide/", "<h1>Guide</h1>"],
    ["/company/fwdi-us/", "<h1>Company</h1>"],
    ["/evidence/dfdv?insight=insight-1", "<h1>Evidence</h1>"],
  ]) {
    const response = await fetch(url + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8");
    assert.equal(await response.text(), body);
  }
  for (const path of ["/company/missing.js", "/evidence/dfdv/other", "/api/companies/dfdv"]) {
    assert.equal((await fetch(url + path)).status, 404);
  }
  const css = await fetch(url + "/style.css");
  assert.equal(css.headers.get("content-type"), "text/css; charset=utf-8");
  assert.equal(await css.text(), "body { color: black; }");
  const head = await fetch(url + "/about", { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-length"), "14");
  assert.equal(await head.text(), "");
  for (const path of ["/missing", "/linked/hidden.txt"]) {
    const response = await fetch(url + path);
    assert.equal(response.status, 404);
    assert.equal(await response.text(), "<h1>Missing</h1>");
  }
  assert.deepEqual(await (await fetch(url + "/health")).json(), { status: "ok" });
  assert.deepEqual(await (await fetch(url + "/api/other")).json(), { error: "Not found" });
  for (const path of ["/../private/hidden.txt", "/%2e%2e/private/hidden.txt", "/..%5cprivate/hidden.txt"]) {
    assert.equal(await rawStatus(port, path), 400);
  }
});

test("read-only routes support GET, HEAD and preflight and show the fixture without an agent", async (t) => {
  let requests = 0;
  const replay = replayRecordings(config.solanaRpcUrl);
  const deps = await dependencies((input, options) => {
    requests++;
    return replay(input, options);
  });
  const { url } = await listen(t, createHandler({ ...deps, now: () => Date.parse(fixture.generatedAt) }));
  const health = await fetch(url + "/health");
  assert.deepEqual(await health.json(), { status: "ok" });
  const report = await body<CompanyReportResponse>(await fetch(url + "/api/reports/dfdv"));
  assert.equal(report.usingFixture, true);
  assert.equal(report.lastRunStatus, "never_run");
  assert.equal(report.lastRunAt, null);
  assert.equal(report.report?.reportId, fixture.reportId);
  assert.deepEqual(report.report?.figures, fixture.figures);
  assert.deepEqual(await (await fetch(url + "/api/companies/dfdv/report")).json(), report);
  assert.equal(requests, 0);

  const list = await body<DirectoryJson>(await fetch(url + "/api/companies"));
  assert.equal(list.agentConfigured, false);
  assert.equal(list.companies[0].company.id, "dfdv");
  assert.ok(list.companies[0].holdings);
  assert.equal(list.companies[0].holdings.status, "reported");
  assert.equal(list.companies[0].holdings.value, "2600948");
  assert.equal(list.companies[0].insightCount, 4);
  assert.equal(list.companies.length, 24);
  assert.equal(list.companies.find(entry => entry.company.id === "upxi-us")?.company.coingeckoEntityId, "upexi");
  const upexi = list.companies.find(entry => entry.company.id === "upxi-us")?.holdings;
  assert.ok(upexi?.fetchedAt);
  assert.equal(upexi.measuredAt, null);
  assert.equal(upexi.freshness, "unavailable");
  const numeric = list.companies.find(entry => entry.company.ticker === "3664");
  assert.equal(numeric?.company.listingSymbol, "3664.T");
  assert.equal(numeric?.company.listingMarket, "T");
  assert.equal(list.companies.find(entry => entry.company.id === "hsdt-us")?.company.coingeckoEntityId, "solana-company");
  const next = list.companies[1];
  assert.ok(next);
  const unstarted = await body<CompanyReportResponse>(await fetch(url + "/api/companies/" + next.company.id + "/report"));
  assert.equal(unstarted.report, null);
  assert.equal(unstarted.lastRunStatus, "never_run");

  const feed = await body<FeedJson>(await fetch(url + "/api/insights"));
  assert.equal(feed.items[0].company.id, "dfdv");
  assert.equal(feed.items.length, 4);
  for (const id of feed.items[0].insight.figureIds) assert.deepEqual(feed.items[0].figures[id], fixture.figures[id]);

  for (const path of ["/health", "/api/companies", "/api/companies/dfdv/report", "/api/reports/dfdv", "/api/insights"]) {
    const head = await fetch(url + path, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
    assert.equal(head.headers.get("access-control-allow-origin"), "*");
    const preflight = await fetch(url + path, { method: "OPTIONS" });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-methods"), "GET, HEAD, OPTIONS");
    assert.equal(preflight.headers.get("access-control-allow-origin"), "*");
    assert.equal((await fetch(url + path, { method: "POST" })).status, 405);
  }
  for (const path of ["/api", "/api/other", "/api/reports/sample", "/api/companies/unknown/report"]) {
    const result = await fetch(url + path);
    assert.equal(result.status, 404);
    assert.equal(result.headers.get("access-control-allow-origin"), "*");
  }
  assert.equal((await fetch(url + "/admin/runs/dfdv", { method: "POST" })).status, 404);
});

test("all report routes recalculate current freshness and leave stored checks frozen", async (t) => {
  let now = Date.parse(fixture.generatedAt);
  const deps = await dependencies(replayRecordings(config.solanaRpcUrl));
  const { url } = await listen(t, createHandler({ ...deps, now: () => now }));
  const reports = async () => {
    const [alias, company, feed] = await Promise.all([
      fetch(url + "/api/reports/dfdv").then(body<CompanyReportResponse>),
      fetch(url + "/api/companies/dfdv/report").then(body<CompanyReportResponse>),
      fetch(url + "/api/insights").then(body<FeedJson>),
    ]);
    return [alias.report!.insights, company.report!.insights, feed.items.map(item => item.insight)];
  };
  const verify = (sets: Insight[][], expected: "pass" | "flag") => {
    for (const insights of sets) {
      assert.deepEqual(insights.map(insight => insight.freshness?.outcome), [undefined, undefined, expected, expected]);
      const [price, onchain] = insights.slice(2);
      assert.equal(price.freshness?.evaluatedAt, new Date(now).toISOString());
      const quote = price.freshness.inputs.find(input => input.sourceKind === "coingecko_price");
      assert.equal(quote?.status, expected === "pass" ? "fresh" : "stale");
      assert.equal(quote?.limitMinutes, 60);
      assert.equal(quote?.ageMinutes, (now - Date.parse("2026-12-10T19:33:49.000Z")) / 60_000);
      assert.equal(onchain.freshness?.inputs[0].status, expected === "pass" ? "fresh" : "stale");
      assert.deepEqual(insights.map(insight => insight.checks), fixture.insights.map(insight => insight.checks));
    }
  };
  const flags = async () => (await body<DirectoryJson>(await fetch(url + "/api/companies"))).companies[0].checkOutcomes.flag;
  verify(await reports(), "pass");
  assert.equal(await flags(), 0);
  now += 61 * 60_000;
  verify(await reports(), "flag");
  assert.equal(await flags(), 2);
  assert.deepEqual(deps.store.response(fixture.company).report, fixture);
  assert.ok(fixture.insights.every(insight => insight.freshness === undefined));
});

test("served freshness marks missing, invalid and future observation times unavailable", async (t) => {
  const report = structuredClone(fixture);
  const pool = report.insights.find(insight => insight.measure === "pool_validator_concentration")!;
  const [missing, invalid, future] = pool.figureIds.map(id => report.figures[id]);
  assert.ok(missing.kind === "input" && invalid.kind === "input" && future.kind === "input");
  Reflect.deleteProperty(missing, "measuredAt");
  invalid.measuredAt = "2026-02-30";
  future.measuredAt = "2026-12-12T00:00:00.000Z";
  const deps = await dependencies(replayRecordings(config.solanaRpcUrl));
  const { url } = await listen(t, createHandler({
    ...deps, store: await createStore(report), now: () => Date.parse(fixture.generatedAt),
  }));
  const served = await fetch(url + "/api/reports/dfdv").then(body<CompanyReportResponse>);
  const freshness = served.report?.insights.find(insight => insight.id === pool.id)?.freshness;
  assert.equal(freshness?.outcome, "unavailable");
  assert.deepEqual(freshness.inputs.map(({ observedAt, ageMinutes, status }) => [observedAt, ageMinutes, status]),
    [[null, null, "unavailable"], ["2026-02-30", null, "unavailable"], [future.measuredAt, null, "unavailable"]]);
});

test("the insights feed includes figures named by checks and the inputs to check calculations", async (t) => {
  const report = structuredClone(fixture);
  const [gross] = report.insights;
  const cross = gross.checks.find(check => check.check === "cross_source");
  assert.ok(cross);
  const [comparison, , shares] = cross.evidence.comparisons;
  const { differenceFigureId: comparisonOnlyId } = comparison;
  const checkOnlyId = shares.otherFigureId;
  assert.ok(comparisonOnlyId && checkOnlyId);
  const implied = report.figures[checkOnlyId];
  assert.equal(implied.kind, "derived");
  const inputOnlyId = implied.inputs[0].figureId;
  cross.figureIds = [checkOnlyId];
  cross.evidence.comparisons = [comparison];
  assert.ok(isReport(report));

  const deps = await dependencies(replayRecordings(config.solanaRpcUrl));
  const { url } = await listen(t, createHandler({ ...deps, store: await createStore(report) }));
  const response = await fetch(url + "/api/insights");
  assert.equal(response.status, 200);
  const feed = await body<FeedJson>(response);
  const evidence = feed.items[0].figures;
  assert.ok(report.sources.length > gross.sourceIds.length);
  for (const item of feed.items) {
    assert.deepEqual(item.sources, report.sources.filter(source => item.insight.sourceIds.includes(source.id)));
  }
  for (const id of [comparisonOnlyId, checkOnlyId, inputOnlyId]) {
    assert.deepEqual(evidence[id], report.figures[id], "missing figure " + id);
  }
});

test("the insights feed exposes tool outages and failed refreshes on the retained report", async (t) => {
  let modelAvailable = true;
  const script = benchmarkModel(config.stakePoolAddress);
  const model: AgentModel = { identity: script.identity, async next(conversation) {
    if (!modelAvailable) throw new Error("Model outage");
    return script.next(conversation);
  } };
  const replay = replayRecordings(config.solanaRpcUrl);
  const deps = await dependencies((input, init) => String(input) === config.solanaRpcUrl
    ? Promise.reject(new TypeError("RPC outage")) : replay(input, init), model);
  const { url } = await listen(t, createHandler(deps));
  const run = async () => {
    const started = await deps.runner.run("dfdv", "on_demand");
    assert.equal(started.status, "accepted");
    return started.finished;
  };
  const readFeed = async () => {
    const response = await fetch(url + "/api/insights");
    assert.equal(response.status, 200);
    const { items } = await body<FeedJson>(response);
    assert.equal(items.length, 3);
    return items[0];
  };
  const completed = await run();
  assert.equal(completed.lastRunStatus, "completed");
  const first = await readFeed();
  assert.equal(first.lastRunStatus, "completed");
  assert.equal(first.lastRunError, null);
  assert.deepEqual(first.unavailableTools, completed.unavailableTools);
  assert.deepEqual(first.unavailableTools.map(({ tool, error }) => [tool, error.code]), [["solana_stake_pool", "network_error"]]);

  modelAvailable = false;
  const failed = await run();
  assert.equal(failed.lastRunStatus, "failed");
  const retained = await readFeed();
  assert.equal(retained.reportId, first.reportId);
  assert.equal(retained.insight.claim, first.insight.claim);
  assert.equal(retained.lastRunStatus, "failed");
  assert.deepEqual(retained.lastRunError, failed.lastRunError);
  assert.equal(retained.lastRunError?.code, "llm_error");
  assert.deepEqual(retained.unavailableTools, []);
});

test("admin trigger requires a token, gives no CORS and locks the company until completion", async (t) => {
  const waiting = Promise.withResolvers<void>();
  const script = new ScriptedModel(i => i === 0 ?
    [{ name: "coingecko_sol_price", arguments: {} }] : [{ name: "submit_report", arguments: { insights: [
      { claim: "The SOL quote was {f1}.", measure: "sol_usd_price", figureIds: ["f1"], period: { kind: "current" } },
    ] } }]);
  const model: AgentModel = { identity: script.identity, next: async (conversation) => {
    await waiting.promise;
    return script.next(conversation);
  } };
  t.after(() => waiting.resolve());
  const deps = await dependencies(replayRecordings(config.solanaRpcUrl), model);
  const { url } = await listen(t, createHandler({ ...deps, adminToken: "admin-private-secret" }));
  assert.equal((await body<DirectoryJson>(await fetch(url + "/api/companies"))).agentConfigured, true);
  const post = (id: string, token = "admin-private-secret") => fetch(url + "/admin/runs/" + id,
    { method: "POST", headers: { authorization: "Bearer " + token, origin: "https://outside.example" } });
  const wrongToken = await post("dfdv", "wrong");
  assert.equal(wrongToken.status, 401);
  assert.equal(wrongToken.headers.get("access-control-allow-origin"), null);
  assert.equal(wrongToken.headers.get("www-authenticate"), "Bearer");
  assert.equal((await post("unknown")).status, 404);
  assert.equal((await fetch(url + "/admin/runs/dfdv", { method: "OPTIONS" })).status, 405);
  assert.equal((await post("dfdv")).status, 202);
  assert.equal((await post("dfdv")).status, 409);
  const running = await body<CompanyReportResponse>(await fetch(url + "/api/reports/dfdv"));
  assert.equal(running.lastRunStatus, "running");
  assert.equal(running.usingFixture, true);
  waiting.resolve();
});

test("a SOL holder keeps its report and route when the CoinGecko entity list recovers", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "census-holder-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixtureTime = Date.parse(fixture.generatedAt);
  let clock = fixtureTime;
  let entitiesOnline = false;
  let holdingsOnline = true;
  const source = "https://www.sec.gov/Archives/edgar/data/123/000000012326000012/sample.htm";
  const passage = "On September 30, 2026 the company held 200 SOL.";
  const script = new ScriptedModel((i, previous) => {
    if (i === 0) return [{ name: "coingecko_treasury", arguments: { entityId: "new-treasury" } }];
    if (i === 1) return [{ name: "sec_fetch_document", arguments: { url: source } }];
    if (i === 2) return [{ name: "sec_extract_figure", arguments: {
      documentId: (previous[1] as { data: { documentId: string } }).data.documentId, label: "SOL holdings",
      measure: "sol_holdings", unit: "SOL", value: "200", asOf: "2026-09-30", passage,
    } }];
    return [{ name: "submit_report", arguments: { insights: [
      { claim: "The company held {f1}.", measure: "sol_holdings", figureIds: ["f1"], period: { kind: "current" } },
    ] } }];
  });
  const services = createServices(config, { now: () => clock, fetch: async input => {
    const { pathname } = new URL(String(input));
    switch (pathname) {
      case "/api/v3/entities/list":
        return entitiesOnline ? Response.json([{ id: "new-treasury", symbol: "NEW.V" }])
          : new Response(null, { status: 503 });
      case "/api/v3/companies/public_treasury/solana":
        return holdingsOnline ? Response.json({ companies: [{ name: "New Treasury", symbol: "NEW.V", total_holdings: 200 }] })
          : new Response(null, { status: 503 });
      case "/files/company_tickers.json":
        return Response.json({ 0: { cik_str: 123, ticker: "NEW", title: "New Treasury" } });
      case new URL(source).pathname: return new Response(passage);
      case "/submissions/CIK0000000123.json": return new Response(null, { status: 503 });
      default:
        assert.fail("Unexpected upstream route " + pathname);
    }
  } });
  const directory = createDirectory(config, services);
  const store = await createStore(fixture, root);
  const runner = createRunner({ config, directory, store, services, model: script });
  const { url } = await listen(t, createHandler({ directory, store, runner }));
  const listings = await body<DirectoryJson>(await fetch(url + "/api/companies"));
  const holder = listings.companies.find(entry => entry.company.ticker === "NEW");
  assert.ok(holder);
  assert.equal(holder.company.coingeckoEntityId, undefined);
  assert.equal(holder.holdings?.value, "200");
  const reportUrl = url + "/api/companies/" + holder.company.id + "/report";
  assert.deepEqual((await body<CompanyReportResponse>(await fetch(reportUrl))).company, holder.company);
  const run = await runner.run(holder.company.id, "on_demand");
  assert.equal(run.status, "accepted");
  const result = await run.finished;
  assert.equal(result.lastRunStatus, "completed");
  assert.deepEqual(result.unavailableTools, []);
  assert.deepEqual(result.report?.toolCalls.map(call => [call.function, call.status]),
    [["coingecko_treasury", "invalid"], ["sec_fetch_document", "ok"], ["sec_extract_figure", "ok"]]);
  assert.equal((await body<CompanyReportResponse>(await fetch(reportUrl))).lastRunStatus, "completed");

  entitiesOnline = true;
  clock += 16_000;
  const reopened = await createStore(fixture, root);
  const recovered = await listen(t, createHandler({ directory, store: reopened, runner }));
  const after = await body<DirectoryJson>(await fetch(recovered.url + "/api/companies"));
  const matches = after.companies.filter(entry => entry.company.ticker === "NEW");
  assert.deepEqual(matches.map(entry => [entry.company.id, entry.company.coingeckoEntityId, entry.lastRunStatus]),
    [[holder.company.id, "new-treasury", "completed"]]);
  assert.equal(holder.company.id, "new-v");
  const report = await body<CompanyReportResponse>(await fetch(recovered.url + "/api/companies/new-v/report"));
  assert.equal(report.company.coingeckoEntityId, "new-treasury");
  assert.equal(report.report?.reportId, result.report?.reportId);

  holdingsOnline = false;
  clock += 300_000;
  const cached = await body<DirectoryJson>(await fetch(recovered.url + "/api/companies"));
  assert.deepEqual(cached.companies, after.companies);
});

test("configured admin endpoint returns 503 when the model key is absent", async (t) => {
  const { url } = await listen(t, createHandler({
    ...await dependencies(async () => new Response(null, { status: 503 })), adminToken: "private-admin",
  }));
  const post = await fetch(url + "/admin/runs/dfdv", { method: "POST", headers: { authorization: "Bearer private-admin" } });
  assert.equal(post.status, 503);
  assert.equal(post.headers.get("access-control-allow-origin"), null);
  assert.doesNotMatch(await post.text(), /private-admin/);
});

test("unexpected API failures return generic JSON", async (t) => {
  const deps = await dependencies(async () => new Response(null, { status: 503 }));
  deps.directory.list = async () => { throw new Error("private upstream error text"); };
  const { url } = await listen(t, createHandler(deps));
  const response = await fetch(url + "/api/companies");
  assert.equal(response.status, 500);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual(await response.json(), { error: "Internal server error" });
});

test("market endpoints filter on record dates and never substitute a fixture on failure", async t => {
  const deps = await dependencies(replayRecordings(config.solanaRpcUrl));
  const snapshot: MarketSnapshot = JSON.parse(await readFile(new URL("../fixtures/recorded/market.json", import.meta.url), "utf8"));
  let available = true;
  const server = await listen(t, createHandler({ ...deps, market: async () => available ? snapshot : null }));
  const get = (path: string) => fetch(server.url + "/api/" + path);
  const summary = await get("summary?coin=SOL");
  assert.equal(summary.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual(await summary.json(), snapshot.summary);
  const since = snapshot.changes[0].date;
  const activity = await body<{changes: MarketSnapshot["changes"]}>(await get("changes?coin=SOL&since=" + since));
  assert.deepEqual(activity.changes, snapshot.changes.filter(c => c.date >= since));
  assert.deepEqual(await (await get("companies/dfdv")).json(), snapshot.companies.find(c => c.id === "dfdv"));
  assert.equal((await get("companies/unknown")).status, 404);
  assert.equal((await get("changes?since=2026-02-30")).status, 400);
  assert.equal((await get("summary?coin=BTC")).status, 400);
  assert.equal((await fetch(server.url + "/api/summary", { method: "HEAD" })).status, 200);
  available = false;
  assert.equal((await get("summary")).status, 503);
  assert.equal((await get("companies/dfdv/report")).status, 200);
});
