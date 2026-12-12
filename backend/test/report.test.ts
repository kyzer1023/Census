import assert from "node:assert/strict";
import type { AgentModel } from "../src/agent/model.ts";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { generateFixture } from "../scripts/fixture.ts";
import { replayRecordings } from "../scripts/recordings.ts";
import { ScriptedModel } from "../src/agent/model.ts";
import { runAgent } from "../src/agent/runtime.ts";
import { dfdvFilings, dfdvProfile } from "../src/companies/profiles.ts";
import { parseConfig } from "../src/config.ts";
import { isReport } from "../src/report/validate.ts";
import { filingMatch } from "../src/tools/evidence.ts";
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
  assert.equal(gross.measureLabel, "Gross SOL per issuer share");
  assert.match(gross.claim, /gross SOL per adjusted share/);
  for (const figure of figures.slice(2, 6)) assert.match(figure.label, /adjusted/);
  assert.deepEqual(figures.slice(0, 4).map(figure => figure.value), ["2311523", "2549137", "32800000", "40300000"]);
  assert.deepEqual(figures.slice(4).map(figure => figure.display), ["0.0705", "0.0633", "-10.24%", "10.28%", "22.87%"]);
  const cross = gross.checks.find(check => check.check === "cross_source");
  assert.equal(cross?.outcome, "pass");
  const [august, september, augustShares, septemberShares] = cross.evidence.comparisons;
  assert.equal(august?.basis, "exact_date");
  assert.equal(august.match, "exact");
  assert.equal(august.outcome, "pass");
  assert.equal(report.figures[august.differenceFigureId!].display, "0%");
  assert.match(august.disclosureUrl ?? "", /^https:\/\//);
  assert.deepEqual([september.outcome, september.basis, september.otherDate, september.gapDays, september.reason],
    ["unavailable", "carried_forward", "2026-09-25", 5, "earlier_record_only"]);
  assert.deepEqual([september.recordDate, september.recordGapDays], ["2026-09-28", 2]);
  assert.equal(september.differenceFigureId, undefined);
  assert.deepEqual([augustShares, septemberShares].map(row => [
    row.outcome, row.basis, row.reason, report.figures[row.otherFigureId!].measure,
  ]), Array.from({ length: 2 }, () => ["unavailable", "none", "unknown_denominator", "implied_share_count"]));
  assert.match(cross.summary, /SOL holdings \(2026-09-30\).*2026-09-28.*measured on 2026-09-25, 5 days earlier/);
  assert.match(cross.summary, /Issuer share count \(2026-09-30\).*denominator/);
  assert.match(cross.summary, /2026-08-12.*matches exactly/);
  assert.match(cross.summary, /CoinGecko.*disclosure link.*may not be an independent measurement/);
  assert.equal(net.reportedBy, "DFDV");
  assert.equal(net.measure, "net_sol_per_share_constant_price");
  assert.match(net.claim, /rose 22.8%/);
  const reportNet = report.figures[net.figureIds[0]];
  assert.ok(reportNet.kind === "input" && reportNet.source.passage?.includes("$117.99"));
  const netCheck = net.checks.find(check => check.check === "source_recomputation");
  assert.equal(netCheck?.outcome, "pass");
  assert.equal(netCheck.summary, "The cited filing passages contain the values and dates. No calculation was repeated.");
  assert.match(dollars.claim, /CoinGecko/);
  const dollarsCross = dollars.checks.find(check => check.check === "cross_source");
  assert.equal(dollarsCross?.outcome, "unavailable");
  const [december] = dollarsCross.evidence.comparisons;
  assert.deepEqual([december.filingDate, december.otherDate, december.gapDays, december.reason, december.differenceFigureId],
    ["2026-12-04", "2026-10-30", 35, "earlier_record_only", undefined]);
  assert.deepEqual([december.recordDate, december.recordGapDays], ["2026-11-02", 32]);
  assert.match(dollarsCross.summary, /2026-11-02.*measured on 2026-10-30, 35 days earlier/);
  assert.match(pool.claim, /100%/);
  assert.match(pool.claim, /dfdvSOL.*HHI was 1\.00, the maximum possible concentration/);
  assert.equal(report.sources.find(source => pool.sourceIds.includes(source.id))?.title, "dfdvSOL stake pool account");
  assert.match(report.figures[pool.figureIds[2]].label, /HHI.*0 to 1.*maximum/);
  const identity = pool.checks.find(check => check.check === "pool_identity");
  assert.equal(identity?.outcome, "pass");
  assert.match(identity.summary, /current finalized epoch was unavailable/);
  const [account] = identity.evidence.accounts;
  assert.deepEqual([account.epoch, account.lastUpdateEpoch, account.currentEpoch, account.epochStatus, account.slot],
    [1110, 1110, null, "unavailable", 479918699]);
  assert.deepEqual([account.programId, account.validatorList, account.reserveStake,
    account.validatorStakeLamports, account.reserveLamports], [
    "SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY", "6rVhWZ2JnWd8L7Ar7mJTSBAvDSixpuNSiLYrMMnyDm3d",
    "CqVtn1fw7LJQ2u8oNd2KktYy19tZmQFjnNb1pCgKb7bX", "2179973865824235", 48396510876,
  ]);
  assert.deepEqual(pool.figureIds.map(id => [report.figures[id].unit, report.figures[id].display]),
    [["fraction", "100%"], ["fraction", "100%"], ["index", "1.00"]]);
  assert.ok(account.validatorStakes?.length);
  const stakes = account.validatorStakes.map(validator => BigInt(validator.activeLamports) + BigInt(validator.transientLamports))
    .sort((left, right) => left > right ? -1 : left < right ? 1 : 0);
  const total = Number(stakes.reduce((sum, stake) => sum + stake, 0n));
  const recomputed = [
    Number(stakes[0]) / total,
    Number(stakes.slice(0, 5).reduce((sum, stake) => sum + stake, 0n)) / total,
    stakes.reduce((sum, stake) => sum + (Number(stake) / total) ** 2, 0),
  ];
  assert.deepEqual(pool.figureIds.map(id => Number(report.figures[id].value)), recomputed);
  const registryTuples = [
    ["sol_holdings", "2026-08-12", "2311523"],
    ["sol_holdings", "2026-09-30", "2549137"],
    ["adjusted_common_shares", "2026-08-12", "32800000"],
    ["adjusted_common_shares", "2026-09-30", "40300000"],
    ["net_sol_per_share_constant_price", "2026-09-30", "22.8"],
  ];
  const badged = Object.values(report.figures).filter(figure => figure.verification.status === "verified");
  assert.deepEqual(badged.map(figure => figure.id).sort(), [...gross.figureIds.slice(0, 4), reportNet.id].sort());
  const services = createServices(config, { fetch: replay });
  const tuples = new Set<string>();
  for (const figure of badged) {
    assert.ok(figure.kind === "input" && figure.sourceKind === "filing" && figure.source.passage && figure.measuredAt);
    tuples.add(JSON.stringify([figure.measure, figure.measuredAt, figure.value]));
    const document = await services.sec.document(figure.source.url);
    assert.equal(document.status, "ok");
    assert.deepEqual(filingMatch(document.data.text, {
      value: figure.value, asOf: figure.measuredAt, measure: figure.measure, unit: figure.unit,
      passage: figure.source.passage, datePassage: figure.source.datePassage,
    }, document.data.tables), { passageFound: true, valueFound: true, dateFound: true, dateBound: true });
  }
  assert.deepEqual(tuples, new Set(registryTuples.map(tuple => JSON.stringify(tuple))));
  assert.equal(badged.length, registryTuples.length);
  const withoutProvenance = structuredClone(stored);
  delete withoutProvenance.figures[gross.figureIds[0]];
  assert.equal(isReport(withoutProvenance), false);
});

test("reports reject null and invalid measurement times in figures and staleness evidence", () => {
  for (const measuredAt of [null, "+058913-01-01T00:00:00.000Z", "2026-02-30"]) {
    const report = structuredClone(stored);
    const [figureId] = report.insights[0].figureIds;
    report.figures[figureId].measuredAt = measuredAt;
    assert.equal(isReport(report), false);

    const stale = structuredClone(stored);
    stale.insights[0].checks.find((check: { check: string }) => check.check === "staleness")
      .evidence.inputs[0].measuredAt = measuredAt;
    assert.equal(isReport(stale), false);
  }
});

for (const overlap of [false, true]) test("one badge for " + (overlap ? "overlapping" : "identical") + " filing citations", async () => {
  const asOf = "2026-08-12";
  const model = new ScriptedModel((i, prior) => {
    if (i === 0) return [action("sec_fetch_document", { url: dfdvFilings.letter }),
      action("sec_fetch_document", { url: dfdvFilings.earnings })];
    const documentId = (prior[0] as { data: { documentId: string } }).data.documentId;
    if (i === 2) {
      const august = {
        documentId, measure: "sol_holdings", unit: "SOL", value: "2311523", asOf,
        passage: "August 12, 2026 (Q2’26 Update) 2,311,523",
      };
      const september = {
        ...august, documentId: (prior[1] as { data: { documentId: string } }).data.documentId,
        value: "2549137", asOf: "2026-09-30",
        passage: "Total SOL and SOL equivalents increased to 2,549,137 at September 30",
        datePassage: "increasing over 300% from August 12 through September 30, 2026.",
      };
      return [
        action("sec_extract_figure", { ...august, label: "August gross SOL and equivalents" }),
        action("sec_extract_figure", { ...september, label: "September gross SOL and equivalents" }),
        action("sec_extract_figure", { ...august, label: "August gross SOL and equivalents",
          passage: overlap ? august.passage + " +13%" : august.passage }),
        action("sec_extract_figure", { ...september, label: "September gross SOL and equivalents" }),
      ];
    }
    return [action("submit_report", { insights: [
      { claim: "Gross holdings were {f1}.", measure: "sol_holdings", figureIds: ["f1"], period: { kind: "historical", dates: [asOf] } },
      { claim: overlap ? "Gross holdings rose from {f3} to {f2}." : "Gross holdings rose from {f1} to {f2}.",
        measure: "sol_holdings", figureIds: [overlap ? "f3" : "f1", "f2"],
        period: { kind: "historical", dates: [asOf, "2026-09-30"] } },
    ] })];
  });
  const result = await runAgent({ profile: dfdvProfile(config), config, model, trigger: "on_demand",
    services: createServices(config, { fetch: replay, now: () => Date.parse("2026-12-10T19:34:05Z") }) });
  assert.equal(result.status, "completed");
  assert.equal(isReport(result.report), true);
  assert.deepEqual(result.report.insights.map(insight => insight.claim), [
    "DFDV SOL holdings were 2,311,523 SOL on 2026-08-12.",
    "DFDV SOL holdings went from 2,311,523 SOL on 2026-08-12 to 2,549,137 SOL on 2026-09-30.",
  ]);
  const extractions = result.report.toolCalls.filter(call => call.function === "sec_extract_figure");
  assert.deepEqual(extractions.map(call => call.figureIds), [["f1"], ["f2"], [overlap ? "f3" : "f1"], ["f2"]]);
  if (overlap) assert.equal(result.report.figures.f3.verification.status, "unverified");
  assert.deepEqual(Object.values(result.report.figures).filter(f => f.verification.status === "verified").map(f => f.id), ["f1", "f2"]);
  assert.equal(result.report.figures.f1.callId, extractions[0].id);
  assert.equal(result.report.figures.f2.callId, extractions[1].id);
});

test("the DFDV net SPS finding publishes once even when equivalent citations have different figure IDs", async () => {
  const asOf = "2026-09-30";
  const measure = "net_sol_per_share_constant_price";
  const kept = "DFDV reported net SOL per adjusted share growth of {f1} at a constant SOL price.";
  const duplicate = "At a constant SOL price, DFDV reported that net SOL per adjusted share rose {f2}.";
  const model = new ScriptedModel((i, prior) => {
    if (i === 0) return [action("sec_fetch_document", { url: dfdvFilings.letter })];
    const documentId = (prior[0] as { data: { documentId: string } }).data.documentId;
    if (i === 1) return ["The August 12", "August 12"].map(start => action("sec_extract_figure", {
      documentId, label: "Issuer's constant-price result", measure, unit: "percent", value: "22.8", asOf,
      passage: "The constant-price comparison uses SOL at $117.99 on both dates and deducts both the April 2030 and July 2030 convertible notes at outstanding principal. This produces approximately 22.8% SPS growth.",
      datePassage: start + " and September 30, 2026 calculations use approximately 32.8 million and 40.3 million adjusted shares, respectively.",
    }));
    assert.equal(i, 3, "A duplicate should not trigger a revision");
    return [action("submit_report", { insights: [kept, duplicate].map(claim => ({
      claim, measure, figureIds: [], period: { kind: "historical", dates: [asOf] },
    })) })];
  });
  const result = await runAgent({ config, profile: dfdvProfile(config), model, trigger: "on_demand",
    services: createServices(config, { fetch: replay, now: () => Date.parse(stored.generatedAt) }) });
  assert.equal(result.status, "completed");
  assert.equal(isReport(result.report), true);
  assert.deepEqual(result.report.insights.map(({ claim, figureIds }) => [claim, figureIds]), [
    ["DFDV reported that net SOL per share at a constant SOL price rose 22.8% from 2026-08-12 to 2026-09-30.", ["f1"]],
  ]);
  assert.deepEqual(result.report.toolCalls.filter(call => call.function === "sec_extract_figure").map(call => call.figureIds),
    [["f1"], ["f2"]]);
  assert.equal(result.report.figures.f2, undefined);
  const [dropped] = result.report.droppedInsights;
  assert.deepEqual(result.report.droppedInsights.map(({ claim, reason }) => [claim, reason]), [[duplicate, "duplicate"]]);
  assert.ok(dropped.detail.includes(result.report.insights[0].claim));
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
    filingFigureId: "f1", filingDate: "2026-08-12", recordDate: "2026-08-12", basis: "none",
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
    if (String(input) !== config.solanaRpcUrl || !response.ok) return response;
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

test("a valid stake pool with another program owner fails identity", async () => {
  const report = await generateFixture(async (input, init) => {
    const response = await replay(input, init);
    if (String(input) !== config.solanaRpcUrl || !response.ok) return response;
    const rpc = await response.json() as { result: { value: { owner: string } | { owner: string }[] } };
    const accounts = Array.isArray(rpc.result.value) ? rpc.result.value.slice(0, 2) : [rpc.result.value];
    for (const account of accounts) account.owner = "SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy";
    return Response.json(rpc);
  });
  assert.deepEqual(report.unavailableTools, []);
  const check = report.droppedInsights[0]?.checks?.find(row => row.check === "pool_identity");
  assert.equal(check?.outcome, "fail");
  assert.match(check.summary, /program owner/);
});

test("a known epoch lag flags pool identity and keeps the insight", async () => {
  const report = await generateFixture((input, init) => {
    if (String(input) === config.solanaRpcUrl && JSON.parse(String(init?.body)).method === "getEpochInfo") {
      return Promise.resolve(Response.json({ jsonrpc: "2.0", id: 1, result: { epoch: 1111, absoluteSlot: 479918705 } }));
    }
    return replay(input, init);
  });
  const check = report.insights.find(insight => insight.measure === "pool_validator_concentration")
    ?.checks.find(row => row.check === "pool_identity");
  assert.equal(check?.outcome, "flag");
  assert.equal(check.evidence.accounts[0].currentEpoch, 1111);
  assert.equal(check.evidence.accounts[0].epochStatus, "lagging");
});

test("a fixed top-five pool metric can be named only when its figure supports the claim", async () => {
  const model = new ScriptedModel(i => i === 0
    ? [action("solana_stake_pool", { poolAddress: config.stakePoolAddress })]
    : [action("submit_report", { insights: [
      ["The top-five validator share was {f4}.", ["f4"]],
      ["The top-five validator share was {f3}.", ["f3"]],
      ["There were five validators with a stake share of {f4}.", ["f4"]],
    ].map(([claim, figureIds]) => ({ claim, figureIds, measure: "pool_validator_concentration", period: { kind: "current" } })) })]);
  const result = await runAgent({ config, profile: dfdvProfile(config), model, trigger: "on_demand",
    services: createServices(config, { now: () => Date.parse(stored.generatedAt), fetch: replay }) });
  assert.equal(result.status, "completed");
  assert.deepEqual(result.report.insights.map(insight => insight.claim), ["Across the dfdvSOL pool, the top-five validators' combined share was 100%."]);
  assert.deepEqual(result.report.droppedInsights.map(insight => insight.reason), ["unbacked_number", "unbacked_number"]);
});

test("the recorded DFDV pool publishes distinct top-validator share and HHI insights", async () => {
  const model = new ScriptedModel(i => i === 0
    ? [action("solana_stake_pool", { poolAddress: config.stakePoolAddress })]
    : [action("submit_report", { insights: [
      "The top validator's share was {f3}.", "The pool's HHI was {f5}.",
    ].map(claim => ({ claim, figureIds: [], measure: "pool_validator_concentration", period: { kind: "current" } })) })]);
  const result = await runAgent({ config, profile: dfdvProfile(config), model, trigger: "on_demand",
    services: createServices(config, { now: () => Date.parse(stored.generatedAt), fetch: replay }) });
  assert.equal(result.status, "completed");
  assert.deepEqual(result.report.insights.map(insight => insight.claim),
    ["Across the dfdvSOL pool, the top validator's share was 100%.",
      "Across the dfdvSOL pool, HHI was 1.00, the maximum possible concentration."]);
  assert.deepEqual(result.report.droppedInsights, []);
});

test("the agent can repair rejected claim wording while retaining accepted insights", async () => {
  const draft = (claim: string, measure: string, figureIds: string[]) =>
    ({ claim, measure, figureIds, period: { kind: "current" } });
  const quote = draft("CoinGecko quoted SOL at {f1} at nineteen hours UTC.", "sol_usd_price", ["f1"]);
  const pool = draft("The top-five validator share was {f5}.", "pool_validator_concentration", ["f5"]);
  const duplicate = { ...pool, claim: "The pool's top-five validator share was {f5}." };
  const model = new ScriptedModel((turn, previous) => {
    if (turn === 0) return [action("coingecko_sol_price", {}),
      action("solana_stake_pool", { poolAddress: config.stakePoolAddress })];
    if (turn === 2) return [action("submit_report", { insights: [quote, pool, duplicate] })];
    const feedback = previous[2] as { status: string; rejected: { reason: string }[] };
    assert.equal(feedback.status, "revise");
    assert.deepEqual(feedback.rejected.map(item => item.reason), ["unbacked_number"]);
    return [action("submit_report", { insights: [
      { ...quote, claim: "CoinGecko's timestamped SOL quote was {f1}." },
    ] })];
  });
  const result = await runAgent({ config, profile: dfdvProfile(config), model, trigger: "on_demand",
    services: createServices(config, { now: () => Date.parse(stored.generatedAt), fetch: replay }) });
  assert.equal(result.status, "completed");
  assert.deepEqual(result.report.insights.map(insight => insight.claim),
    ["Across the dfdvSOL pool, the top-five validators' combined share was 100%.", "The CoinGecko SOL quote was $59.26 on 2026-12-10T19:33:49.000Z."]);
  assert.deepEqual(result.report.droppedInsights.map(({ reason, claim }) => [reason, claim]), [["duplicate", duplicate.claim]]);
});

test("repairing an unknown figure leaves only unrelated drops that were not offered for revision", async () => {
  const pool = { claim: "The pool's validator concentration was unavailable.",
    measure: "pool_validator_concentration", figureIds: [], period: { kind: "current" } };
  const quote = { claim: "The quote was {f9}.", measure: "sol_usd_price",
    figureIds: ["f9"], period: { kind: "current" } };
  for (const withOutage of [false, true]) {
    const model = new ScriptedModel((i, previous) => {
      if (i === 0) return [action("coingecko_sol_price", {}),
        ...(withOutage ? [action("solana_stake_pool", { poolAddress: config.stakePoolAddress })] : [])];
      if (i === (withOutage ? 2 : 1)) {
        return [action("submit_report", { insights: withOutage ? [pool, quote] : [quote] })];
      }
      const feedback = previous.at(-1) as { status: string; rejected: { claim: string }[] };
      assert.equal(feedback.status, "revise");
      assert.deepEqual(feedback.rejected.map(item => item.claim), [quote.claim]);
      return [action("submit_report", { insights: [{ ...quote, claim: "The quote was {f1}.", figureIds: ["f1"] }] })];
    });
    const result = await runAgent({ config, profile: dfdvProfile(config), model, trigger: "on_demand",
      services: createServices(config, { now: () => Date.parse(stored.generatedAt), fetch: (input, init) =>
        String(input) === config.solanaRpcUrl ? Promise.resolve(new Response(null, { status: 503 })) : replay(input, init) }) });
    assert.equal(result.status, "completed");
    assert.equal(isReport(result.report), true);
    assert.equal(result.report.insights[0].claim, "The CoinGecko SOL quote was $59.26 on 2026-12-10T19:33:49.000Z.");
    assert.deepEqual(result.report.droppedInsights.map(({ claim, reason }) => [claim, reason]),
      withOutage ? [[pool.claim, "tool_unavailable"]] : []);
  }
});

test("model errors, runtime errors and deadlines on revision keep the retained submission", async () => {
  for (const interruption of ["model", "runtime", "deadline"] as const) {
    const controller = new AbortController();
    const current = { kind: "current" };
    const model = new ScriptedModel(i => {
      if (i === 0) return [action("coingecko_sol_price", {})];
      if (i === 1) return [action("submit_report", { insights: [
        { claim: "The SOL quote was {f1}.", measure: "sol_usd_price", figureIds: ["f1"], period: current },
        { claim: "The quote was sixty dollars.", measure: "sol_usd_price", figureIds: ["f1"], period: current },
      ] })];
      if (interruption === "model") throw new Error("Revision provider failed.");
      return [action("coingecko_sol_price", {})];
    });
    const services = createServices(config, { now: () => now, fetch: async () => Response.json({
      solana: { usd: 60, last_updated_at: now / 1000 },
    }) });
    const price = services.gecko.price;
    let reads = 0;
    services.gecko.price = async () => {
      if (++reads === 1) return price();
      if (interruption === "runtime") throw new Error("Revision tool failed.");
      controller.abort(new DOMException("Run interrupted.", "TimeoutError"));
      return new Promise(() => {});
    };
    const result = await runAgent({ config, profile: other, model, services, trigger: "on_demand", signal: controller.signal });
    assert.equal(result.status, "completed", interruption);
    assert.deepEqual(result.report.insights.map(insight => insight.claim), ["The CoinGecko SOL quote was $60 on 2026-12-10T10:00:00.000Z."]);
    assert.deepEqual(result.report.droppedInsights.map(insight => insight.reason), ["unbacked_number"]);
    assert.equal(isReport(result.report), true);
  }
});

const other: CompanyProfile = {
  company: { id: "sample", name: "Sample Treasury", ticker: "SAMPLE", coingeckoEntityId: "sample" },
};
const source = "https://www.sec.gov/Archives/edgar/data/123/000000012326000012/sample.htm";
const asOf = "2026-09-30";
const passage = "As of September 30, 2026, the company held 200 SOL.";
const sameDateShares = "As of September 30, 2026, the company had 80 adjusted common shares outstanding.";
const sharePassage = "As of October 1, 2026, the company disclosed 82 adjusted common shares.";
const now = Date.parse("2026-12-10T10:00:00Z");

function sampleDisclosure(holdings: number, date = asOf) {
  return { entityId: "sample", holdings, disclosureUrl: "https://example.com/issuer/" + date, recordDate: date,
    measuredAt: date, publishedAt: date, evidenceUrl: source };
}

function otherFetch(balance = 200): typeof fetch {
  return async (input) => {
    const url = String(input);
    if (url.includes("company_tickers")) return Response.json({ 0: { cik_str: 123, ticker: "SAMPLE", title: "Sample Treasury" } });
    if (url.includes("/submissions/")) return Response.json({ filings: { recent: {
      accessionNumber: ["0000000123-26-000012"], filingDate: ["2026-11-12"], reportDate: [asOf],
      form: ["8-K"], primaryDocument: ["sample.htm"],
    } } });
    if (url.includes("index.json")) return Response.json({ directory: { item: [{ name: "sample.htm" }] } });
    if (url === source) return new Response("<title>Sample filing</title><p>" + passage + "</p><p>" + sameDateShares +
      "</p><p>" + sharePassage + "</p>");
    if (url.includes("/transaction_history")) return Response.json({ transactions: [
      { date: Date.parse(asOf), coin_id: "solana", holding_balance: balance, source_url: sampleDisclosure(balance).disclosureUrl },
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
      extract("sol_holdings", "SOL", "200"), extract("adjusted_common_shares", "shares", "80", sameDateShares),
      extract("sol_holdings", "SOL", "201"), extract("sol_holdings", "SOL", "200", "Invented prose"),
      extract("sol_holdings", "SOL", "200", passage, "2026-09-29"),
    ];
    if (i === 9) return [
      action("calculate", { label: "Gross SOL per adjusted share", measure: "gross_sol_per_adjusted_share",
        unit: "SOL_per_share", expression: "sol / shares", inputs: { sol: "f1", shares: "f2" } }),
      options.variant === "history" ? action("coingecko_holdings_history", { entityId: "sample", asOf })
        : action("coingecko_treasury", { entityId: "sample" }),
    ];
    if (i === 11 && options.variant === "compare") return [
      action("calculate", { label: "Implied shares", measure: "implied_share_count", unit: "shares",
        expression: "holdings / ratio", inputs: { holdings: "f7", ratio: "f8" } }),
    ];
    const period = { kind: "historical", dates: [asOf] };
    const make = (claim: string, figureIds: string[], measure = "gross_sol_per_adjusted_share",
      periodKind: { kind: string; dates?: string[] } = period) =>
      ({ claim, figureIds, measure, period: periodKind });
    const primary = options.variant === "compare"
      ? make("Gross SOL per adjusted share was {f6} and CoinGecko's SOL per share of {f8} has an unconfirmed effective date.",
        ["f6", "f8"], "gross_sol_per_adjusted_share", { kind: "current" })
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
    const provider = options.variant === "compare" ? [
      make("CoinGecko reports {f8} SOL per share with an unconfirmed effective date.", ["f8"],
        "coingecko_sol_per_share", { kind: "current" }),
      make("CoinGecko reports {f8} SOL per share as of the retrieval date.", ["f8"],
        "coingecko_sol_per_share", { kind: "historical", dates: [new Date(now).toISOString().slice(0, 10)] }),
      make("CoinGecko implies {f9} shares, close to the issuer's {f2} adjusted shares.", ["f9", "f2"],
        "implied_share_count", { kind: "current" }),
    ] : [];
    return [action("submit_report", { insights: [primary, ...extra, ...provider] })];
  });
}

test("the same runtime researches a second company and shows implied shares with an unknown basis", async () => {
  const scripted = oneCompanyModel({ additionalDrafts: true });
  const model: AgentModel = {
    identity: scripted.identity,
    next(conversation) {
      assert.match(conversation.instructions, /issuer's exact share basis in each share input label and each claim/);
      assert.match(conversation.instructions, /Avoid repeating a unit after a placeholder that displays it/);
      return scripted.next(conversation);
    },
  };
  const result = await runAgent({ config, profile: other, model,
    services: createServices(config, { fetch: otherFetch(), disclosures: [sampleDisclosure(200)], now: () => now }), trigger: "schedule" });
  assert.equal(result.status, "completed");
  assert.equal(result.report.company.ticker, "SAMPLE");
  assert.equal(result.report.insights[0].claim, "SAMPLE's gross SOL per adjusted share was 2.5 on 2026-09-30.");
  const cross = result.report.insights[0].checks.find(check => check.check === "cross_source");
  assert.equal(cross?.outcome, "pass");
  assert.doesNotMatch(cross.summary, /cites a disclosure/);
  assert.equal(cross.evidence.comparisons.length, 2);
  const shares = cross.evidence.comparisons[1].otherFigureId;
  assert.ok(shares);
  assert.equal(result.report.figures[shares].value, "80");
  const implied = result.report.figures[shares];
  assert.equal(implied.kind, "derived");
  assert.equal(implied.retrievedAt, new Date(now).toISOString());
  assert.match(implied.label, /effective date and share basis unconfirmed/);
  assert.equal(cross.evidence.comparisons[1].reason, "unknown_denominator");
  assert.equal(result.report.toolCalls.find(call => call.figureIds.includes(shares))?.initiator, "runtime");
  assert.equal(result.report.insights.length, 1);
  assert.deepEqual(result.report.droppedInsights.map(dropped => dropped.reason), [
    "unbacked_figure", "unbacked_number", "no_figures", "check_failed", "check_failed", "check_failed", "check_failed", "invalid",
  ]);
  assert.deepEqual(result.report.droppedInsights.slice(3, 6).map(dropped =>
    dropped.checks?.find(check => check.check === "source_recomputation")?.outcome), ["fail", "fail", "fail"]);
  assert.equal(result.report.figures.f1.verification.status, "unverified");
  const input = result.report.figures.f1;
  assert.ok(input.kind === "input");
  assert.equal(input.measuredAt, asOf);
  assert.equal(input.publishedAt, "2026-11-12");
});

test("only an established measurement date permits corroboration, including for a later SEC publication", async () => {
  for (const linked of [false, true]) {
    const upstream = otherFetch();
    const recordDate = linked ? "2026-11-12" : asOf;
    const services = createServices(config, { now: () => now, fetch: async (input, init) =>
      String(input).endsWith("/transaction_history") ? Response.json({ transactions: [{
        date: Date.parse(recordDate), coin_id: "solana", holding_balance: 200, source_url: linked ? source : "https://example.com/unknown",
      }] }) : upstream(input, init) });
    const result = await runAgent({ config, profile: other, model: oneCompanyModel(), services, trigger: "schedule" });
    assert.equal(result.status, "completed");
    assert.ok(isReport(result.report));
    const row = result.report.insights[0].checks.find(check => check.check === "cross_source")!.evidence.comparisons[0];
    assert.equal(row.recordDate, recordDate);
    assert.equal(row.otherDate, linked ? asOf : undefined);
    assert.equal(row.outcome, linked ? "pass" : "unavailable");
    assert.equal(row.reason, linked ? undefined : "unknown_measurement_date");
    assert.equal(Boolean(row.differenceFigureId), linked);
    const balance = result.report.figures[row.otherFigureId!];
    assert.equal(balance.kind, "input");
    assert.equal(balance.measuredAt, linked ? asOf : null);
    assert.equal(balance.publishedAt, linked ? recordDate : null);
    assert.equal(balance.retrievedAt, new Date(now).toISOString());
  }
});

test("an exact record label cannot override an earlier measurement date", async () => {
  const services = createServices(config, { now: () => now, fetch: otherFetch(),
    disclosures: [{ ...sampleDisclosure(200), measuredAt: "2026-09-25" }] });
  const result = await runAgent({ config, profile: other, model: oneCompanyModel(), services, trigger: "schedule" });
  assert.equal(result.status, "completed");
  const row = result.report.insights[0].checks.find(check => check.check === "cross_source")!.evidence.comparisons[0];
  assert.deepEqual([row.outcome, row.reason, row.recordGapDays, row.gapDays, row.differenceFigureId],
    ["unavailable", "earlier_record_only", 0, 5, undefined]);
});

test("the agent receives citation-bound holdings qualifiers and named-pool HHI instructions", async () => {
  let instructions = "";
  const model: AgentModel = {
    identity: { provider: "Census", model: "scripted" },
    async next(conversation) {
      instructions = conversation.instructions;
      return { output: [], text: "" };
    },
  };
  await runAgent({ config, profile: dfdvProfile(config), model,
    services: createServices(config, { fetch: replay }), trigger: "on_demand" });
  assert.match(instructions, /holdings perimeter qualifier.*only when the cited passage or datePassage states it/);
  assert.match(instructions, /Otherwise use the source's plain wording/);
  assert.match(instructions, /Name the pool's token.*HHI.*0 to 1.*1\.00 means maximum concentration/);
  assert.match(instructions, /Use a figure placeholder for the HHI value/);
  assert.match(instructions, /"name":"dfdvSOL"/);
});

test("issuer share measure labels preserve a basic-share claim and figure labels", async () => {
  const shares = "As of September 30, 2026, the company had 80 basic common shares outstanding.";
  const model = new ScriptedModel((i, prior) => {
    if (i === 0) return [action("sec_fetch_document", { url: source })];
    const documentId = (prior[0] as { data: { documentId: string } }).data.documentId;
    if (i === 1) return [
      action("sec_extract_figure", { documentId, label: "SOL holdings", measure: "sol_holdings", unit: "SOL",
        value: "200", asOf, passage }),
      action("sec_extract_figure", { documentId, label: "Basic common shares", measure: "adjusted_common_shares",
        unit: "shares", value: "80", asOf, passage: shares }),
    ];
    if (i === 3) return [action("calculate", { label: "Gross SOL per basic common share",
      measure: "gross_sol_per_adjusted_share", unit: "SOL_per_share", expression: "sol / shares",
      inputs: { sol: "f1", shares: "f2" } })];
    const period = { kind: "historical", dates: [asOf] };
    return [action("submit_report", { insights: [
      { claim: "Basic common shares outstanding totaled {f2}.", measure: "adjusted_common_shares", figureIds: ["f2"], period },
      { claim: "Gross SOL per basic common share was {f3}.", measure: "gross_sol_per_adjusted_share", figureIds: ["f3"], period },
    ] })];
  });
  const upstream = otherFetch();
  const services = createServices(config, { now: () => now, fetch: (input, init) => String(input) === source
    ? Promise.resolve(new Response(`<title>Sample filing</title><p>${passage}</p><p>${shares}</p>`)) : upstream(input, init) });
  const result = await runAgent({ config, profile: other, model, services, trigger: "on_demand" });
  assert.equal(result.status, "completed");
  assert.deepEqual(result.report.insights.map(({ measure, measureLabel, claim }) => [measure, measureLabel, claim]), [
    ["adjusted_common_shares", "Issuer share count", "SAMPLE's basic common shares were 80 on 2026-09-30."],
    ["gross_sol_per_adjusted_share", "Gross SOL per issuer share", "SAMPLE's gross SOL per basic common share was 2.5 on 2026-09-30."],
  ]);
  assert.deepEqual(result.report.insights.map(insight => insight.checks.find(check => check.check === "measure_distinction")?.summary), [
    "The insight identifies its measure as Issuer share count.",
    "The insight identifies its measure as Gross SOL per issuer share.",
  ]);
  assert.equal(result.report.figures.f2.label, "Basic common shares");
  assert.equal(result.report.figures.f3.label, "Gross SOL per basic common share");
});

test("source disagreement and mixed per-share measures remain published with evidence", async () => {
  const result = await runAgent({ config, profile: other, model: oneCompanyModel({ variant: "compare" }),
    services: createServices(config, { fetch: otherFetch(250), disclosures: [sampleDisclosure(250)], now: () => now }), trigger: "schedule" });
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
  const perShare = result.report.insights.find(item => item.measure === "coingecko_sol_per_share");
  const recency = perShare?.checks.find(check => check.check === "staleness");
  assert.equal(recency?.outcome, "unavailable");
  assert.equal(recency.evidence.inputs[0].ageMinutes, null);
  assert.match(recency.summary, /CoinGecko's effective date for SOL per share is unconfirmed/);
  assert.doesNotMatch(recency.summary, /missing|invalid|future/);
  assert.deepEqual(result.report.droppedInsights.map(item =>
    item.checks?.find(check => check.outcome === "fail")?.check), ["staleness", "measure_distinction"]);
});

test("a cross-check outage keeps the insight and its completed disagreement", async () => {
  const upstream = otherFetch(250);
  const result = await runAgent({ config, profile: other, model: oneCompanyModel({ variant: "history" }),
    services: createServices(config, { now: () => now, disclosures: [sampleDisclosure(250)], fetch: (input, init) =>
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

test("an exact-date SOL Strategies disagreement flags and retains both sourced holdings", async () => {
  const url = "https://www.sec.gov/Archives/edgar/data/1846839/000110465926078609/tm2619131d1_ex99-1.htm";
  const disclosure = "https://solstrategies.io/press-releases/sol-strategies-march-2026-monthly-business-update";
  const date = "2026-03-31";
  const passage = "The company held 441,915 SOL as of March 31, 2026.";
  const profile = { company: { id: "hodl-cn", name: "SOL Strategies", ticker: "HODL",
    secCik: "1846839", coingeckoEntityId: "sol-strategies" } };
  const services = createServices(config, { now: () => now, disclosures: [{
    entityId: "sol-strategies", recordDate: date, holdings: 533040, disclosureUrl: disclosure, measuredAt: date,
    publishedAt: date, evidenceUrl: disclosure,
  }], fetch: async input => {
    if (String(input) === url) return new Response(passage);
    if (String(input).endsWith("/transaction_history")) return Response.json({ transactions: [
      { date: Date.parse(date), coin_id: "solana", holding_balance: 533040, source_url: disclosure },
    ] });
    return new Response(null, { status: 404 });
  } });
  const model = new ScriptedModel((i, prior) => {
    if (i === 0) return [action("sec_fetch_document", { url })];
    const documentId = (prior[0] as { data: { documentId: string } }).data.documentId;
    if (i === 1) return [action("sec_extract_figure", {
      documentId, label: "Native SOL holdings", measure: "sol_holdings", unit: "SOL", value: "441915", asOf: date, passage,
    })];
    return [action("submit_report", { insights: [
      { claim: "The issuer's native SOL holdings were {f1}.", measure: "sol_holdings",
        figureIds: ["f1"], period: { kind: "historical", dates: [date] } },
    ] })];
  });
  const result = await runAgent({ config, profile, model, services, trigger: "on_demand" });
  assert.equal(result.status, "completed");
  const check = result.report.insights[0].checks.find(check => check.check === "cross_source");
  assert.equal(check?.outcome, "flag");
  assert.match(check.summary, /may differ in measurement date or holdings perimeter/);
  assert.deepEqual(check.evidence.comparisons, [{
    filingFigureId: "f1", otherFigureId: "f2", filingDate: date, otherDate: date, recordDate: date, disclosureUrl: disclosure,
    differenceFigureId: "f3", basis: "exact_date", outcome: "flag", match: "beyond_tolerance",
  }]);
  assert.deepEqual(check.figureIds.map(id => result.report.figures[id].display), ["441,915 SOL", "533,040 SOL", "20.62%"]);
});

test("exact-date comparisons describe differences on both sides of the tolerance boundary", async () => {
  const balances = [
    [asOf, passage, 200, 204],
    ["2026-10-01", "On October 1, 2026, the company held 0 SOL.", 0, 0],
    ["2026-10-02", "On October 2, 2026, the company held 0 SOL.", 0, 10],
    ["2026-10-03", "On October 3, 2026, the company held 200 SOL.", 200, 204.008],
    ["2026-10-04", "On October 4, 2026, the company held 200 SOL.", 200, 196.008],
  ] as const;
  const model = new ScriptedModel((i, prior) => {
    if (i === 0) return [action("sec_fetch_document", { url: source })];
    const documentId = (prior[0] as { data: { documentId: string } }).data.documentId;
    if (i === 1) return balances.map(([asOf, passage, value]) =>
      action("sec_extract_figure", { documentId, label: "SOL holdings", measure: "sol_holdings", unit: "SOL",
        value: String(value), asOf, passage }));
    return [action("submit_report", { insights: balances.map((_, index) => {
      const figureId = "f" + (index + 1);
      return { claim: "The issuer reported {" + figureId + "}.", measure: "sol_holdings",
        figureIds: [figureId], period: { kind: "current" } };
    }) })];
  });
  const upstream = otherFetch();
  const result = await runAgent({ config, profile: { company: { ...other.company, secCik: "123" } }, model, trigger: "on_demand",
    services: createServices(config, { now: () => now, disclosures: balances.map(([date, , , amount]) => sampleDisclosure(amount, date)),
      fetch: (input, init) => {
      const url = String(input);
      if (url === source) return Promise.resolve(new Response(balances.map(([, passage]) => "<p>" + passage + "</p>").join("")));
      if (url.endsWith("/transaction_history")) return Promise.resolve(Response.json({
        transactions: balances.map(([date, , , holding_balance]) =>
          ({ date: Date.parse(date), coin_id: "solana", holding_balance, source_url: sampleDisclosure(holding_balance, date).disclosureUrl })),
      }));
      return upstream(input, init);
    } }) });
  assert.equal(result.status, "completed");
  const comparisons = result.report.insights.map(insight => insight.checks.find(check => check.check === "cross_source"));
  const rows = comparisons.map(check => check?.evidence.comparisons[0]);
  assert.deepEqual(rows.map(row => [row?.outcome, row?.match, row?.reason, Boolean(row?.differenceFigureId)]), [
    ["pass", "within_tolerance", undefined, true], ["pass", "exact", undefined, false],
    ["unavailable", undefined, "zero_reference", false],
    ["flag", "beyond_tolerance", undefined, true], ["pass", "within_tolerance", undefined, true],
  ]);
  assert.match(comparisons[0]?.summary ?? "", /differs by 2%, within the 2% provisional tolerance/);
  assert.match(comparisons[1]?.summary ?? "", /matches exactly/);
  assert.match(comparisons[3]?.summary ?? "", /differs by 2\.004%, beyond the 2% provisional tolerance/);
  assert.match(comparisons[4]?.summary ?? "", /differs by 1\.996%, within the 2% provisional tolerance/);
});

test("publication rejects swapped filing cells, a wrong period, and values outside the cited row", async () => {
  const header = "August 12, 2026 September 30, 2026";
  const row = "SOL and equivalents 2,311,523 2,549,137";
  const differentRow = "Another balance 100 2,549,137";
  const html = "<table><tr><th>August 12, 2026</th><th>September 30, 2026</th></tr>" +
    "<tr><td>SOL and equivalents</td><td>2,311,523</td><td>2,549,137</td></tr>" +
    "<tr><td>Another balance</td><td>100</td><td>2,549,137</td></tr></table>" +
    "<p>At September 30, 2026, liabilities were 100.</p><p>Total other assets were 50.</p>";
  const model = new ScriptedModel((i, prior) => {
    if (i === 0) return [action("sec_fetch_document", { url: source })];
    const documentId = (prior[0] as { data: { documentId: string } }).data.documentId;
    if (i === 1) return [
      ["2549137", "2026-09-30", row, header],
      ["2311523", "2026-09-30", row, header],
      ["2549137", "2026-08-12", row, header],
      ["2549137", "2026-09-29", row, header],
      ["2311523", "2026-08-12", differentRow, header],
      ["2549137", "2026-08-12", "2,549,137", "August 12, 2026"],
      ["50", "2026-09-30", "Total other assets were 50.", "September 30, 2026"],
    ].map(([value, asOf, passage, datePassage]) => action("sec_extract_figure", {
      documentId, label: "Filing balance", measure: "sol_holdings", unit: "SOL", value, asOf, passage, datePassage,
    }));
    return [action("submit_report", { insights: Array.from({ length: 7 }, (_, index) => ({
      claim: "The reported balance was {f" + (index + 1) + "}.", measure: "sol_holdings",
      figureIds: ["f" + (index + 1)], period: { kind: "historical", dates: ["2026-09-30"] },
    })) })];
  });
  const upstream = otherFetch();
  const config = parseConfig({});
  const result = await runAgent({ config, profile: { company: { id: "dfdv", name: "DFDV", ticker: "DFDV", secCik: "123" } },
    model, trigger: "on_demand", services: createServices(config, { now: () => now,
      fetch: (input, init) => String(input) === source ? Promise.resolve(new Response(html)) : upstream(input, init) }) });
  assert.equal(result.status, "completed");
  assert.deepEqual(result.report.insights.map(insight => insight.figureIds), [["f1"]]);
  assert.equal(result.report.figures.f1.verification.status, "unverified", "A sample issuer cannot earn DFDV's badge.");
  assert.ok(Object.values(result.report.figures).slice(1).every(figure => figure.verification.status === "unverified"));
  assert.deepEqual(result.report.droppedInsights.map(insight =>
    insight.checks?.find(check => check.check === "source_recomputation")?.evidence.mismatches[0].reason), [
    "The filing evidence does not pair the cited value with its measurement date.",
    "The filing evidence does not pair the cited value with its measurement date.",
    "The measurement date is absent from the filing evidence.",
    "The value is absent from the cited passage.",
    "The filing evidence does not pair the cited value with its measurement date.",
    "The filing evidence does not pair the cited value with its measurement date.",
  ]);
});

test("gross SOL per adjusted share rejects mismatched dates and CoinGecko-implied denominators", async () => {
  const model = new ScriptedModel((i, prior) => {
    if (i === 0) return [action("sec_fetch_document", { url: source })];
    const documentId = (prior[0] as { data: { documentId: string } }).data.documentId;
    if (i === 1) return [
      action("sec_extract_figure", { documentId, label: "SOL", measure: "sol_holdings", unit: "SOL",
        value: "200", asOf, passage }),
      action("sec_extract_figure", { documentId, label: "Shares", measure: "adjusted_common_shares",
        unit: "shares", value: "82", asOf: "2026-10-01", passage: sharePassage }),
      action("coingecko_treasury", { entityId: "sample" }),
    ];
    if (i === 4) return [action("calculate", { label: "Implied shares", measure: "implied_share_count", unit: "shares",
      expression: "sol / ratio", inputs: { sol: "f3", ratio: "f4" } })];
    if (i === 5) return ["f2", "f5"].map(shares => action("calculate", {
      label: "Gross SOL per share", measure: "gross_sol_per_adjusted_share", unit: "SOL_per_share",
      expression: "sol / shares", inputs: { sol: "f1", shares },
    }));
    return [action("submit_report", { insights: [
      { claim: "SOL holdings were {f1}.", measure: "sol_holdings", figureIds: ["f1"], period: { kind: "current" } },
      ...["f6", "f7"].map(id => ({ claim: "Gross SOL per adjusted share was {" + id + "}.",
        measure: "gross_sol_per_adjusted_share", figureIds: [id], period: { kind: "historical", dates: [asOf, "2026-10-01"] } })),
    ] })];
  });
  const result = await runAgent({ config, profile: { company: { ...other.company, secCik: "123" } }, model, trigger: "on_demand",
    services: createServices(config, { now: () => now, fetch: otherFetch() }) });
  assert.equal(result.status, "completed");
  assert.equal(result.report.insights.length, 1);
  assert.deepEqual(result.report.droppedInsights.map(insight =>
    insight.checks?.find(check => check.check === "source_recomputation")?.evidence.mismatches[0].reason), [
    "The holdings and issuer share count have different measurement dates.",
    "Gross SOL per issuer share requires a share count from an issuer filing.",
  ]);
});

test("publication checks fixed definitions and rejects incompatible share provenance through calculations", async () => {
  const model = new ScriptedModel((i, prior) => {
    if (i === 0) return [action("sec_fetch_document", { url: source })];
    if (i === 1) {
      const documentId = (prior[0] as { data: { documentId: string } }).data.documentId;
      return [
        action("sec_extract_figure", { documentId, label: "SOL", measure: "sol_holdings", unit: "SOL",
          value: "200", asOf, passage }),
        action("sec_extract_figure", { documentId, label: "Shares", measure: "adjusted_common_shares",
          unit: "shares", value: "80", asOf, passage: sameDateShares }),
        action("coingecko_treasury", { entityId: "sample" }),
        action("coingecko_sol_price", {}),
      ];
    }
    const calculate = (measure: string, unit: string, expression: string, inputs: Record<string, string>) =>
      action("calculate", { label: measure, measure, unit, expression, inputs });
    if (i === 5) return [
      calculate("implied_share_count", "shares", "holdings / per_share", { holdings: "f3", per_share: "f4" }),
      calculate("implied_share_count", "shares", "(holdings + holdings) / per_share", { holdings: "f3", per_share: "f4" }),
      calculate("relative_difference", "fraction", "(holdings / per_share - filed_shares) / filed_shares",
        { holdings: "f3", per_share: "f4", filed_shares: "f2" }),
      calculate("gross_treasury_usd", "USD", "(holdings + holdings) * price", { holdings: "f1", price: "f5" }),
      calculate("gross_treasury_usd", "USD", "price * holdings", { holdings: "f1", price: "f5" }),
    ];
    return [action("submit_report", { insights: [
      ["CoinGecko implies {f6} shares with an unconfirmed share basis.", "implied_share_count", "f6"],
      ["CoinGecko reports an implied share count of {f7}.", "implied_share_count", "f7"],
      ["The relative difference in share counts was {f8}.", "relative_difference", "f8"],
      ["The treasury valuation is {f9}.", "gross_treasury_usd", "f9"],
      ["The treasury valuation estimate is {f10}.", "gross_treasury_usd", "f10"],
    ].map(([claim, measure, id]) => ({ claim, measure, figureIds: [id], period: { kind: "current" } })) })];
  });
  const upstream = otherFetch();
  const result = await runAgent({ config, profile: other, model, trigger: "on_demand",
    services: createServices(config, { now: () => now, fetch: (url, init) =>
      String(url).includes("/simple/price") ? Promise.resolve(Response.json({
        solana: { usd: 60, last_updated_at: now / 1000 },
      })) : upstream(url, init) }) });
  assert.equal(result.status, "completed");
  assert.deepEqual(result.report.insights.map(({ measure, figureIds }) => [measure, result.report.figures[figureIds[0]].value]),
    [["implied_share_count", "80"], ["gross_treasury_usd", "12000"]]);
  assert.deepEqual(result.report.droppedInsights.map(insight =>
    insight.checks?.find(check => check.check === "source_recomputation")?.evidence.mismatches.map(item => item.figureId)),
  [["f7"], ["f8"], ["f9"]]);
});

test("a current USD valuation flags an old quote and drops a future quote", async () => {
  const model = new ScriptedModel((i, prior) => {
    if (i === 0) return [action("sec_fetch_document", { url: source }), action("coingecko_sol_price", {})];
    if (i === 2) return [action("sec_extract_figure", {
      documentId: (prior[0] as { data: { documentId: string } }).data.documentId, label: "SOL", measure: "sol_holdings",
      unit: "SOL", value: "200", asOf, passage,
    })];
    if (i === 3) return [action("calculate", { label: "Estimated treasury USD", measure: "gross_treasury_usd",
      unit: "USD", expression: "holdings * price", inputs: { holdings: "f2", price: "f1" } })];
    return [action("submit_report", { insights: [
      { claim: "The issuer held {f2}.", measure: "sol_holdings", figureIds: ["f2"], period: { kind: "historical", dates: [asOf] } },
      { claim: "The gross treasury USD estimate was {f3}.", measure: "gross_treasury_usd", figureIds: ["f3"], period: { kind: "current" } },
    ] })];
  });
  const fetchedAt = new Date(now).toISOString();
  const upstream = otherFetch();
  for (const [time, ageMinutes, outcome] of [
    [now - 61 * 60_000, 61, "flag"],
    [now + 60 * 60_000, null, "unavailable"],
  ] as const) {
    const result = await runAgent({ config, profile: other, model, trigger: "on_demand",
      services: createServices(config, { now: () => now, fetch: (input, init) =>
        String(input).includes("/simple/price?") ? Promise.resolve(Response.json({
          solana: { usd: 60, last_updated_at: time / 1000 },
        })) : upstream(input, init) }),
    });
    assert.equal(result.status, "completed");
    const valuation = result.report.insights.find(insight => insight.measure === "gross_treasury_usd");
    assert.equal(!!valuation, outcome === "flag");
    assert.equal(isReport(result.report), true);
    const dropped = result.report.droppedInsights[0];
    if (outcome === "unavailable") assert.match(dropped.detail, /unavailable as a current quote/i);
    const check = (valuation?.checks ?? dropped.checks)?.find(row => row.check === "staleness");
    assert.equal(check?.outcome, outcome);
    assert.deepEqual(check.evidence.inputs.find(input => input.figureId === "f1"), {
      figureId: "f1", measuredAt: new Date(time).toISOString(), publishedAt: null, retrievedAt: fetchedAt,
      limitMinutes: 60, ageMinutes, matches: false,
    });
  }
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
  const services = createServices(config, { now: () => now, fetch: async () => Response.json({
    solana: { usd: 60, last_updated_at: now / 1000 },
  }) });
  for (const validClaim of supported) {
    const model = new ScriptedModel(i => i === 0 ? [action("coingecko_sol_price", {})] :
      [action("submit_report", { insights: [validClaim, ...unbacked].map(claim => ({
        claim, measure: "sol_usd_price", figureIds: ["f1"], period: { kind: "current" },
      })) })]);
    const result = await runAgent({ config, profile: other, model, trigger: "on_demand", services });
    assert.equal(result.status, "completed");
    assert.deepEqual(result.report.insights.map(insight => insight.claim), ["The CoinGecko SOL quote was $60 on 2026-12-10T10:00:00.000Z."]);
    assert.deepEqual(result.report.droppedInsights.map(({ claim, reason }) => [claim, reason]),
      unbacked.map(claim => [claim, "unbacked_number"]));
  }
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
