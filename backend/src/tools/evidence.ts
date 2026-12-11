import { decimal, serialize } from "../calc/rational.ts";
import { normalizePassage } from "./sec.ts";

export interface FilingMatch { passageFound: boolean; valueFound: boolean; dateFound: boolean }
const scales: Record<string, number> = {
  thousand: 3, k: 3, million: 6, m: 6, billion: 9, b: 9, bn: 9, trillion: 12, t: 12,
};
const numeric = /(?:(?<!\d)[-+](?:[$€£]\s*)?|[$€£]\s*[-+]?|(?<![\p{L}\d.,]))(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:\s*(?:thousand|million|billion|trillion|bn|[kmbt])\b)?(?:\s*%)?(?![\p{L}\d]|[.,]\d)/giu;
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  year: "numeric", month: "long", day: "numeric", timeZone: "UTC",
});

function cutsNumber(text: string, offset: number): boolean {
  const before = text.slice(Math.max(0, offset - 2), offset);
  const after = text.slice(offset, offset + 2);
  return (/\d$/.test(before) && /^[.,]?\d/.test(after)) || (/\d[.,]$/.test(before) && /^\d/.test(after));
}

function* passageSpans(text: string, passage: string) {
  if (!passage) return;
  for (let start = text.indexOf(passage); start !== -1; start = text.indexOf(passage, start + 1)) {
    const end = start + passage.length;
    if (!cutsNumber(text, start) && !cutsNumber(text, end)) yield { start, end };
  }
}

export function filingMatch(text: string, claim: {
  value: string; asOf: string; passage: string; datePassage?: string;
}): FilingMatch {
  const { value, asOf, datePassage } = claim;
  const normalized = normalizePassage(text);
  const passage = normalizePassage(claim.passage);
  const normalizedDate = datePassage && normalizePassage(datePassage);
  const spans = passageSpans(normalized, passage);
  let span = spans.next().value;
  const passageFound = Boolean(span) && (!normalizedDate || !passageSpans(normalized, normalizedDate).next().done);
  const target = serialize(decimal(value)).value;
  let valueFound = false;
  for (const match of normalized.matchAll(numeric)) {
    const matchEnd = match.index + match[0].length;
    while (span && span.end < matchEnd) span = spans.next().value;
    if (!span) break;
    if (span.start > match.index) continue;
    const raw = match[0].replace(/[$€£,%+\s]/g, "").replace(/^-?\./, prefix => prefix.replace(".", "0."));
    const suffix = /[a-z]+$/i.exec(raw)?.[0];
    const number = suffix ? raw.slice(0, -suffix.length) + "e" + scales[suffix.toLowerCase()] : raw;
    try { valueFound = serialize(decimal(number)).value === target; } catch { continue; }
    if (valueFound) break;
  }
  const dateText = passage + " " + (normalizedDate ?? "");
  const formatted = dateFormatter.format(new Date(asOf));
  const dateFound = new RegExp("(?<!\\d)" + asOf + "(?!\\d)").test(dateText) ||
    dateText.includes(formatted) || dateText.includes(formatted.replace(",", "")) ||
    dateText.includes(formatted.slice(0, 3) + "." + formatted.slice(formatted.indexOf(" "))) ||
    dateText.includes(formatted.slice(0, 3) + formatted.slice(formatted.indexOf(" ")));
  return { passageFound, valueFound, dateFound };
}
