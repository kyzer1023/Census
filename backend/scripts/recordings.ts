import { existsSync, readFileSync } from "node:fs";
import { dfdvFilings } from "../src/companies/profiles.ts";
import { isRecord } from "../src/tools/live.ts";

export const recordedDir = new URL("../fixtures/recorded/", import.meta.url);
export const recordedReads = [
  [dfdvFilings.earnings, "earnings.html"],
  [dfdvFilings.letter, "letter.html"],
  [dfdvFilings.update, "update.html"],
  ["https://data.sec.gov/submissions/CIK0001805526.json", "submissions.json"],
  [new URL("index.json", dfdvFilings.letter).href, "filing-documents.json"],
  ["/api/v3/companies/public_treasury/solana", "companies.json"],
  ["/api/v3/simple/price?ids=solana&vs_currencies=usd&include_last_updated_at=true", "price.json"],
  ["/api/v3/public_treasury/defi-dev", "treasury.json"],
  ["/api/v3/public_treasury/defi-dev/transaction_history", "history.json"],
] as const;

export function recordingFile(url: string, body: RequestInit["body"], rpcUrl: string): string | undefined {
  if (url === rpcUrl && typeof body === "string") {
    const rpc: unknown = JSON.parse(body);
    if (isRecord(rpc) && rpc.method === "getAccountInfo") return "pool.json";
    if (isRecord(rpc) && rpc.method === "getMultipleAccounts") return "pool-accounts.json";
    if (isRecord(rpc) && rpc.method === "getEpochInfo") return "pool-epoch.json";
  }
  const parsed = new URL(url);
  const isGecko = ["api.coingecko.com", "pro-api.coingecko.com"].includes(parsed.hostname);
  if (isGecko && parsed.pathname === "/api/v3/entities/list") {
    const page = parsed.searchParams.get("page");
    if (page && /^[1-9]\d*$/.test(page)) return page === "1" ? "entities.json" : "entities-" + page + ".json";
  }
  return recordedReads.find(([key]) => key === url ||
    (isGecko && key === parsed.pathname + parsed.search))?.[1];
}

export function replayRecordings(rpcUrl: string): typeof fetch {
  return async (input, init) => {
    const filename = recordingFile(String(input), init?.body, rpcUrl);
    if (!filename) return new Response(null, { status: 404 });
    const file = new URL(filename, recordedDir);
    return existsSync(file) ? new Response(readFileSync(file)) : new Response(null, { status: 404 });
  };
}
