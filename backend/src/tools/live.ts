import type { IsoDateTime, ToolError, ToolErrorCode } from "../report/types.ts";

export type LiveSource<T> =
  | { status: "ok"; fetchedAt: IsoDateTime; data: T }
  | { status: "unavailable"; checkedAt: IsoDateTime; error: ToolError };

export interface LiveDependencies {
  fetch: typeof fetch;
  now: () => number;
  timeoutMs: number;
}

const messages: Record<ToolErrorCode, string> = {
  unauthorized: "The upstream service declined access.",
  timeout: "The upstream service did not respond in time.",
  rate_limited: "The upstream service rate limit was reached.",
  http_error: "The upstream service returned an error.",
  network_error: "The upstream service could not be reached.",
  invalid_response: "The upstream service returned unexpected data.",
};

export class SourceError extends Error {
  readonly code: ToolErrorCode;

  constructor(code: ToolErrorCode) {
    super(messages[code]);
    this.code = code;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function fetchJson(
  fetcher: typeof fetch,
  url: string,
  init: RequestInit,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetcher(url, { ...init, redirect: "manual" });
  } catch {
    throw new SourceError("network_error");
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new SourceError(response.status === 429 ? "rate_limited" : response.status === 401 || response.status === 403 ? "unauthorized" : "http_error");
  }
  try {
    return await response.json();
  } catch (error) {
    throw new SourceError(error instanceof SyntaxError ? "invalid_response" : "network_error");
  }
}

export async function readLive<T>(
  read: (signal: AbortSignal) => Promise<T>,
  { now, timeoutMs }: LiveDependencies,
): Promise<LiveSource<T>> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new SourceError("timeout"));
      controller.abort();
    }, timeoutMs);
  });

  try {
    const data = await Promise.race([read(controller.signal), deadline]);
    return { status: "ok", fetchedAt: new Date(now()).toISOString(), data };
  } catch (error) {
    const code = error instanceof SourceError ? error.code : "invalid_response";
    return {
      status: "unavailable",
      checkedAt: new Date(now()).toISOString(),
      error: { code, message: messages[code] },
    };
  } finally {
    clearTimeout(timer);
  }
}
