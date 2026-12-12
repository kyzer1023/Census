import { readFile, realpath, stat } from "node:fs/promises";
import type { ServerResponse } from "node:http";
import { extname, isAbsolute, join, relative, sep } from "node:path";
import { companyIdPattern } from "./companies/profiles.ts";

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".map": "application/json; charset=utf-8",
};

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error
    && (error.code === "ENOENT" || error.code === "ENOTDIR");
}

async function staticFile(root: string, candidate: string) {
  try {
    const path = await realpath(candidate);
    const fromRoot = relative(root, path);
    if (isAbsolute(fromRoot) || fromRoot === ".." || fromRoot.startsWith(".." + sep)) return;
    const info = await stat(path);
    if (info.isFile()) return { path, size: info.size };
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

export async function serveStatic(
  staticDir: string,
  pathname: string,
  head: boolean,
  response: ServerResponse,
): Promise<boolean> {
  let root: string;
  try {
    root = await realpath(staticDir);
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }

  const target = join(root, pathname);
  const htmlPathname = pathname.replace(/\/$/, "") + ".html";
  // Expo's static export emits one template per dynamic route.
  const route = /^\/(company|evidence)\/([^/]+)\/?$/.exec(pathname);
  const file = await staticFile(root, target)
    ?? (pathname === "/" ? undefined : await staticFile(root, join(root, htmlPathname)))
    ?? await staticFile(root, join(target, "index.html"))
    ?? (route && companyIdPattern.test(route[2]) ? await staticFile(root, join(root, route[1], "[id].html")) : undefined);
  const fallback = file ?? await staticFile(root, join(root, "+not-found.html"));
  if (!fallback) return false;
  const body = head ? undefined : await readFile(fallback.path);
  response.writeHead(file ? 200 : 404, {
    "Content-Type": contentTypes[extname(fallback.path).toLowerCase()] ?? "application/octet-stream",
    "Content-Length": body?.length ?? fallback.size,
  });
  response.end(body);
  return true;
}
