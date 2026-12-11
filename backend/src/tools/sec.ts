import { createHash } from "node:crypto";
import { cachedReader } from "./cache.ts";
import { fetchJson, isRecord, readLive, SourceError } from "../tools/live.ts";
import type { LiveDependencies } from "../tools/live.ts";

const archives = "https://www.sec.gov/Archives/edgar/data/";
const filePattern = /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,179}$/;
export const cikPattern = /^\d{1,10}$/;
export const tickerPattern = /^[A-Za-z0-9.-]{1,16}$/;
export const accessionPattern = /^(?:\d{18}|\d{10}-\d{2}-\d{6})$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
export const dateKey = (value: string) => value.slice(0, 10);

interface SecRegistrant { cik: string; ticker: string; name: string }

function issuerName(name: string) {
  return name.normalize("NFKC").toLowerCase().replace(/\s*\(formerly [^()]+\)\s*$/, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim()
    .replace(/\s+(?:inc|incorporated|corp|corporation|co|company|ltd|limited|plc)$/, "");
}

export function findRegistrant(registrants: SecRegistrant[], company: { name: string; ticker: string }) {
  const name = issuerName(company.name);
  const candidates = registrants.filter(row => name && issuerName(row.name) === name);
  const tickerMatches = candidates.filter(row => row.ticker === company.ticker.toUpperCase());
  const matches = tickerMatches.length ? tickerMatches : candidates;
  const first = matches[0];
  return first && matches.every(row => row.cik === first.cik) ? first : undefined;
}

export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !datePattern.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

export function secDocumentUrl(value: string) {
  const parts = /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/([1-9]\d{0,9})\/(\d{18})\/([A-Za-z0-9_-][A-Za-z0-9_.-]{0,179}\.(?:html?|txt))$/i.exec(value);
  if (!parts || !value.startsWith(archives)) return;
  const [, cik, accession, file] = parts;
  return { cik, accession, file, url: archives + cik + "/" + accession + "/" + file };
}

const entities: Record<string, string> = {
  amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", thinsp: " ",
  ensp: " ", emsp: " ", ndash: "–", mdash: "—", minus: "−",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", bull: "•",
};

function decodeEntities(value: string) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (literal, entity: string) => {
    if (!entity.startsWith("#")) return entities[entity] ?? literal;
    const hex = entity[1].toLowerCase() === "x";
    const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : literal;
  });
}

export function normalizePassage(value: string) {
  return value.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\s+/g, " ").trim();
}

export function documentText(html: string) {
  return decodeEntities(html.replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(head|script|style|ix:hidden)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?(?:p|div|tr|td|th|li|br|table|h[1-6])\b[^>]*>/gi, " ")
    .replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ").trim();
}

export interface SecDocument {
  documentId: string;
  url: string;
  cik: string;
  accession: string;
  title: string;
  filingDate: string | null;
  text: string;
  tables: string[][];
}

export function findPassages(text: string, query: string, maxResults: number) {
  const tokens = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}.,%]+/gu) ?? [])];
  if (!tokens.length) return [];
  const lower = text.toLowerCase();
  const positions = new Set<number>();
  for (const token of [...tokens, query.toLowerCase()].sort((a, b) => b.length - a.length)) {
    let offset = lower.indexOf(token);
    for (let count = 0; offset >= 0 && count < 150; count++) {
      positions.add(offset);
      offset = lower.indexOf(token, offset + token.length);
    }
  }
  const matches = [...positions].map((position) => {
    const offset = Math.max(0, position - 130);
    const passage = text.slice(offset, position + 470);
    const lowerPassage = passage.toLowerCase();
    const score = tokens.reduce((points, token) => points + Number(lowerPassage.includes(token)), 0);
    return { offset, passage, score: score + Number(lowerPassage.includes(query.toLowerCase())) * tokens.length };
  }).sort((a, b) => b.score - a.score || a.offset - b.offset);
  const results: { offset: number; passage: string }[] = [];
  for (const { offset, passage } of matches) {
    if (results.some((match) => Math.abs(offset - match.offset) < 230)) continue;
    results.push({ offset, passage });
    if (results.length === maxResults) break;
  }
  return results;
}

export function createSec(userAgent: string, deps: LiveDependencies) {
  const headers = { "user-agent": userAgent };
  const json = (url: string, signal: AbortSignal) => fetchJson(deps.fetch, url, { headers, signal });

  const tickers = cachedReader((_key: void) => readLive(async (signal) => {
    const payload = await json("https://www.sec.gov/files/company_tickers.json", signal);
    if (!isRecord(payload)) throw new SourceError("invalid_response");
    const entries: SecRegistrant[] = Object.values(payload).flatMap(row =>
      isRecord(row) && typeof row.ticker === "string" && typeof row.title === "string" &&
        cikPattern.test(String(row.cik_str)) && Number(row.cik_str) > 0
        ? [{ cik: String(Number(row.cik_str)), ticker: row.ticker.toUpperCase(), name: row.title }] : []);
    if (!entries.length) throw new SourceError("invalid_response");
    return entries;
  }, deps), deps.now, 86_400_000);

  const filings = cachedReader((cik: string) => readLive(async (signal) => {
    const payload = await json("https://data.sec.gov/submissions/CIK" + cik.padStart(10, "0") + ".json", signal);
    const recent = isRecord(payload) && isRecord(payload.filings) ? payload.filings.recent : undefined;
    if (!isRecord(recent)) throw new SourceError("invalid_response");
    const { accessionNumber, filingDate, reportDate, form, primaryDocument } = recent;
    if (!Array.isArray(accessionNumber) || !Array.isArray(filingDate) || !Array.isArray(reportDate) ||
      !Array.isArray(form) || !Array.isArray(primaryDocument)) throw new SourceError("invalid_response");
    return accessionNumber.flatMap((accession: unknown, i) => {
      const published = filingDate[i];
      const doc = primaryDocument[i];
      const formName = form[i];
      const period = reportDate[i];
      if (typeof accession !== "string" || !accessionPattern.test(accession) ||
        !isDate(published) || typeof doc !== "string" || !filePattern.test(doc) ||
        typeof formName !== "string" || formName.length > 20) return [];
      const url = archives + cik + "/" + accession.replaceAll("-", "") + "/" + doc;
      return [{ accession, filingDate: published, reportDate: isDate(period) ? period : null, form: formName, url }];
    });
  }, deps), deps.now, 300_000);

  const documents = cachedReader((path: string) => readLive(async (signal) => {
    const root = archives + path + "/";
    const payload = await json(root + "index.json", signal);
    const directory = isRecord(payload) ? payload.directory : undefined;
    if (!isRecord(directory) || !Array.isArray(directory.item)) throw new SourceError("invalid_response");
    return directory.item.flatMap((row: unknown) =>
      isRecord(row) && typeof row.name === "string" && filePattern.test(row.name) && secDocumentUrl(root + row.name)
        ? [{ name: row.name, url: root + row.name }]
        : [],
    ).slice(0, 150);
  }, deps), deps.now, 3_600_000);

  const document = cachedReader((url: string) => readLive(async (signal): Promise<SecDocument> => {
    const parsed = secDocumentUrl(url);
    if (!parsed) throw new SourceError("invalid_response");
    let response: Response;
    try {
      response = await deps.fetch(parsed.url, { headers, signal, redirect: "manual" });
    } catch {
      throw new SourceError("network_error");
    }
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new SourceError(response.status === 429 ? "rate_limited" : response.status === 403 || response.status === 401
        ? "unauthorized" : "http_error");
    }
    const reader = response.body?.getReader();
    if (!reader) throw new SourceError("invalid_response");
    const decoder = new TextDecoder();
    const parts: string[] = [];
    let bytes = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.length;
        if (bytes > 12_000_000) throw new SourceError("invalid_response");
        parts.push(decoder.decode(chunk.value, { stream: true }));
      }
    } finally {
      void reader.cancel().catch(() => {});
    }
    const html = parts.join("") + decoder.decode();
    const text = documentText(html);
    if (!text) throw new SourceError("invalid_response");
    const accession = parsed.accession;
    const responseFilings = await filings(parsed.cik);
    const filingDate = responseFilings.status === "ok"
      ? responseFilings.data.find((row) => row.accession.replaceAll("-", "") === accession)?.filingDate ?? null : null;
    const title = documentText(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").slice(0, 200) || parsed.file;
    const documentId = "edgar-" + createHash("sha256").update(parsed.url).digest("hex").slice(0, 24);
    const tables = [...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map(([, table]) =>
      [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, row]) => documentText(row)));
    return { documentId, url: parsed.url, cik: parsed.cik, accession, title, filingDate, text, tables };
  }, deps), deps.now, 3_600_000);
  return { tickers, filings, documents, document };
}
