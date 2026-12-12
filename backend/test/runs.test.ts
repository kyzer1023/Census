import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate as nextTick } from "node:timers/promises";
import { ScriptedModel } from "../src/agent/model.ts";
import type { AgentModel } from "../src/agent/model.ts";
import { createDirectory } from "../src/companies/directory.ts";
import { dfdvCompany } from "../src/companies/profiles.ts";
import { parseConfig } from "../src/config.ts";
import { isReport } from "../src/report/validate.ts";
import { createRunner } from "../src/runs/runner.ts";
import { startScheduler } from "../src/runs/scheduler.ts";
import { createStore } from "../src/runs/store.ts";
import { createServices } from "../src/tools/services.ts";
import { benchmarkModel } from "../scripts/fixture.ts";
import { replayRecordings } from "../scripts/recordings.ts";

const now = Date.parse("2026-12-10T19:34:05.000Z");
const config = parseConfig({});
const read = async () => {
  const saved: unknown = JSON.parse(await readFile(new URL("../fixtures/dfdv-report.json", import.meta.url), "utf8"));
  assert.ok(isReport(saved));
  return saved;
};
const quoteOnly = new ScriptedModel(i => i === 0 ?
  [{ name: "coingecko_sol_price", arguments: {} }] :
  [{ name: "submit_report", arguments: { insights: [
    { claim: "The SOL quote is {f1}.", measure: "sol_usd_price", figureIds: ["f1"], period: { kind: "current" } },
  ] } }]);
const quote = () => Response.json({ solana: { usd: 60, last_updated_at: now / 1000 } });
const successful = benchmarkModel(config.stakePoolAddress);
const replay = replayRecordings(config.solanaRpcUrl);

test("last completed report survives a failed run and survives a process restart", async t => {
  const root = await mkdtemp(join(tmpdir(), "census-store-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixture = await read();
  let clock = now;
  let offline = true;
  const services = createServices(config, { now: () => clock, fetch: async (url, init) =>
    offline ? new Response(null, { status: 503 }) : replay(url, init) });
  const directory = createDirectory(config, services);
  const store = await createStore(fixture, root);
  const model: AgentModel = { identity: successful.identity, next: conversation =>
    offline ? quoteOnly.next(conversation) : successful.next(conversation) };
  const runner = createRunner({ model, config, directory, services, store });
  assert.equal(store.response(dfdvCompany).lastRunStatus, "never_run");
  const first = await runner.run("dfdv", "on_demand");
  assert.equal(first.status, "accepted");
  const failedFirst = await first.finished;
  assert.equal(failedFirst.lastRunStatus, "failed");
  assert.equal(failedFirst.lastRunError?.code, "no_insights");
  assert.equal(failedFirst.usingFixture, true);
  assert.deepEqual(failedFirst.unavailableTools.map(tool => tool.tool), ["coingecko_price"]);

  clock += 16_000;
  offline = false;
  const second = await runner.run("dfdv", "schedule");
  assert.equal(second.status, "accepted");
  assert.equal(store.response(dfdvCompany).lastRunStatus, "running");
  assert.equal(store.response(dfdvCompany).usingFixture, true);
  assert.deepEqual(store.response(dfdvCompany).unavailableTools.map(tool => tool.tool), ["coingecko_price"]);
  assert.equal((await runner.run("dfdv", "on_demand")).status, "busy");
  const completed = await second.finished;
  assert.equal(completed.lastRunStatus, "completed");
  assert.equal(completed.lastRunError, null);
  assert.equal(completed.usingFixture, false);
  assert.equal(completed.report?.run.trigger, "schedule");
  assert.equal(completed.report?.insights.length, 4);

  const partial = await createRunner({ model: quoteOnly, config, directory, services, store }).run("dfdv", "on_demand");
  assert.equal(partial.status, "accepted");
  const retained = await partial.finished;
  assert.equal(retained.lastRunStatus, "failed");
  assert.match(retained.lastRunError!.message, /company-specific/);
  assert.equal(retained.report?.reportId, completed.report?.reportId);

  clock += 61_000;
  offline = true;
  const third = await runner.run("dfdv", "on_demand");
  assert.equal(third.status, "accepted");
  const failedAgain = await third.finished;
  assert.equal(failedAgain.lastRunStatus, "failed");
  assert.equal(failedAgain.lastRunAt, new Date(clock).toISOString());
  assert.equal(failedAgain.lastRunFinishedAt, new Date(clock).toISOString());
  assert.equal(failedAgain.report?.reportId, completed.report?.reportId);

  await writeFile(join(root, "other.json"), '{"latest":{"status":"completed"}}');
  const reopened = await createStore(fixture, root);
  assert.equal(reopened.response(dfdvCompany).report?.reportId, completed.report?.reportId);
  assert.deepEqual(reopened.response(dfdvCompany).unavailableTools, failedAgain.unavailableTools);
  assert.equal(reopened.response(dfdvCompany).lastRunStatus, "failed");
  assert.equal(reopened.companies().length, 1);
});

test("restoring a saved report keeps only persisted badges that still match the registry", async t => {
  const root = await mkdtemp(join(tmpdir(), "census-store-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const report = await read();
  report.run.trigger = "on_demand";
  const [matching, lost, mismatched] = Object.values(report.figures).filter(figure => figure.verification.status === "verified");
  const original = matching.verification;
  assert.equal(original.status, "verified");
  lost.verification = { status: "unverified" };
  mismatched.verification = { ...original, note: "Obsolete registry note" };
  const unlisted = Object.values(report.figures).find(figure => figure.kind === "derived");
  assert.ok(unlisted);
  unlisted.verification = original;
  const repeated = { ...matching, id: "f999" };
  report.figures[repeated.id] = repeated;
  report.toolCalls.find(call => call.id === matching.callId)!.figureIds.push(repeated.id);
  report.insights[0].figureIds.push(repeated.id);
  report.insights[0].checks.find(check => check.check === "source_recomputation")!.figureIds.push(repeated.id);
  await writeFile(join(root, "dfdv.json"), JSON.stringify({
    report, latest: { startedAt: report.run.startedAt, finishedAt: report.run.finishedAt,
      status: "completed", error: null, unavailableTools: [] },
  }));
  const reopened = await createStore(null, root);
  const saved = reopened.response(dfdvCompany).report;
  assert.ok(saved);
  assert.deepEqual(saved.figures[matching.id].verification, original);
  for (const figure of [lost, mismatched, unlisted, repeated]) {
    assert.deepEqual(saved.figures[figure.id].verification, { status: "unverified" });
  }
});

test("restore ignores stale cross-source passes and reports with legacy timestamp semantics", async t => {
  const root = await mkdtemp(join(tmpdir(), "census-store-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixture = await read();
  for (const legacy of [true, false]) {
    const report = structuredClone(fixture);
    report.run.trigger = "schedule";
    if (legacy) {
      Reflect.deleteProperty(report.figures.f1, "retrievedAt");
    } else {
      const cross = report.insights[0].checks.find(check => check.check === "cross_source")!;
      const earlier = cross.evidence.comparisons.find(row => row.basis === "carried_forward")!;
      earlier.basis = "exact_date";
      earlier.outcome = "pass";
      earlier.otherDate = earlier.filingDate;
    }
    await writeFile(join(root, "dfdv.json"), JSON.stringify({
      report, latest: { startedAt: report.run.startedAt, finishedAt: report.run.finishedAt,
        status: "completed", error: null, unavailableTools: [] },
    }));
    const reopened = await createStore(fixture, root);
    assert.equal(reopened.response(dfdvCompany).usingFixture, true);
    assert.equal(reopened.response(dfdvCompany).lastRunStatus, "never_run");
  }
});

test("scheduler starts DFDV first, runs sequentially, and aborts the active company on stop", async (t) => {
  const seen: string[] = [];
  const startedDfdv = Promise.withResolvers<void>();
  const startedSample = Promise.withResolvers<void>();
  const sampleStopped = Promise.withResolvers<void>();
  const releaseDfdv = Promise.withResolvers<void>();
  const services = createServices(config, { now: () => now, fetch: async (input) => {
    const url = String(input);
    if (url.includes("/entities/list")) return Response.json([{ id: "abc", symbol: "ABC.US" }]);
    if (url.includes("/companies/public_treasury/solana")) return Response.json({
      companies: [{ symbol: "ABC.US", name: "Sample Company", total_holdings: 4000000 }],
    });
    return replay(input);
  } });
  const directory = createDirectory(config, services);
  const store = await createStore(await read());
  const model: AgentModel = {
    identity: successful.identity,
    async next(conversation, _tools, signal) {
      if (conversation.input[0].content === "Research Sample Company and submit a report.") {
        seen.push("abc-us");
        startedSample.resolve();
        await new Promise<void>(resolve => signal.addEventListener("abort", () => resolve(), { once: true }));
        sampleStopped.resolve();
        return { output: [], text: "" };
      }
      if (conversation.input.length === 1) {
        seen.push("dfdv");
        startedDfdv.resolve();
        await releaseDfdv.promise;
      }
      return successful.next(conversation);
    },
  };
  const runner = createRunner({ model, config, directory, services, store });
  const scheduled: { callback: () => void; delay: number }[] = [];
  const timers = {
    setTimeout(callback: () => void, delay: number) {
      scheduled.push({ callback, delay });
      return setTimeout(() => {}, 30_000);
    },
    clearTimeout,
  };
  const disabled = startScheduler({ agentScheduleMinutes: 0, agentMaxCompanies: 10 }, directory, runner, timers);
  disabled();
  assert.equal(scheduled.length, 0);
  const stop = startScheduler(config, directory, runner, timers);
  t.after(() => { releaseDfdv.resolve(); stop(); });
  assert.equal(scheduled[0].delay, 0);
  scheduled[0].callback();
  await startedDfdv.promise;
  assert.deepEqual(seen, ["dfdv"]);
  assert.equal(store.response(dfdvCompany).lastRunStatus, "running");
  releaseDfdv.resolve();
  await startedSample.promise;
  assert.equal(store.response(dfdvCompany).lastRunStatus, "completed");
  assert.deepEqual(seen, ["dfdv", "abc-us"]);
  stop();
  await sampleStopped.promise;
  await nextTick();
  const sample = await directory.find("abc-us");
  assert.ok(sample);
  assert.equal(store.response(sample.company).lastRunError?.code, "run_timeout");
  assert.equal(scheduled.length, 1);
});

test("scheduled batches prioritize never-run companies, then rotate by the oldest run", async t => {
  let clock = now;
  const seen: string[] = [];
  const services = createServices(config, { now: () => clock, fetch: async input => {
    const url = String(input);
    if (url.includes("/entities/list")) return Response.json([]);
    if (url.includes("/companies/public_treasury/solana")) return Response.json({ companies: [
      { symbol: "RECENT.US", name: "Recent", total_holdings: 30 },
      { symbol: "OLDER.US", name: "Older", total_holdings: 20 },
      { symbol: "NEVER.US", name: "Never", total_holdings: 10 },
    ] });
    return quote();
  } });
  const directory = createDirectory(config, services);
  const store = await createStore(null);
  for (const [id, offset] of [["recent-us", 1_000], ["older-us", 2_000]] as const) {
    const at = new Date(now - offset).toISOString();
    await store.finish(id, { startedAt: at, finishedAt: at, status: "failed",
      error: { code: "llm_error", message: "Model error" }, unavailableTools: [] }, null);
  }
  const model: AgentModel = {
    identity: successful.identity,
    next(conversation) {
      if (conversation.input.length === 1) seen.push(String(conversation.input[0].content));
      return quoteOnly.next(conversation);
    },
  };
  const runner = createRunner({ model, config, directory, services, store });
  const callbacks: (() => void)[] = [];
  let scheduled = Promise.withResolvers<void>();
  const stop = startScheduler({ ...config, agentMaxCompanies: 2 }, directory, runner, {
    setTimeout(callback) {
      callbacks.push(callback);
      scheduled.resolve();
      return setTimeout(() => {}, 30_000);
    },
    clearTimeout,
  });
  t.after(stop);
  for (const [i, name] of ["Never", "Older", "Recent"].entries()) {
    clock += 1_000;
    scheduled = Promise.withResolvers<void>();
    callbacks[i]();
    await scheduled.promise;
    assert.deepEqual(seen.slice(i * 2), [
      "Research DeFi Development Corp. and submit a report.", "Research " + name + " and submit a report.",
    ]);
  }
});
