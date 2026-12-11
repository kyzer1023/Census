import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { generateFixture } from "../scripts/fixture.ts";
import { replayRecordings } from "../scripts/recordings.ts";
import { ScriptedModel } from "../src/agent/model.ts";
import { runAgent } from "../src/agent/runtime.ts";
import { parseConfig } from "../src/config.ts";
import { isReport } from "../src/report/validate.ts";
import { createServices } from "../src/tools/services.ts";
import type { CompanyProfile } from "../src/companies/profiles.ts";

const fixtureFile = new URL("../fixtures/dfdv-report.json", import.meta.url);
const config = parseConfig({});
const replay = replayRecordings(config.solanaRpcUrl);
const stored = JSON.parse(await readFile(fixtureFile, "utf8"));

test("the recorded sources reproduce the DFDV benchmark through the agent runtime", async () => {
  const report = await generateFixture();
  assert.equal(isReport(stored), true);
  assert.deepEqual(JSON.parse(JSON.stringify(report)), stored);
  assert.equal(report.insights.length, 4);
  assert.deepEqual(report.droppedInsights, []);
  assert.deepEqual(report.unavailableTools, []);
  const [gross, net, dollars, pool] = report.insights;
  const figures = gross.figureIds.map(id => report.figures[id]);
  assert.deepEqual(figures.slice(0, 4).map(figure => figure.value), ["2311523", "2549137", "32800000", "40300000"]);
  assert.deepEqual(figures.slice(4).map(figure => figure.display), ["0.0705", "0.0633", "-10.24%"]);
  const cross = gross.checks.find(check => check.check === "cross_source");
  assert.equal(cross?.outcome, "pass");
  const [august, september, augustShares, septemberShares] = cross.evidence.comparisons;
  assert.equal(august?.basis, "exact_date");
  assert.equal(august.match, "exact");
  assert.equal(august.outcome, "pass");
  assert.equal(report.figures[august.differenceFigureId!].display, "0%");
  assert.match(august.disclosureUrl ?? "", /^https:\/\//);
  assert.deepEqual([september.outcome, september.basis, september.otherDate, september.gapDays, september.reason],
    ["unavailable", "carried_forward", "2026-09-28", 2, "earlier_record_only"]);
  assert.equal(september.differenceFigureId, undefined);
  assert.deepEqual([augustShares, septemberShares].map(row => [
    row.outcome, row.basis, row.reason, report.figures[row.otherFigureId!].measure,
  ]), Array.from({ length: 2 }, () => ["unavailable", "none", "unknown_denominator", "implied_share_count"]));
  assert.match(cross.summary, /SOL holdings \(2026-09-30\).*earlier balance/);
  assert.match(cross.summary, /Adjusted common shares \(2026-09-30\).*denominator/);
  assert.equal(net.reportedBy, "DFDV");
  assert.equal(net.measure, "net_sol_per_share_constant_price");
  assert.match(net.claim, /rose 22.8%/);
  const reportNet = report.figures[net.figureIds[0]];
  assert.ok(reportNet.kind === "input" && reportNet.source.passage?.includes("$117.99"));
  assert.match(dollars.claim, /CoinGecko/);
  const dollarsCross = dollars.checks.find(check => check.check === "cross_source");
  assert.equal(dollarsCross?.outcome, "unavailable");
  const [december] = dollarsCross.evidence.comparisons;
  assert.deepEqual([december.filingDate, december.otherDate, december.gapDays, december.reason, december.differenceFigureId],
    ["2026-12-04", "2026-11-02", 32, "earlier_record_only", undefined]);
  assert.match(pool.claim, /100%/);
  assert.equal(pool.checks.find(check => check.check === "pool_identity")?.outcome, "pass");
  assert.ok(Object.values(report.figures).every(figure => figure.verification.status === "unverified"));
  const withoutProvenance = structuredClone(stored);
  delete withoutProvenance.figures[gross.figureIds[0]];
  assert.equal(isReport(withoutProvenance), false);
});

test("a CoinGecko treasury outage keeps the DFDV filing insights and reports the unavailable comparison", async () => {
  const report = await generateFixture(async (input, init) => String(input).includes("/public_treasury/defi-dev")
    ? new Response("rate limited", { status: 429 }) : replay(input, init));
  const gross = report.insights.find(insight => insight.measure === "gross_sol_per_adjusted_share");
  assert.equal(gross?.checks.find(check => check.check === "cross_source")?.outcome, "unavailable");
  assert.deepEqual(report.unavailableTools.map(item => [item.tool, item.error.code]), [["coingecko_treasury", "rate_limited"]]);
  assert.equal(report.insights.length, 4);
});

test("filing insights report missing provider records without reporting an outage", async () => {
  const report = await generateFixture((input, init) => String(input).endsWith("/transaction_history")
    ? Promise.resolve(Response.json({ transactions: [] })) : replay(input, init));
  assert.equal(report.insights.length, 4);
  const cross = report.insights[0].checks.find(check => check.check === "cross_source");
  assert.equal(cross?.outcome, "unavailable");
  assert.deepEqual(cross.evidence.comparisons.map(row => row.reason), Array(4).fill("no_record"));
  assert.deepEqual(report.unavailableTools, []);
});

test("conflicting same-date balances are unavailable even if one matches the filing", async () => {
  const report = await generateFixture(async (input, init) => {
    const response = await replay(input, init);
    if (!String(input).endsWith("/transaction_history")) return response;
    const payload = await response.json() as { transactions: Record<string, unknown>[] };
    const row = payload.transactions.find(row => row.holding_balance === 2311523)!;
    payload.transactions.push({ ...row, holding_balance: 2311524 });
    return Response.json(payload);
  });
  const cross = report.insights[0].checks.find(check => check.check === "cross_source");
  assert.equal(cross?.outcome, "unavailable");
  assert.deepEqual(cross.evidence.comparisons[0], {
    filingFigureId: "f1", filingDate: "2026-08-12", otherDate: "2026-08-12", basis: "none",
    outcome: "unavailable", reason: "conflicting_records",
  });
  assert.deepEqual(report.unavailableTools, []);
});

test("a Solana RPC outage drops only the pool insight and reports the RPC tool", async () => {
  const report = await generateFixture(async (input, init) => String(input) === config.solanaRpcUrl
    ? new Response("unavailable", { status: 503 }) : replay(input, init));
  assert.equal(report.insights.length, 3);
  assert.deepEqual(report.droppedInsights.map(item => item.reason), ["tool_unavailable"]);
  assert.deepEqual(report.unavailableTools.map(item => item.tool), ["solana_stake_pool"]);
});

test("a valid stake pool with a different mint fails identity without being a tool outage", async () => {
  const report = await generateFixture(async (input, init) => {
    const response = await replay(input, init);
    if (String(input) !== config.solanaRpcUrl) return response;
    const rpc = await response.json() as { result: { value: { data: string[] } | { data: string[] }[] } };
    const account = Array.isArray(rpc.result.value) ? rpc.result.value[0] : rpc.result.value;
    const data = Buffer.from(account.data[0], "base64");
    data.fill(1, 162, 194);
    account.data[0] = data.toString("base64");
    return Response.json(rpc);
  });
  assert.deepEqual(report.unavailableTools, []);
  assert.equal(report.insights.length, 3);
  const rejected = report.droppedInsights[0];
  assert.equal(rejected.reason, "check_failed");
  const check = rejected.checks?.find(row => row.check === "pool_identity");
  assert.equal(check?.outcome, "fail");
  assert.ok(check && check.evidence.accounts[0].mint !== check.evidence.accounts[0].expectedMint);
});

const other: CompanyProfile = {
  company: { id: "sample", name: "Sample Treasury", ticker: "SAMPLE", coingeckoEntityId: "sample" },
};
const source = "https://www.sec.gov/Archives/edgar/data/123/000000012326000012/sample.htm";
const asOf = "2026-09-30";
const passage = "As of September 30, 2026, the company held 200 SOL and had 80 adjusted common shares outstanding.";
const sharePassage = "As of October 1, 2026, the company disclosed 82 adjusted common shares.";
const now = Date.parse("2026-12-10T10:00:00Z");

function otherFetch(balance = 200): typeof fetch {
  return async (input) => {
    const url = String(input);
    if (url.includes("company_tickers")) return Response.json({ 0: { cik_str: 123, ticker: "SAMPLE" } });
    if (url.includes("/submissions/")) return Response.json({ filings: { recent: {
      accessionNumber: ["0000000123-26-000012"], filingDate: ["2026-11-12"], reportDate: [asOf],
      form: ["8-K"], primaryDocument: ["sample.htm"],
    } } });
    if (url.includes("index.json")) return Response.json({ directory: { item: [{ name: "sample.htm" }] } });
    if (url === source) return new Response("<title>Sample filing</title><p>" + passage + "</p><p>" + sharePassage + "</p>");
    if (url.includes("/transaction_history")) return Response.json({ transactions: [
      { date: Date.parse(asOf), coin_id: "solana", holding_balance: balance },
    ] });
    if (url.endsWith("/public_treasury/sample")) return Response.json({ id: "sample", holdings: [
      { coin_id: "solana", amount: balance, amount_per_share: 2.5 },
    ] });
    return new Response(null, { status: 404 });
  };
}

const action = (name: string, args: object) => ({ name, arguments: args });
function oneCompanyModel(options: { variant?: "holdings" | "compare" | "history"; additionalDrafts?: boolean } = {}) {
  return new ScriptedModel((i, prior) => {
    if (i === 0) return [action("sec_list_filings", { ticker: "SAMPLE", forms: ["8-K"], limit: 1 })];
    if (i === 1) return [action("sec_filing_documents", { cik: "123", accession: "0000000123-26-000012" })];
    if (i === 2) return [action("sec_fetch_document", { url: source })];
    if (i === 3) return [action("sec_find_passages", {
      documentId: (prior[2] as { data: { documentId: string } }).data.documentId, query: "200 SOL", maxResults: 1,
    })];
    const documentId = (prior[2] as { data: { documentId: string } }).data.documentId;
    const extract = (measure: string, unit: string, value: string, cited = passage, measurement = asOf) =>
      action("sec_extract_figure", { documentId, label: measure, measure, unit, value, asOf: measurement, passage: cited });
    if (i === 4) return [
      extract("sol_holdings", "SOL", "200"), extract("adjusted_common_shares", "shares", "80"),
      extract("sol_holdings", "SOL", "201"), extract("sol_holdings", "SOL", "200", "Invented prose"),
      extract("sol_holdings", "SOL", "200", passage, "2026-09-29"),
    ];
    if (i === 9) return [
      action("calculate", { label: "Gross SOL per adjusted share", measure: "gross_sol_per_adjusted_share",
        unit: "SOL_per_share", expression: "sol / shares", inputs: { sol: "f1", shares: "f2" } }),
      options.variant === "history" ? action("coingecko_holdings_history", { entityId: "sample", asOf })
        : action("coingecko_treasury", { entityId: "sample" }),
    ];
    const period = { kind: "historical", dates: [asOf] };
    const make = (claim: string, figureIds: string[], measure = "gross_sol_per_adjusted_share", periodKind = period) =>
      ({ claim, figureIds, measure, period: periodKind });
    const primary = options.variant === "compare"
      ? make("Gross SOL per adjusted share was {f6} and CoinGecko's SOL per share was {f8}.", ["f6", "f8"])
      : options.variant === "history"
        ? make("Gross SOL per adjusted share was {f6} and CoinGecko reported {f7}.", ["f6", "f7"])
        : make("Gross SOL per adjusted share was {f6}.", ["f6"]);
    const extra = options.additionalDrafts ? [
      make("The missing value is {f200}.", ["f6"]),
      make("Gross SOL per share was 12.", ["f6"]),
      make("A statement without evidence.", []),
      make("The filing says {f3}.", ["f3"], "sol_holdings"),
      make("The filing says {f4}.", ["f4"], "sol_holdings"),
      make("The filing says {f5}.", ["f5"], "sol_holdings"),
      make("The filing says {f1}.", ["f1"], "sol_holdings", { kind: "historical", dates: ["2026-10-01"] }),
      { ...primary, verification: { status: "verified", verifiedBy: "Selina" } },
    ] : [];
    return [action("submit_report", { insights: [primary, ...extra] })];
  });
}

test("the same runtime researches a second company and shows implied shares with an unknown basis", async () => {
  const result = await runAgent({ config, profile: other, model: oneCompanyModel({ additionalDrafts: true }),
    services: createServices(config, { fetch: otherFetch(), now: () => now }), trigger: "schedule" });
  assert.equal(result.status, "completed");
  assert.equal(result.report.company.ticker, "SAMPLE");
  assert.equal(result.report.insights[0].claim, "Gross SOL per adjusted share was 2.5.");
  const cross = result.report.insights[0].checks.find(check => check.check === "cross_source");
  assert.equal(cross?.outcome, "pass");
  assert.equal(cross.evidence.comparisons.length, 2);
  const shares = cross.evidence.comparisons[1].otherFigureId;
  assert.ok(shares);
  assert.equal(result.report.figures[shares].value, "80");
  assert.equal(cross.evidence.comparisons[1].reason, "unknown_denominator");
  assert.equal(result.report.toolCalls.find(call => call.figureIds.includes(shares))?.initiator, "runtime");
  assert.equal(result.report.insights[1].checks.find(check => check.check === "staleness")?.outcome, "flag");
  assert.deepEqual(result.report.droppedInsights.map(dropped => dropped.reason), [
    "unbacked_figure", "unbacked_number", "no_figures", "check_failed", "check_failed", "check_failed", "invalid",
  ]);
  assert.deepEqual(result.report.droppedInsights.slice(3, 6).map(dropped =>
    dropped.checks?.find(check => check.check === "source_recomputation")?.outcome), ["fail", "fail", "fail"]);
  assert.equal(result.report.figures.f1.verification.status, "unverified");
  const input = result.report.figures.f1;
  assert.ok(input.kind === "input");
  assert.equal(input.measuredAt, asOf);
  assert.equal(input.publishedAt, "2026-11-12");
});

test("source disagreement and mixed per-share measures remain published with evidence", async () => {
  const result = await runAgent({ config, profile: other, model: oneCompanyModel({ variant: "compare" }),
    services: createServices(config, { fetch: otherFetch(250), now: () => now }), trigger: "schedule" });
  assert.equal(result.status, "completed");
  const insight = result.report.insights[0];
  assert.equal(insight.checks.find(check => check.check === "measure_distinction")?.outcome, "flag");
  const cross = insight.checks.find(check => check.check === "cross_source");
  assert.equal(cross?.outcome, "flag");
  const [comparison] = cross.evidence.comparisons;
  assert.ok(comparison.otherFigureId && comparison.differenceFigureId);
  assert.equal(result.report.figures[comparison.filingFigureId].value, "200");
  assert.equal(result.report.figures[comparison.otherFigureId].value, "250");
  assert.equal(result.report.figures[comparison.differenceFigureId].display, "25%");
});

test("a cross-check outage keeps the insight and its completed disagreement", async () => {
  const upstream = otherFetch(250);
  const result = await runAgent({ config, profile: other, model: oneCompanyModel({ variant: "history" }),
    services: createServices(config, { now: () => now, fetch: (input, init) =>
      String(input).endsWith("/public_treasury/sample") ? Promise.resolve(new Response(null, { status: 503 }))
        : upstream(input, init) }), trigger: "schedule" });
  assert.equal(result.status, "completed");
  const [insight] = result.report.insights;
  assert.equal(result.report.figures[insight.figureIds[1]].value, "250");
  const cross = insight.checks.find(check => check.check === "cross_source");
  assert.equal(cross?.outcome, "flag");
  assert.deepEqual(cross.evidence.comparisons.map(row => row.outcome), ["flag", "unavailable"]);
  assert.equal(cross.evidence.comparisons[1].reason, "tool_outage");
  assert.deepEqual(cross.evidence.unavailableTools, ["coingecko_treasury"]);
  assert.deepEqual(result.report.unavailableTools.map(item => item.tool), ["coingecko_treasury"]);
});

test("a stale quote remains in the report with its measurement time and limit", async () => {
  const staleTime = now - 61 * 60_000;
  const model = new ScriptedModel(i => i === 0 ? [action("coingecko_sol_price", {})] :
    [action("submit_report", { insights: [
      { claim: "The CoinGecko quote was {f1}.", measure: "sol_usd_price", figureIds: ["f1"], period: { kind: "current" } },
    ] })]);
  const result = await runAgent({ config, profile: other, model, trigger: "on_demand",
    services: createServices(config, { now: () => now, fetch: async () => Response.json({
      solana: { usd: 60, last_updated_at: staleTime / 1000 },
    }) }),
  });
  assert.equal(result.status, "completed");
  const check = result.report.insights[0].checks.find(row => row.check === "staleness");
  assert.equal(check?.outcome, "flag");
  assert.deepEqual(check.evidence.inputs, [{
    figureId: "f1", measuredAt: new Date(staleTime).toISOString(), publishedAt: new Date(now).toISOString(),
    limitMinutes: 60, matches: false,
  }]);
});

test("claims accept dates and reporting periods but reject unbacked numbers", async () => {
  const unbacked = [
    "CoinGecko quoted SOL at Two Million dollars.",
    "The quote of {f1} was twenty-two dollars higher.",
    "The quote of {f1} was double the opening price.",
    "The quote of {f1} was 2026 dollars higher.",
    "CoinGecko quoted SOL at two{f1}million dollars.",
    "The SOL quote tripled before rising to {f1}.",
    "The SOL quote halved to {f1}.",
    "The SOL quote rose threefold to {f1}.",
  ];
  const supported = [
    "CoinGecko used the first standalone quote of {f1} to report a percent change on December 10, 2026.",
    "The SOL quote was {f1} this quarter.",
    "CoinGecko reported a SOL quote of {f1} in the third quarter.",
    "The SOL quote was {f1} in the second half of 2026.",
  ];
  const model = new ScriptedModel(i => i === 0 ? [action("coingecko_sol_price", {})] :
    [action("submit_report", { insights: [...supported, ...unbacked].map(claim => ({
      claim, measure: "sol_usd_price", figureIds: ["f1"], period: { kind: "current" },
    })) })]);
  const result = await runAgent({ config, profile: other, model, trigger: "on_demand",
    services: createServices(config, { now: () => now, fetch: async () => Response.json({
      solana: { usd: 60, last_updated_at: now / 1000 },
    }) }),
  });
  assert.equal(result.status, "completed");
  assert.deepEqual(result.report.insights.map(insight => insight.claim), supported.map(claim => claim.replace("{f1}", "$60")));
  assert.deepEqual(result.report.droppedInsights.map(({ claim, reason }) => [claim, reason]),
    unbacked.map(claim => [claim, "unbacked_number"]));
});

test("model errors, unfinished runs and the turn cap produce distinct run outcomes", async () => {
  const services = createServices(config, { fetch: async () => Response.json({}), now: () => now });
  for (const [model, error] of [
    [new ScriptedModel(() => { throw new Error("upstream-private-error"); }), "llm_error"],
    [new ScriptedModel(() => "response text is private"), "no_report"],
    [new ScriptedModel(() => [action("calculate", {})]), "step_limit"],
    [new ScriptedModel(() => [action("submit_report", { insights: [] })]), "no_insights"],
  ] as const) {
    const result = await runAgent({ config: { ...config, agentMaxSteps: 1 }, profile: other, model, services, trigger: "schedule" });
    assert.equal(result.status, "failed");
    assert.equal(result.error.code, error);
    assert.doesNotMatch(JSON.stringify(result), /upstream-private-error|response text is private/);
  }
});
