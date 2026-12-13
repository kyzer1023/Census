import type { Config } from "../config.ts";
import type { IsoDate } from "../report/types.ts";
import { reviewedDisclosures, type TreasuryDisclosure } from "../verify/treasury-disclosures.ts";
import { cachedReader } from "./cache.ts";
import { fetchJson, isRecord, readLive, SourceError } from "../tools/live.ts";
import type { LiveDependencies } from "../tools/live.ts";

export const coinGeckoAttribution = { text: "Data provided by CoinGecko", url: "https://www.coingecko.com/en/api" };
export const entityIdPattern = /^[a-z0-9][a-z0-9_-]{0,100}$/;
export const treasuryUrl = "https://www.coingecko.com/en/treasuries/companies";
export const solPriceUrl = "https://www.coingecko.com/en/coins/solana";
const entityPageSize = 250;
const maxEntityPages = 10;
const latestIsoTime = Date.parse("9999-12-31T23:59:59.999Z");

export interface HistoryRow { date: IsoDate; holdings: number; delta?: number; sourceUrl: string | null; disclosure?: TreasuryDisclosure }

function disclosureUrl(value: unknown): string | null {
  if (typeof value !== "string" || !/^https:\/\/[^/]/i.test(value) || /[\s\\]/.test(value)) return null;
  const url = URL.parse(value);
  return url?.protocol === "https:" && !url.username && !url.password ? value : null;
}

export function balanceOnOrBefore(history: HistoryRow[], asOf?: IsoDate) {
  // The issuer may publish after the requested snapshot. Prefer an explicitly
  // dated observation over an unconfirmed publication label.
  const effective = (row: HistoryRow) => row.disclosure?.measuredAt ?? row.date;
  const first = asOf ? history.filter(row => effective(row) <= asOf).sort((a, b) =>
    effective(b).localeCompare(effective(a)) || Number(!!b.disclosure) - Number(!!a.disclosure))[0] : history[0];
  if (!first) return { recordDate: null, reason: "no_record" } as const;
  const sameDay = history.filter(row => row.date === first.date);
  const date = first.disclosure?.measuredAt;
  if (sameDay.some(row => row.holdings !== first.holdings || (row.disclosure && row.disclosure.measuredAt !== date)) ||
    (date && history.some(row => row.disclosure?.measuredAt === date && row.holdings !== first.holdings))) {
    return { recordDate: first.date, reason: "conflicting_records" } as const;
  }
  const row = sameDay.find(row => row.disclosure) ?? sameDay.find(row => row.sourceUrl) ?? first;
  return { recordDate: row.date, holdings: row.holdings, disclosureUrl: row.sourceUrl ?? undefined,
    measuredAt: row.disclosure?.measuredAt ?? null, publishedAt: row.disclosure?.publishedAt ?? null,
    evidenceUrl: row.disclosure?.evidenceUrl };
}

function number(value: unknown, minimum = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum) {
    throw new SourceError("invalid_response");
  }
  return value;
}

function timestamp(value: unknown, unit: number): string {
  const time = number(value, 1) * unit;
  if (!Number.isSafeInteger(time) || time > latestIsoTime) throw new SourceError("invalid_response");
  return new Date(time).toISOString();
}

export function createCoinGecko(config: Pick<Config, "coinGeckoApiKey" | "coinGeckoApiTier">, deps: LiveDependencies,
  disclosures: readonly TreasuryDisclosure[] = reviewedDisclosures) {
  const { coinGeckoApiKey: key, coinGeckoApiTier: tier } = config;
  const prefix = tier === "pro" && key ? "pro-" : "";
  const headers = key ? { [prefix ? "x-cg-pro-api-key" : "x-cg-demo-api-key"]: key } : undefined;
  const request = (path: string, signal: AbortSignal) =>
    fetchJson(deps.fetch, "https://" + prefix + "api.coingecko.com/api/v3" + path, { headers, signal });

  const price = cachedReader((_key: void) => readLive(async (signal) => {
    const payload = await request("/simple/price?ids=solana&vs_currencies=usd&include_last_updated_at=true", signal);
    const solana = isRecord(payload) ? payload.solana : undefined;
    if (!isRecord(solana)) throw new SourceError("invalid_response");
    return { usd: number(solana.usd, Number.MIN_VALUE), quotedAt: timestamp(solana.last_updated_at, 1000) };
  }, deps), deps.now, 60_000);

  const treasury = cachedReader((id: string) => readLive(async (signal) => {
    if (!entityIdPattern.test(id)) throw new SourceError("invalid_response");
    const payload = await request("/public_treasury/" + id, signal);
    if (!isRecord(payload) || payload.id !== id || !Array.isArray(payload.holdings)) {
      throw new SourceError("invalid_response");
    }
    const sol = payload.holdings.find((item: unknown) => isRecord(item) && item.coin_id === "solana");
    if (!isRecord(sol)) throw new SourceError("invalid_response");
    const positive = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
    return { holdings: number(sol.amount), solPerShare: sol.amount_per_share == null ? null : number(sol.amount_per_share),
      mnav: positive(payload.m_nav), costBasisUsd: positive(sol.total_entry_value_usd) };
  }, deps), deps.now, 300_000);

  const history = cachedReader((id: string) => readLive(async (signal) => {
    if (!entityIdPattern.test(id)) throw new SourceError("invalid_response");
    const payload = await request("/public_treasury/" + id + "/transaction_history", signal);
    if (!isRecord(payload) || !Array.isArray(payload.transactions)) throw new SourceError("invalid_response");
    return payload.transactions.flatMap((row: unknown): HistoryRow[] => {
      if (!isRecord(row) || row.coin_id !== "solana") return [];
      const date = timestamp(row.date, 1).slice(0, 10);
      const holdings = number(row.holding_balance);
      const sourceUrl = disclosureUrl(row.source_url);
      const disclosure = disclosures.find(item => item.entityId === id && item.recordDate === date &&
        item.holdings === holdings && item.disclosureUrl === sourceUrl);
      const delta = row.holding_net_change;
      return [{ date, holdings, sourceUrl, ...(typeof delta === "number" && Number.isFinite(delta) && { delta }),
        ...(disclosure && { disclosure }) }];
    }).sort((a, b) => b.date.localeCompare(a.date));
  }, deps), deps.now, 300_000);

  const entities = cachedReader((_key: void) => readLive(async (signal) => {
    const entries: { id: string; symbol: string }[] = [];
    for (let page = 1; page <= maxEntityPages; page++) {
      const payload = await request("/entities/list?page=" + page + "&per_page=" + entityPageSize, signal);
      if (!Array.isArray(payload)) throw new SourceError("invalid_response");
      const rows: unknown[] = payload;
      for (const row of rows) {
        if (!isRecord(row) || typeof row.id !== "string" || !entityIdPattern.test(row.id) ||
          typeof row.symbol !== "string" || !row.symbol || row.symbol.length > 40) continue;
        entries.push({ id: row.id, symbol: row.symbol });
      }
      if (rows.length < entityPageSize) break;
    }
    return entries;
  }, deps), deps.now, 300_000);

  const companies = cachedReader((_key: void) => readLive(async (signal) => {
    const payload = await request("/companies/public_treasury/solana", signal);
    if (!isRecord(payload) || !Array.isArray(payload.companies)) throw new SourceError("invalid_response");
    return payload.companies.flatMap((row: unknown) => {
      if (!isRecord(row) || typeof row.symbol !== "string" || !row.symbol ||
        row.symbol.length > 40 || typeof row.total_holdings !== "number" || !Number.isFinite(row.total_holdings) ||
        row.total_holdings < 0 || typeof row.name !== "string" || !row.name.trim() || row.name.length > 200) return [];
      return [{ name: row.name, symbol: row.symbol, holdings: row.total_holdings }];
    });
  }, deps), deps.now, 300_000);

  return { price, treasury, history, entities, companies };
}
