import assert from "node:assert/strict";
import { test } from "node:test";
import { parseConfig } from "../src/config.ts";
import type { ToolErrorCode } from "../src/report/types.ts";
import { createServices } from "../src/tools/services.ts";

const key = "example-private-api-key";
const instant = Date.parse("2026-12-10T00:00:00Z");
const quoteTimestamp = 1_796_853_600;
const priceResponse = () => Response.json({ solana: { usd: 60, last_updated_at: quoteTimestamp } });

test("CoinGecko history uses UTC dates and retains only HTTPS disclosure URLs", async () => {
  const rows = [
    ["2026-08-13T00:30:00+02:00", 2, "https://example.com/filing"],
    ["2026-08-14T00:30:00Z", 3, "http://example.com/filing"],
    ["2026-08-15T00:30:00Z", 4, "https://"],
  ] as const;
  const sources = createServices(parseConfig({}), { fetch: async () => Response.json({
    transactions: rows.map(([date, holding_balance, source_url]) => ({
      coin_id: "solana", date: Date.parse(date), holding_balance, source_url,
    })),
  }) });
  const result = await sources.gecko.history("defi-dev");
  assert.equal(result.status, "ok");
  assert.deepEqual(result.data, [
    { date: "2026-08-15", holdings: 4, sourceUrl: null },
    { date: "2026-08-14", holdings: 3, sourceUrl: null },
    { date: "2026-08-12", holdings: 2, sourceUrl: "https://example.com/filing" },
  ]);
});

test("the CoinGecko entity list reads successive pages through the last partial page", async () => {
  const pages: string[] = [];
  const firstPage = Array.from({ length: 250 }, (_, i) => ({ id: "entity-" + i, symbol: "E" + i }));
  const lastPage = [{ id: "upexi", symbol: "UPXI.US" }, { id: "solana-company", symbol: "HSDT.US" }];
  const services = createServices(parseConfig({}), { fetch: async (input) => {
    const url = new URL(String(input));
    pages.push(url.search);
    return Response.json(url.searchParams.get("page") === "2" ? lastPage : firstPage);
  } });
  const result = await services.gecko.entities();
  assert.equal(result.status, "ok");
  assert.deepEqual(result.data, [...firstPage, ...lastPage]);
  assert.deepEqual(pages, ["?page=1&per_page=250", "?page=2&per_page=250"]);
});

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
    const sources = createServices(parseConfig(env), {
      fetch: async (input, init) => {
        calls.push(new Request(input, init));
        return priceResponse();
      },
      now: () => instant,
    });
    const result = await sources.gecko.price();
    assert.equal(calls.length, 1);
    const [call] = calls;
    const url = new URL(call.url);
    assert.equal(url.href, `https://${host}/api/v3/simple/price?ids=solana&vs_currencies=usd&include_last_updated_at=true`);
    assert.equal(call.headers.get("x-cg-demo-api-key"), header === "x-cg-demo-api-key" ? key : null);
    assert.equal(call.headers.get("x-cg-pro-api-key"), header === "x-cg-pro-api-key" ? key : null);
    assert.equal(call.redirect, "manual");
    assert.equal(result.status, "ok");
    assert.equal(result.fetchedAt, "2026-12-10T00:00:00.000Z");
    assert.equal(result.data.usd, 60);
    assert.equal(result.data.quotedAt, new Date(quoteTimestamp * 1000).toISOString());
    assert.ok(!JSON.stringify(result).includes(key));
  });
}

const failures: { label: string; fetch: typeof fetch; code: ToolErrorCode }[] = [
  { label: "rate limits", fetch: async () => new Response(key, { status: 429 }), code: "rate_limited" },
  { label: "HTTP failures", fetch: async () => new Response(key, { status: 503 }), code: "http_error" },
  { label: "invalid JSON", fetch: async () => new Response(`malformed ${key}`), code: "invalid_response" },
  { label: "missing quote time", fetch: async () => Response.json({ solana: { usd: 60 } }), code: "invalid_response" },
  { label: "network failures", fetch: async () => { throw new Error(key); }, code: "network_error" },
  { label: "timeouts", fetch: () => new Promise(() => {}), code: "timeout" },
];

for (const { label, fetch, code } of failures) {
  test(`CoinGecko maps ${label} to ${code}`, async () => {
    const sources = createServices(parseConfig({ COINGECKO_API_KEY: key }), {
      fetch, now: () => instant, timeoutMs: 20,
    });
    const result = await sources.gecko.price();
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
  const sources = createServices(parseConfig({}), {
    fetch: () => {
      calls += 1;
      return calls === 1 ? upstream.promise : Promise.resolve(priceResponse());
    },
    now: () => time,
  });
  const first = sources.gecko.price();
  const concurrent = sources.gecko.price();
  assert.equal(calls, 1);
  time += 2_000;
  upstream.resolve(priceResponse());
  const firstQuote = await first;
  assert.equal(firstQuote.status, "ok");
  assert.deepEqual(await concurrent, firstQuote);
  time += 59_999;
  assert.deepEqual(await sources.gecko.price(), firstQuote);
  assert.equal(calls, 1);
  time += 1;
  const refreshed = await sources.gecko.price();
  assert.equal(refreshed.status, "ok");
  assert.notEqual(refreshed.fetchedAt, firstQuote.fetchedAt);
  assert.equal(calls, 2);
});

test("a cached failure expires after 15 seconds and can recover", async () => {
  let time = instant;
  let calls = 0;
  const sources = createServices(parseConfig({}), {
    fetch: async () => ++calls === 1 ? new Response(null, { status: 429 }) : priceResponse(),
    now: () => time,
  });
  const failure = await sources.gecko.price();
  assert.equal(failure.status, "unavailable");
  time += 14_999;
  assert.deepEqual(await sources.gecko.price(), failure);
  assert.equal(calls, 1);
  time += 1;
  assert.equal((await sources.gecko.price()).status, "ok");
  assert.equal(calls, 2);
});
