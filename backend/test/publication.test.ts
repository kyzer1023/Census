import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { benchmarkModel } from "../scripts/fixture.ts";
import { recordedDir, replayRecordings } from "../scripts/recordings.ts";
import type { AgentModel } from "../src/agent/model.ts";
import { runAgent } from "../src/agent/runtime.ts";
import { dfdvProfile } from "../src/companies/profiles.ts";
import { parseConfig } from "../src/config.ts";
import type { InsightDraft } from "../src/report/types.ts";
import { isReport } from "../src/report/validate.ts";
import { createServices } from "../src/tools/services.ts";

const capture = JSON.parse(readFileSync(new URL("capture.json", recordedDir), "utf8"));
const config = parseConfig({ DFDVSOL_STAKE_POOL_ADDRESS: capture.poolAddress });

async function replay(options: {
  draft?: (insights: InsightDraft[]) => void;
  calculation?: (args: { label: string; expression: string; inputs: Record<string, string> }) => void;
}) {
  const source = benchmarkModel(config.stakePoolAddress);
  const model: AgentModel = {
    identity: source.identity,
    async next(conversation) {
      const step = await source.next(conversation);
      if ("toolCalls" in step) for (const call of step.toolCalls) {
        if (call.name === "submit_report") options.draft?.((call.arguments as { insights: InsightDraft[] }).insights);
        if (call.name === "calculate") options.calculation?.(call.arguments as Parameters<NonNullable<typeof options.calculation>>[0]);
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
