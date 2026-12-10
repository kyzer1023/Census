import type { RequestListener, ServerResponse } from "node:http";
import { buildReport } from "./report/build.ts";
import type { ReportSources } from "./report/build.ts";
import { serveStatic } from "./static.ts";

interface HandlerDependencies {
  sources: ReportSources;
  now?: () => number;
  staticDir?: string;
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

export function createHandler({ sources, now, staticDir }: HandlerDependencies): RequestListener {
  return async (request, response) => {
    const method = request.method;
    const head = method === "HEAD";
    const raw = request.url?.split("?", 1)[0] ?? "";
    const pathname = decodePath(raw);
    if (isApi(pathname ?? raw)) response.setHeader("Access-Control-Allow-Origin", "*");

    try {
      if (pathname === undefined) {
        sendJson(response, 400, { error: "Invalid path" }, head);
        return;
      }

      const health = pathname === "/health";
      const report = pathname === "/api/reports/dfdv";
      if (isApi(pathname) && !health && !report) {
        sendJson(response, 404, { error: "Not found" }, head);
        return;
      }
      if ((health || report) && method === "OPTIONS") {
        response.writeHead(204, {
          Allow: "GET, HEAD, OPTIONS",
          "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        });
        response.end();
        return;
      }
      if (method !== "GET" && !head) {
        response.setHeader("Allow", health || report ? "GET, HEAD, OPTIONS" : "GET, HEAD");
        sendJson(response, 405, { error: "Method not allowed" }, head);
        return;
      }

      if (health) {
        sendJson(response, 200, { status: "ok" }, head);
      } else if (report) {
        sendJson(response, 200, await buildReport(sources, now), head);
      } else if (!staticDir || !await serveStatic(staticDir, pathname, head, response)) {
        sendJson(response, 404, { error: "Not found" }, head);
      }
    } catch {
      sendJson(response, 500, { error: "Internal server error" }, head);
    }
  };
}
