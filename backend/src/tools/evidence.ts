import { decimal, serialize } from "../calc/rational.ts";
import { normalizePassage } from "./sec.ts";

export interface FilingMatch { passageFound: boolean; valueFound: boolean; dateFound: boolean }
const scales: Record<string, number> = {
  thousand: 3, k: 3, million: 6, m: 6, billion: 9, b: 9, trillion: 12, t: 12,
};
const numeric = /(?<![\p{L}\d.,])[-+]?(?:[$€£]\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s*(?:thousand|million|billion|trillion|[kmbt])\b)?%?(?![\p{L}\d])/giu;
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  year: "numeric", month: "long", day: "numeric", timeZone: "UTC",
});

function cutsNumber(text: string, offset: number): boolean {
  const before = text.slice(Math.max(0, offset - 2), offset);
  const after = text.slice(offset, offset + 2);
  return (/\d$/.test(before) && /^[.,]?\d/.test(after)) || (/\d[.,]$/.test(before) && /^\d/.test(after));
}

function containsPassage(text: string, passage: string): boolean {
  if (!passage) return false;
  for (let start = text.indexOf(passage); start !== -1; start = text.indexOf(passage, start + 1)) {
    if (!cutsNumber(text, start) && !cutsNumber(text, start + passage.length)) return true;
  }
  return false;
}

export function filingMatch(text: string, claim: {
  value: string; asOf: string; passage: string; datePassage?: string;
}): FilingMatch {
  const { value, asOf, datePassage } = claim;
  const normalized = normalizePassage(text);
  const passage = normalizePassage(claim.passage);
  const normalizedDate = datePassage && normalizePassage(datePassage);
  const passageFound = containsPassage(normalized, passage) && (!normalizedDate || containsPassage(normalized, normalizedDate));
  const target = serialize(decimal(value)).value;
  const valueFound = Array.from(passage.matchAll(numeric), (match) => match[0]).some((match) => {
    const raw = match.replace(/[$€£,%+\s]/g, "");
    const suffix = /[a-z]+$/i.exec(raw)?.[0];
    const number = suffix ? raw.slice(0, -suffix.length) + "e" + scales[suffix.toLowerCase()] : raw;
    try { return serialize(decimal(number)).value === target; } catch { return false; }
  });
  const dateText = passage + " " + (normalizedDate ?? "");
  const formatted = dateFormatter.format(new Date(asOf));
  const dateFound = new RegExp("(?<!\\d)" + asOf + "(?!\\d)").test(dateText) ||
    dateText.includes(formatted) || dateText.includes(formatted.replace(",", "")) ||
    dateText.includes(formatted.slice(0, 3) + "." + formatted.slice(formatted.indexOf(" "))) ||
    dateText.includes(formatted.slice(0, 3) + formatted.slice(formatted.indexOf(" ")));
  return { passageFound, valueFound, dateFound };
}
