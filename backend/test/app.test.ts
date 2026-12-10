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
import { parseConfig } from "../src/config.ts";
import { buildReport } from "../src/report/build.ts";
import { createLiveSources } from "../src/sources/index.ts";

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

test("health and preflight skip upstream calls and the report survives both providers failing", async (t) => {
  const secret = "example-private-coingecko-key";
  const calls: string[] = [];
  const sources = createLiveSources(parseConfig({ COINGECKO_API_KEY: secret }), {
    fetch: async (url) => {
      calls.push(String(url));
      if (String(url).includes("coingecko.com")) return new Response(secret, { status: 429 });
      throw new Error(secret);
    },
  });
  const { url } = await listen(t, createHandler({ sources }));

  const health = await fetch(url + "/health");
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "ok" });
  assert.equal((await fetch(url + "/health", { method: "HEAD" })).status, 200);
  assert.equal(calls.length, 0);

  const reportUrl = url + "/api/reports/dfdv";
  const options = await fetch(reportUrl, { method: "OPTIONS" });
  assert.equal(options.status, 204);
  assert.equal(options.headers.get("access-control-allow-origin"), "*");
  assert.equal(options.headers.get("access-control-allow-methods"), "GET, HEAD, OPTIONS");
  assert.equal(calls.length, 0);

  const response = await fetch(reportUrl);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.equal(calls.length, 2);
  const body = await response.text();
  assert.ok(!body.includes(secret));
  const { historical, live } = JSON.parse(body);
  assert.deepEqual(historical, (await buildReport(sources)).historical);
  assert.equal(live.solPrice.status, "unavailable");
  assert.equal(live.solPrice.error.code, "rate_limited");
  assert.equal(live.stakePool.status, "unavailable");
  assert.equal(live.stakePool.error.code, "network_error");

  const head = await fetch(reportUrl, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(await head.text(), "");
  assert.equal(calls.length, 2);

  const unknown = await fetch(url + "/api/other");
  assert.equal(unknown.status, 404);
  assert.equal(unknown.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual(await unknown.json(), { error: "Not found" });
  const post = await fetch(reportUrl, { method: "POST" });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("allow"), "GET, HEAD, OPTIONS");
  assert.deepEqual(await post.json(), { error: "Method not allowed" });
});

test("unexpected report errors produce generic JSON with CORS", async (t) => {
  const failingSource = async () => { throw new Error("unexpected private detail"); };
  const { url } = await listen(t, createHandler({
    sources: { solPrice: failingSource, stakePool: failingSource },
  }));
  const response = await fetch(url + "/api/reports/dfdv");
  assert.equal(response.status, 500);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual(await response.json(), { error: "Internal server error" });
});

test("serves the export's files, route fallbacks, and 404 page within the static directory", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "census-static-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const staticDir = join(root, "site");
  const privateDir = join(root, "private");
  await Promise.all([
    mkdir(join(staticDir, "guide"), { recursive: true }),
    mkdir(join(staticDir, "api"), { recursive: true }),
    mkdir(privateDir),
  ]);
  await Promise.all([
    writeFile(join(staticDir, "index.html"), "<h1>Home</h1>"),
    writeFile(join(staticDir, "about.html"), "<h1>About</h1>"),
    writeFile(join(staticDir, "route.html"), "<h1>Route</h1>"),
    writeFile(join(staticDir, "guide", "index.html"), "<h1>Guide</h1>"),
    writeFile(join(staticDir, "+not-found.html"), "<h1>Missing</h1>"),
    writeFile(join(staticDir, "style.css"), "body { color: black; }"),
    writeFile(join(staticDir, "health.html"), "<h1>Static health</h1>"),
    writeFile(join(staticDir, "api", "other.html"), "<h1>Static API</h1>"),
    writeFile(join(privateDir, "hidden.txt"), "private"),
  ]);
  await symlink(privateDir, join(staticDir, "linked"), "junction");
  const sources = createLiveSources(parseConfig({}));
  const { port, url } = await listen(t, createHandler({ sources, staticDir }));

  for (const [path, body] of [
    ["/", "<h1>Home</h1>"],
    ["/about?from=test", "<h1>About</h1>"],
    ["/route/", "<h1>Route</h1>"],
    ["/guide/", "<h1>Guide</h1>"],
  ]) {
    const response = await fetch(url + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8");
    assert.equal(await response.text(), body);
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
