import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestListener, ServerResponse } from "node:http";
import type { CompanyDirectory } from "./companies/directory.ts";
import { companyIdPattern } from "./companies/profiles.ts";
import type { CompaniesResponse, InsightsResponse } from "./report/types.ts";
import { checkFigureIds, reachable } from "./report/figures.ts";
import { withFreshness } from "./report/freshness.ts";
import type { Runner } from "./runs/runner.ts";
import type { ReportStore } from "./runs/store.ts";
import { serveStatic } from "./static.ts";
import { activityFrom } from "./report/market.ts";
import type { MarketReader } from "./report/market.ts";
import { isDate } from "./tools/sec.ts";

interface HandlerDependencies {
  directory: CompanyDirectory;
  store: ReportStore;
  runner: Runner;
  market?: MarketReader;
  adminToken?: string;
  signal?: AbortSignal;
  staticDir?: string;
  now?: () => number;
}

function sendJson(response: ServerResponse, status: number, value: unknown, head: boolean) {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  response.end(head ? undefined : body);
}

function isApi(pathname: string): boolean {
  return pathname === "/health" || pathname === "/api" || pathname.startsWith("/api/");
}

function decodePath(raw: string): string | undefined {
  try {
    const pathname = decodeURIComponent(raw);
    if (!pathname.startsWith("/") || /[\\:\u0000-\u001f\u007f]/.test(pathname)) return;
    if (pathname.split("/").some((segment) => /[. ]$/.test(segment))) return;
    return pathname.replace(/\/{2,}/g, "/");
  } catch {
    return;
  }
}

const digest = (token: string) => createHash("sha256").update(token).digest();

export function createHandler({ directory, store, runner, market, adminToken, signal, staticDir, now = Date.now }: HandlerDependencies): RequestListener {
  const tokenHash = adminToken ? digest(adminToken) : undefined;

  async function companies() {
    const discovered = await directory.list();
    const entries = new Map(discovered.map(({ profile, holdings }) => [profile.company.id, { company: profile.company, holdings }]));
    for (const company of store.companies()) if (!entries.has(company.id)) entries.set(company.id, { company, holdings: null });
    return [...entries.values()];
  }

  return async (request, response) => {
    const method = request.method;
    const head = method === "HEAD";
    const raw = request.url?.split("?", 1)[0] ?? "";
    const pathname = decodePath(raw);
    const api = isApi(pathname ?? raw);
    if (api) response.setHeader("Access-Control-Allow-Origin", "*");
    const send = (status: number, value: unknown) => sendJson(response, status, value, head);
    const notFound = () => send(404, { error: "Not found" });

    try {
      if (pathname === undefined) {
        send(400, { error: "Invalid path" });
        return;
      }
      if (pathname === "/admin" || pathname.startsWith("/admin/")) {
        const adminId = /^\/admin\/runs\/([^/]+)$/.exec(pathname)?.[1];
        if (!tokenHash || !adminId || !companyIdPattern.test(adminId)) return notFound();
        if (method !== "POST") {
          response.setHeader("Allow", "POST");
          return send(405, { error: "Method not allowed" });
        }
        const header = request.headers.authorization ?? "";
        if (!header.startsWith("Bearer ") || !timingSafeEqual(digest(header.slice(7)), tokenHash)) {
          response.setHeader("WWW-Authenticate", "Bearer");
          return send(401, { error: "Unauthorized" });
        }
        const run = await runner.run(adminId, "on_demand", signal);
        switch (run.status) {
          case "accepted": return send(202, { status: "running" });
          case "busy": return send(409, { error: "A run is already in progress" });
          case "not_found": return notFound();
          case "unconfigured": return send(503, { error: "The agent is not configured" });
        }
      }

      const health = pathname === "/health";
      const directoryRoute = pathname === "/api/companies";
      const insightsRoute = pathname === "/api/insights";
      const marketId = /^\/api\/companies\/([^/]+)$/.exec(pathname)?.[1];
      const marketRoute = market && (pathname === "/api/summary" || pathname === "/api/changes" ||
        (marketId && companyIdPattern.test(marketId)));
      const reportId = pathname === "/api/reports/dfdv" ? "dfdv" :
        /^\/api\/companies\/([^/]+)\/report$/.exec(pathname)?.[1];
      if (api && !health && !directoryRoute && !insightsRoute && !marketRoute && (!reportId || !companyIdPattern.test(reportId))) return notFound();
      if (method !== "GET" && !head && !(api && method === "OPTIONS")) {
        response.setHeader("Allow", api ? "GET, HEAD, OPTIONS" : "GET, HEAD");
        return send(405, { error: "Method not allowed" });
      }
      const company = reportId
        ? (await directory.find(reportId))?.company ?? store.companies().find(item => item.id === reportId)
        : undefined;
      if (reportId && !company) return notFound();
      if (api && method === "OPTIONS") {
        response.writeHead(204, {
          Allow: "GET, HEAD, OPTIONS", "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        });
        response.end();
        return;
      }

      if (health) {
        send(200, { status: "ok" });
      } else if (marketRoute && market) {
        const query = new URLSearchParams(request.url?.split("?")[1]);
        const since = query.get("since");
        if ((query.has("coin") && query.get("coin") !== "SOL") || (since !== null && !isDate(since))) {
          return send(400, { error: "Expected SOL and a valid ISO date." });
        }
        const data = await market();
        if (!data) return send(503, { error: "CoinGecko market data unavailable." });
        if (marketId) {
          const company = data.companies.find(c => c.id === marketId);
          return company ? send(200, company) : notFound();
        }
        return send(200, pathname === "/api/summary" ? data.summary : activityFrom(data, since));
      } else if (company) {
        const response = store.response(company);
        send(200, { ...response, report: response.report && withFreshness(response.report, now()) });
      } else if (directoryRoute) {
        const evaluatedAt = now();
        const listings = (await companies()).map(({ company, holdings }) => {
          const { lastRunAt, lastRunStatus, usingFixture, report } = store.response(company);
          const checkOutcomes = { pass: 0, flag: 0, fail: 0, unavailable: 0 };
          for (const insight of report ? withFreshness(report, evaluatedAt).insights : []) {
            for (const check of insight.checks) {
              const outcome = check.check === "staleness" ? insight.freshness?.outcome ?? check.outcome : check.outcome;
              checkOutcomes[outcome]++;
            }
          }
          return { company, holdings, lastRunAt, lastRunStatus, usingFixture,
            generatedAt: report?.generatedAt ?? null, insightCount: report?.insights.length ?? 0, checkOutcomes };
        });
        send(200, { agentConfigured: runner.configured, companies: listings } satisfies CompaniesResponse);
      } else if (insightsRoute) {
        const listed = await companies();
        const evaluatedAt = now();
        const items = listed.flatMap(({ company }) => {
          const { usingFixture, report, lastRunStatus, lastRunError, unavailableTools } = store.response(company);
          if (!report) return [];
          return withFreshness(report, evaluatedAt).insights.map(insight => {
            const ids = [...insight.figureIds, ...insight.checks.flatMap(checkFigureIds)];
            const figures = Object.fromEntries(reachable(ids, id => report.figures[id]).map(figure => [figure.id, figure]));
            const sources = report.sources.filter(source => insight.sourceIds.includes(source.id));
            return { company, reportId: report.reportId, generatedAt: report.generatedAt, usingFixture,
              lastRunStatus, lastRunError, unavailableTools, insight, figures, sources };
          });
        });
        send(200, { items } satisfies InsightsResponse);
      } else if (!staticDir || !await serveStatic(staticDir, pathname, head, response)) {
        notFound();
      }
    } catch {
      if (!response.headersSent) send(500, { error: "Internal server error" });
      else response.end();
    }
  };
}
