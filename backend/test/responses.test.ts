import assert from "node:assert/strict";
import { test } from "node:test";
import { parseConfig } from "../src/config.ts";
import { ScriptedModel } from "../src/agent/model.ts";
import { ProviderError, ResponsesApiModel } from "../src/agent/responses.ts";
import { runAgent } from "../src/agent/runtime.ts";
import { dfdvProfile } from "../src/companies/profiles.ts";
import { createServices } from "../src/tools/services.ts";
import { modelTools } from "../src/tools/schema.ts";

const config = parseConfig({
  LLM_BASE_URL: "http://127.0.0.1:9090/v1/",
  LLM_API_KEY: "private-provider-key",
  LLM_HTTP_HEADERS: '{"x-authorization-actor":"private-header-value","X-Client-Version":"1"}',
});
const signal = new AbortController().signal;
const reasoning = { type: "reasoning", id: "rs_1", summary: [], encrypted_content: "opaque-content" };
const functionCall = (name: string, args: object, id: string) =>
  ({ type: "function_call", name, call_id: id, arguments: JSON.stringify(args) });

test("provider defaults and validation preserve header values only in configuration", () => {
  const defaults = parseConfig({});
  assert.equal(defaults.llmBaseUrl, "https://codex.dexai.link/v1");
  assert.equal(defaults.llmModel, "gpt-6-luna");
  assert.equal(defaults.llmApiKey, undefined);
  assert.deepEqual(config.llmHttpHeaders, { "x-authorization-actor": "private-header-value", "x-client-version": "1" });
  for (const raw of [
    "[]", '["private"]', '{"other":{"private":"data"}}', '{"other":123}', '{"other":null}',
    '{"Bad Header":"private"}', '{"x-test":"private\\r\\n"}', '{"x-test":"private\\u0000"}',
    '{"AUTHORIZATION":"private"}', '{"Content-Type":"private"}', '{"Connection":"private"}',
  ]) {
    assert.throws(() => parseConfig({ LLM_HTTP_HEADERS: raw }), (error: Error) =>
      error.message.includes("LLM_HTTP_HEADERS") && !error.message.includes("private"));
  }
  for (const url of ["http://example.com", "https://user:private@example.com", "https://example.com/#private",
    "https://example.com/?key=private"]) {
    assert.throws(() => parseConfig({ LLM_BASE_URL: url }), /^Error: LLM_BASE_URL/);
  }
});

test("stateless Responses requests echo reasoning and calls with matching results and keep secrets out of reports", async () => {
  const requests: Record<string, unknown>[] = [];
  const call = functionCall("coingecko_sol_price", {}, "price");
  const forbidden = functionCall("sec_fetch_document", { url: "private-header-value/private-provider-key" }, "bad");
  const fakeModel = new ResponsesApiModel(config, { fetcher: async (url, init) => {
    assert.equal(url, "http://127.0.0.1:9090/v1/responses");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("authorization"), "Bearer private-provider-key");
    assert.equal(headers.get("x-authorization-actor"), "private-header-value");
    assert.equal(headers.get("x-client-version"), "1");
    assert.equal(init?.redirect, "manual");
    const request = JSON.parse(String(init?.body));
    assert.equal(request.model, "gpt-6-luna");
    assert.equal(request.service_tier, "default");
    assert.equal(request.store, false);
    assert.equal(request.previous_response_id, undefined);
    assert.deepEqual(request.include, ["reasoning.encrypted_content"]);
    assert.ok(request.tools.some((tool: { name: string }) => tool.name === "calculate"));
    requests.push(request);
    return Response.json({ output: requests.length === 1 ? [reasoning, call, forbidden] : [
      functionCall("submit_report", { insights: [
        { claim: "The SOL quote was {f1}.", measure: "sol_usd_price", figureIds: ["f1"], period: { kind: "current" } },
        { claim: "private-provider-key", measure: "sol_usd_price", figureIds: ["f1"], period: { kind: "current" } },
      ] }, "done"),
    ] });
  } });
  const now = Date.parse("2026-12-10T10:00:00Z");
  const services = createServices(config, { now: () => now, fetch: async () =>
    Response.json({ solana: { usd: 60, last_updated_at: now / 1000 } }) });
  const result = await runAgent({ config, model: fakeModel, profile: dfdvProfile(config), services, trigger: "on_demand" });
  assert.equal(result.status, "completed");
  assert.equal(result.report.insights[0].claim, "The CoinGecko SOL quote was $60 on 2026-12-10T10:00:00.000Z.");
  assert.equal(result.report.droppedInsights[0].reason, "invalid");
  assert.equal(result.report.toolCalls[1].status, "invalid");
  assert.doesNotMatch(JSON.stringify(result), /private-provider-key|private-header-value|opaque-content/);
  const input = requests[1].input;
  assert.ok(Array.isArray(input));
  assert.deepEqual(input.slice(1, 4), [reasoning, call, forbidden]);
  assert.equal(input[4].type, "function_call_output");
  assert.equal(input[4].call_id, "price");
  assert.equal(JSON.parse(input[4].output).figures[0].id, "f1");
  assert.equal(input[5].call_id, "bad");
});

test("reports suppress configured credentials but allow short header and RPC query values in prose", async () => {
  const rpc = "https://rpc.example/?tier=trial&key=private%2Drpc%2Dquery";
  const config = parseConfig({
    LLM_API_KEY: "llkey",
    COINGECKO_API_KEY: "cgkey",
    AGENT_ADMIN_TOKEN: "private-admin-key",
    LLM_HTTP_HEADERS: '{"x-client-mode":"demo","x-provider-key":"private-header"}',
    SOLANA_RPC_URL: rpc,
  });
  const sensitive = ["llkey", "cgkey", "private-admin-key", "private-header", "private-rpc-query", rpc];
  const supported = "The demo returned a trial quote of {f1}.";
  const insights = [supported, ...sensitive.map(value => `The quote with ${value} was {f1}.`)].map(claim => ({
    claim, measure: "sol_usd_price", figureIds: ["f1"], period: { kind: "current" },
  }));
  const model = new ScriptedModel(i => i === 0 ? [{ name: "coingecko_sol_price", arguments: {} }] :
    [{ name: "submit_report", arguments: { insights } }]);
  const now = Date.parse("2026-12-10T10:00:00Z");
  const services = createServices(config, { now: () => now, fetch: async () =>
    Response.json({ solana: { usd: 60, last_updated_at: now / 1000 } }) });
  const result = await runAgent({ config, model, profile: dfdvProfile(config), services, trigger: "on_demand" });
  assert.equal(result.status, "completed");
  assert.deepEqual(result.report.insights.map(insight => insight.claim), ["The CoinGecko SOL quote was $60 on 2026-12-10T10:00:00.000Z."]);
  assert.deepEqual(result.report.droppedInsights.map(({ claim, reason }) => [claim, reason]),
    sensitive.map(() => ["", "invalid"]));
  const published = JSON.stringify(result);
  for (const value of sensitive) assert.ok(!published.includes(value));
});

test("the admin token requires at least sixteen visible ASCII characters", () => {
  for (const value of ["short", "1234567890abcde", "1234567890abcde\t!", "1234567890abcdeé"]) {
    assert.throws(() => parseConfig({ AGENT_ADMIN_TOKEN: value }), (error: Error) =>
      error.message.includes("AGENT_ADMIN_TOKEN") && !error.message.includes(value));
  }
  assert.equal(parseConfig({ AGENT_ADMIN_TOKEN: "1234567890abcdef" }).agentAdminToken, "1234567890abcdef");
});

test("the provider retries transient and network failures and maps permanent failures without exposing bodies", async () => {
  let attempts = 0;
  const retry = new ResponsesApiModel(config, {
    retryDelayMs: 1, fetcher: async () => {
      attempts++;
      if (attempts === 1) throw new Error("private-provider-key");
      if (attempts === 2) return new Response("private-header-value", { status: 429 });
      return Response.json({ output: [{ type: "unknown" },
        { type: "message", content: [{ type: "output_text", text: "Done" }] }] });
    },
  });
  const conversation = { instructions: "Research.", input: [] };
  const result = await retry.next(conversation, modelTools, signal);
  assert.ok("text" in result);
  assert.equal(result.text, "Done");
  assert.equal(attempts, 3);

  for (const [httpStatus, code, count] of [[401, "unauthorized", 1], [429, "rate_limited", 3], [502, "http_error", 3]] as const) {
    attempts = 0;
    const provider = new ResponsesApiModel(config, { retryDelayMs: 1, fetcher: async () => {
      attempts++;
      return new Response("private-provider-key private-header-value", { status: httpStatus });
    } });
    await assert.rejects(provider.next(conversation, modelTools, signal), error =>
      error instanceof ProviderError && error.code === code && !/private-/.test(error.stack ?? ""));
    assert.equal(attempts, count);
  }
  const malformed = new ResponsesApiModel(config, { fetcher: async () => new Response("private-provider-key") });
  await assert.rejects(malformed.next(conversation, modelTools, signal), { code: "invalid_response" });
});

test("a request deadline aborts a stalled provider and returns a fixed timeout", async () => {
  const signals: (AbortSignal | null | undefined)[] = [];
  const keepAlive = setTimeout(() => {}, 1_000);
  try {
    const provider = new ResponsesApiModel(config, { timeoutMs: 5, retryDelayMs: 1, fetcher: (_input, init) => {
      signals.push(init?.signal);
      return new Promise(() => {});
    } });
    await assert.rejects(provider.next({ instructions: "Research.", input: [] }, modelTools, signal), { code: "timeout" });
    assert.equal(signals.length, 3);
    assert.ok(signals.every(requestSignal => requestSignal?.aborted));
  } finally {
    clearTimeout(keepAlive);
  }
});
