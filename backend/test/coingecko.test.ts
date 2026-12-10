import assert from "node:assert/strict";
import { test } from "node:test";
import { parseConfig } from "../src/config.ts";
import type { LiveErrorCode } from "../src/report/types.ts";
import { createLiveSources } from "../src/sources/index.ts";

const key = "example-private-api-key";
const instant = Date.parse("2026-12-10T00:00:00Z");
const quoteTimestamp = 1_796_853_600;
const priceResponse = () => Response.json({ solana: { usd: 60, last_updated_at: quoteTimestamp } });

const requests = [
  { env: {}, host: "api.coingecko.com", header: null },
  { env: { COINGECKO_API_TIER: "pro" }, host: "api.coingecko.com", header: null },
  { env: { COINGECKO_API_KEY: key }, host: "api.coingecko.com", header: "x-cg-demo-api-key" },
  {
    env: { COINGECKO_API_KEY: key, COINGECKO_API_TIER: "pro" },
    host: "pro-api.coingecko.com",
    header: "x-cg-pro-api-key",
  },
];

for (const { env, host, header } of requests) {
  const tier = env.COINGECKO_API_TIER ?? "demo";
  test(`CoinGecko ${tier} mode reads its quote from ${host} with ${header ?? "no API key"}`, async () => {
    const calls: Request[] = [];
    const sources = createLiveSources(parseConfig(env), {
      fetch: async (input, init) => {
        calls.push(new Request(input, init));
        return priceResponse();
      },
      now: () => instant,
    });
    const result = await sources.solPrice();
    assert.equal(calls.length, 1);
    const [call] = calls;
    const url = new URL(call.url);
    assert.equal(url.href, `https://${host}/api/v3/simple/price?ids=solana&vs_currencies=usd&include_last_updated_at=true`);
    assert.equal(call.headers.get("x-cg-demo-api-key"), header === "x-cg-demo-api-key" ? key : null);
    assert.equal(call.headers.get("x-cg-pro-api-key"), header === "x-cg-pro-api-key" ? key : null);
    assert.equal(call.redirect, "manual");
    assert.equal(result.status, "ok");
    assert.equal(result.fetchedAt, "2026-12-10T00:00:00.000Z");
    assert.equal(result.data.solUsd, 60);
    assert.equal(result.data.quotedAt, new Date(quoteTimestamp * 1000).toISOString());
    assert.equal(result.data.estimatedGrossTreasuryUsd.holdingsAsOf, "2026-12-04");
    assert.equal(result.data.estimatedGrossTreasuryUsd.usd, 158_023_020);
    assert.ok(result.data.sourceIds.includes("dfdv-treasury-update"));
    assert.ok(!JSON.stringify(result).includes(key));
  });
}

const failures: { label: string; fetch: typeof fetch; code: LiveErrorCode }[] = [
  { label: "rate limits", fetch: async () => new Response(key, { status: 429 }), code: "rate_limited" },
  { label: "HTTP failures", fetch: async () => new Response(key, { status: 503 }), code: "http_error" },
  { label: "invalid JSON", fetch: async () => new Response(`malformed ${key}`), code: "invalid_response" },
  { label: "missing quote time", fetch: async () => Response.json({ solana: { usd: 60 } }), code: "invalid_response" },
  { label: "network failures", fetch: async () => { throw new Error(key); }, code: "network_error" },
  { label: "timeouts", fetch: () => new Promise(() => {}), code: "timeout" },
];

for (const { label, fetch, code } of failures) {
  test(`CoinGecko maps ${label} to ${code}`, async () => {
    const sources = createLiveSources(parseConfig({ COINGECKO_API_KEY: key }), {
      fetch, now: () => instant, timeoutMs: 20,
    });
    const result = await sources.solPrice();
    assert.equal(result.status, "unavailable");
    assert.equal(result.error.code, code);
    assert.equal(result.checkedAt, "2026-12-10T00:00:00.000Z");
    assert.ok(!JSON.stringify(result).includes(key));
  });
}

test("concurrent reads share a quote and successful TTL starts at settlement", async () => {
  let time = instant;
  let calls = 0;
  const upstream = Promise.withResolvers<Response>();
  const sources = createLiveSources(parseConfig({}), {
    fetch: () => {
      calls += 1;
      return calls === 1 ? upstream.promise : Promise.resolve(priceResponse());
    },
    now: () => time,
  });
  const first = sources.solPrice();
  const concurrent = sources.solPrice();
  assert.equal(calls, 1);
  time += 2_000;
  upstream.resolve(priceResponse());
  const firstQuote = await first;
  assert.equal(firstQuote.status, "ok");
  assert.deepEqual(await concurrent, firstQuote);
  time += 59_999;
  assert.deepEqual(await sources.solPrice(), firstQuote);
  assert.equal(calls, 1);
  time += 1;
  const refreshed = await sources.solPrice();
  assert.equal(refreshed.status, "ok");
  assert.notEqual(refreshed.fetchedAt, firstQuote.fetchedAt);
  assert.equal(calls, 2);
});

test("a cached failure expires after 15 seconds and can recover", async () => {
  let time = instant;
  let calls = 0;
  const sources = createLiveSources(parseConfig({}), {
    fetch: async () => ++calls === 1 ? new Response(null, { status: 429 }) : priceResponse(),
    now: () => time,
  });
  const failure = await sources.solPrice();
  assert.equal(failure.status, "unavailable");
  time += 14_999;
  assert.deepEqual(await sources.solPrice(), failure);
  assert.equal(calls, 1);
  time += 1;
  assert.equal((await sources.solPrice()).status, "ok");
  assert.equal(calls, 2);
});
