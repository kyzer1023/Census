import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { benchmarkModel } from "../scripts/fixture.ts";
import { recordedDir, replayRecordings } from "../scripts/recordings.ts";
import { ScriptedModel, type AgentModel } from "../src/agent/model.ts";
import { runAgent } from "../src/agent/runtime.ts";
import { dfdvFilings, dfdvProfile } from "../src/companies/profiles.ts";
import { parseConfig } from "../src/config.ts";
import type { InsightDraft } from "../src/report/types.ts";
import { isReport } from "../src/report/validate.ts";
import { withFreshness } from "../src/report/freshness.ts";
import { filingMatch, netChange } from "../src/tools/evidence.ts";
import { renderClaim } from "../src/report/claims.ts";
import { createServices } from "../src/tools/services.ts";

const capture = JSON.parse(readFileSync(new URL("capture.json", recordedDir), "utf8"));
const config = parseConfig({ DFDVSOL_STAKE_POOL_ADDRESS: capture.poolAddress });

type Calculation = { label: string; expression: string; inputs: Record<string, string> };
async function replay(options: {
  draft?: (insights: InsightDraft[]) => void;
  calculation?: (args: Calculation) => void;
}) {
  const source = benchmarkModel(config.stakePoolAddress);
  const model: AgentModel = {
    identity: source.identity,
    async next(conversation) {
      const step = await source.next(conversation);
      if ("toolCalls" in step) for (const call of step.toolCalls) {
        if (call.name === "submit_report") options.draft?.((call.arguments as { insights: InsightDraft[] }).insights);
        if (call.name === "calculate") options.calculation?.(call.arguments as Calculation);
      }
      return step;
    },
  };
  const result = await runAgent({ config, profile: dfdvProfile(config), model, trigger: "fixture",
    services: createServices(config, { now: () => Date.parse(capture.capturedAt), fetch: replayRecordings(config.solanaRpcUrl) }) });
  assert.equal(result.status, "completed");
  assert.ok(isReport(result.report));
  return result.report;
}

test("publication binds values to their actual dates and direction even when the draft reverses both", async () => {
  const report = await replay({ draft: ([gross, net, dollars]) => {
    const [start, end] = gross.claim.match(/\{f\d+\}/g)!;
    gross.claim = "Gross SOL per share increased from " + end + " on August 12, 2026 to " + start + " on September 30, 2026.";
    gross.figureIds.reverse();
    net.claim = net.claim.replace("rose", "fell");
    dollars.claim = "The treasury fell to {" + dollars.figureIds[0] + "} on January 1, 2026.";
  } });
  const [gross, net, dollars] = report.insights;
  assert.match(gross.claim, /fell 10\.24% from 0\.0705 on 2026-08-12 to 0\.0633 on 2026-09-30/);
  assert.match(gross.claim, /holdings rose 10\.28%.*shares rose 22\.87%/);
  assert.match(net.claim, /DFDV reported.*rose 22\.8%.*2026-08-12.*2026-09-30/);
  assert.match(dollars.claim, /2026-12-04.*\$59\.26.*2026-12-10T19:33:49/);
  assert.doesNotMatch(dollars.claim, /fell|January/);
});

test("growth uses full precision, like measures and the earlier endpoint as denominator", async () => {
  for (const expression of ["(start - end) / start", "(end - start) / end", "(start - end) / end"]) {
    const report = await replay({ calculation: args => {
      if (args.label === "Gross SOL per adjusted share change") args.expression = expression;
    } });
    assert.equal(report.insights.some(item => item.measure === "gross_sol_per_adjusted_share"), false);
    const mismatch = report.droppedInsights[0].checks?.find(row => row.check === "source_recomputation");
    assert.equal(mismatch?.outcome, "fail");
    assert.match(mismatch.evidence.mismatches[0].reason, /earlier/);
    assert.equal(report.insights.length, 3);
  }
  const sameDay = await replay({ calculation: args => {
    if (args.label === "SOL holdings growth") args.inputs.end = args.inputs.start;
  } });
  assert.equal(sameDay.insights.some(item => item.measure === "gross_sol_per_adjusted_share"), false);
  const equivalent = await replay({ calculation: args => {
    if (args.label === "Gross SOL per adjusted share change") {
      args.inputs = { b: args.inputs.end, a: args.inputs.start };
      args.expression = "(b-a)/a";
    }
  } });
  assert.match(equivalent.insights[0].claim, /fell 10\.24%/);
});

test("an extra historical date cannot turn supported endpoints into a different period", async () => {
  const report = await replay({ draft: ([gross, net]) => {
    for (const draft of [gross, net]) draft.period = { kind: "historical", dates: ["2026-01-01", "2026-08-12", "2026-09-30"] };
  } });
  assert.deepEqual(report.insights.map(i => i.measure), ["gross_treasury_usd", "pool_validator_concentration"]);
});

test("the percentage must describe SPS itself, including when the issuer reports a decline", () => {
  const dates = "August 12 and September 30, 2026";
  const read = (sentence: string) => netChange("At a constant SOL price, " + sentence, dates, "22.8", "2026-09-30");
  assert.equal(read("net SPS decreased by 22.8%.")?.verb, "fell");
  assert.equal(read("net SPS was stable while revenue rose 22.8%."), undefined);
  assert.equal(read("net SPS fell 22.8% SPS growth."), undefined);
});

test("the published share basis and nonstandard figures retain filing context", async () => {
  const report = await replay({});
  const profile = dfdvProfile(config);
  const shares = report.figures.f3;
  assert.equal(shares.kind, "input");
  const input = { ...shares, source: { ...shares.source, passage: "Class A common stock, 32,800,000 shares outstanding" } };
  assert.match(renderClaim(profile, "adjusted_common_shares", [input])!, /Class A common shares/);
  const second = { ...input, id: "f999", measuredAt: "2026-09-30",
    source: { ...input.source, passage: "Class B common stock, 32,800,000 shares outstanding" } };
  assert.equal(renderClaim(profile, "adjusted_common_shares", [input, second]), undefined);
  const debt = { ...shares, measure: "other" as const, unit: "USD" as const, value: "50000000", display: "$50,000,000",
    label: "Institutional debt outstanding", source: { ...shares.source, passage: "Institutional debt outstanding $50,000,000" } };
  assert.match(renderClaim(profile, "other", [debt])!, /institutional debt outstanding of \$50,000,000/);
  debt.source.passage = "On August 12, 2026, the Company borrowed $50,000,000 under the facility.";
  assert.match(renderClaim(profile, "other", [debt])!, /borrowed \$50,000,000/);
});

test("a table balance cannot also be used as its own share denominator", () => {
  const header = "November 27, 2026 December 4, 2026 % Change";
  const row = "SOL and SOL equivalents 2,628,799 2,633,717 NM";
  const text = header + " " + row;
  for (const passage of [row, "2,633,717"]) {
    const claim = { passage, datePassage: header, asOf: "2026-12-04", value: "2633717" };
    assert.equal(filingMatch(text, { ...claim, unit: "SOL", measure: "sol_holdings" }, [[header, row]]).dateBound, true);
    assert.equal(filingMatch(text, { ...claim, unit: "shares", measure: "adjusted_common_shares" }, [[header, row]]).dateBound, false);
  }
});

test("a newer proven issuer balance flags an otherwise fresh valuation at publication and on read", async () => {
  const report = await replay({ calculation: args => {
    if (args.label === "Estimated gross treasury USD") args.inputs.sol = "f2";
  } });
  const dollars = report.insights[2];
  const timing = dollars.checks.find(check => check.check === "staleness");
  assert.equal(timing?.outcome, "flag");
  assert.match(timing.summary, /newer filing balance dated 2026-12-04/);
  const replacement = timing.evidence.inputs.find(row => row.figureId === "f2")?.supersededBy;
  assert.ok(replacement && timing.figureIds.includes(replacement));
  assert.equal(report.figures[replacement].value, "2633717");
  const served = withFreshness(report, Date.parse(capture.capturedAt));
  assert.equal(served.insights[2].freshness?.outcome, "flag");
  assert.equal(served.insights[2].freshness?.inputs.find(row => row.figureId === "f2")?.status, "superseded");
});

test("corporate treasury wording cannot change the scope of the stake pool", async () => {
  const report = await replay({ draft: ([, , , pool]) => {
    pool.claim = "DFDV delegated {" + pool.figureIds[0] + "} of the corporate treasury to its largest validator.";
  } });
  assert.match(report.insights[3].claim, /Across the dfdvSOL pool/);
  assert.doesNotMatch(report.insights[3].claim, /corporate treasury/);
});

test("an empty revision preserves the failed check, figure and source of an omitted filing claim", async () => {
  const model = new ScriptedModel((turn, prior) => {
    if (turn === 0) return [
      { name: "coingecko_sol_price", arguments: {} },
      { name: "sec_fetch_document", arguments: { url: dfdvFilings.update } },
    ];
    if (turn === 2) return [{ name: "sec_extract_figure", arguments: {
      documentId: (prior[1] as { data: { documentId: string } }).data.documentId, label: "SOL balance",
      unit: "SOL", measure: "sol_holdings", value: "999", asOf: "2026-12-04",
      passage: "SOL and SOL equivalents 2,628,799 2,633,717 NM",
      datePassage: "November 27, 2026 December 4, 2026 % Change",
    } }];
    return [{ name: "submit_report", arguments: { insights: turn === 3 ? [
      { claim: "SOL was quoted at {f1}.", figureIds: ["f1"], measure: "sol_usd_price", period: { kind: "current" } },
      { claim: "The company held {f2}.", figureIds: ["f2"], measure: "sol_holdings", period: { kind: "current" } },
    ] : [] } }];
  });
  const result = await runAgent({ config, profile: dfdvProfile(config), model, trigger: "fixture",
    services: createServices(config, { now: () => Date.parse(capture.capturedAt), fetch: replayRecordings(config.solanaRpcUrl) }) });
  assert.equal(result.status, "completed");
  assert.ok(isReport(result.report));
  assert.equal(result.report.insights.length, 1);
  const [drop] = result.report.droppedInsights;
  assert.equal(drop.reason, "check_failed");
  assert.equal(drop.checks?.find(check => check.check === "source_recomputation")?.outcome, "fail");
  assert.equal(result.report.figures.f2.verification.status, "unverified");
  assert.ok(result.report.sources.some(source => source.url === dfdvFilings.update));
});

test("a future quote remains ineligible when resubmitted as a historical observation", async () => {
  const quote = Date.parse("2026-12-11T10:00:00Z");
  const model = new ScriptedModel(turn => turn === 0 ? [{ name: "coingecko_sol_price", arguments: {} }] :
    [{ name: "submit_report", arguments: { insights: [{
      claim: "SOL was quoted at {f1}.", figureIds: ["f1"], measure: "sol_usd_price",
      period: { kind: "historical", dates: ["2026-12-11"] },
    }] } }]);
  const result = await runAgent({ config, profile: dfdvProfile(config), model, trigger: "on_demand",
    services: createServices(config, { now: () => Date.parse(capture.capturedAt),
      fetch: async () => Response.json({ solana: { usd: 60, last_updated_at: quote / 1000 } }) }) });
  assert.equal(result.status, "failed");
  assert.equal(result.error.code, "no_insights");
});
