import { decimal, serialize } from "../calc/rational.ts";
import type { MeasureId, Unit } from "../report/types.ts";
import { isDate, normalizePassage } from "./sec.ts";

export interface FilingMatch { passageFound: boolean; valueFound: boolean; dateFound: boolean; dateBound: boolean }
type Span = { start: number; end: number };
const scales: Record<string, number> = {
  thousand: 3, k: 3, million: 6, m: 6, billion: 9, b: 9, bn: 9, trillion: 12, t: 12,
};
const numeric = /(?:(?<!\d)[-+](?:[$€£]\s*)?|[$€£]\s*[-+]?|(?<![\p{L}\d.,]))(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:\s*(?:thousand|million|billion|trillion|bn|[kmbt])\b)?(?:\s*%)?(?![\p{L}\d]|[.,]\d)/giu;
const monthNames = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];
const months = monthNames.map(name => name.length > 3 ? name.slice(0, 3) + "(?:" + name.slice(3) + "|\\.?)" : name);
const datePattern = new RegExp("\\b(?:(\\d{4})-(\\d{2})-(\\d{2})|(" + months.join("|") +
  ") (\\d{1,2})(?:,? (\\d{4}))?)(?!\\d)", "gi");
const quarterLabel = /\bQ[1-4](?:['’]\d{2}|\s+\d{4})\b/gi;
const dateConnector = /^(?:[,\s-]|and\b|through\b|to\b|versus\b|vs\.?\b)+$/i;
const shareDateConnector = /^\s+(?:shares\s+)?(?:issued and\s+)?outstanding as of\s+$/i;
const sentences = new Intl.Segmenter("en", { granularity: "sentence" });

function datesIn(text: string) {
  const dates = Array.from(text.matchAll(datePattern), match => {
    const [raw, isoYear, isoMonth, isoDay, name, day, year] = match;
    const month = isoMonth ?? String(monthNames.findIndex(month =>
      month.slice(0, 3).toLowerCase() === name.slice(0, 3).toLowerCase()) + 1).padStart(2, "0");
    return { start: match.index, end: match.index + raw.length,
      day: month + "-" + (isoDay ?? day.padStart(2, "0")), year: (isoYear ?? year) as string | undefined };
  });
  return dates.map(({ start, end, day, year }, index) => {
    const next = dates[index + 1];
    year ??= next && dateConnector.test(text.slice(end, next.start)) ? next.year : undefined;
    const date = year && year + "-" + day;
    return { start, end, day, year, date: isDate(date) ? date : undefined };
  });
}

function amountsIn(text: string, dates = datesIn(text)) {
  const labels = [...text.matchAll(quarterLabel)].map(match => ({ start: match.index, end: match.index + match[0].length }));
  const ignored = [...dates, ...labels];
  return Array.from(text.matchAll(numeric)).flatMap(match => {
    const start = match.index;
    const end = start + match[0].length;
    if (ignored.some(span => start < span.end && end > span.start)) return [];
    const raw = match[0].replace(/[$€£,%+\s]/g, "").replace(/^-?\./, prefix => prefix.replace(".", "0."));
    const suffix = /[a-z]+$/i.exec(raw)?.[0];
    const number = suffix ? raw.slice(0, -suffix.length) + "e" + scales[suffix.toLowerCase()] : raw;
    const format = match[0].endsWith("%") ? "percent" : /[$€£]/.test(match[0]) ? "currency" : "number";
    try { return [{ start, end, format, value: serialize(decimal(number)).value }]; } catch { return []; }
  });
}

const contains = (outer: Span, inner: Span) => outer.start <= inner.start && outer.end >= inner.end;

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
  value: string; asOf: string; passage: string; datePassage?: string; measure?: MeasureId; unit?: Unit;
}, tables: string[][] = []): FilingMatch {
  const { value, asOf, datePassage, measure, unit } = claim;
  const normalized = normalizePassage(text);
  const passage = normalizePassage(claim.passage);
  const normalizedDate = datePassage && normalizePassage(datePassage);
  const spans = [...passageSpans(normalized, passage)];
  const dateSpans = normalizedDate ? [...passageSpans(normalized, normalizedDate)] : [];
  const passageFound = spans.length > 0 && (!normalizedDate || dateSpans.length > 0);
  const target = serialize(decimal(value)).value;
  const citedDates = datesIn(passage);
  const supportDates = normalizedDate ? datesIn(normalizedDate) : [];
  const dateFound = [...citedDates, ...supportDates].some(date => date.date === asOf);
  const cited = spans.map(span => {
    const offset = Math.max(0, span.start - 100);
    const amounts = amountsIn(normalized.slice(offset, span.end + 100)).map(amount =>
      ({ ...amount, start: amount.start + offset, end: amount.end + offset })).filter(amount => contains(span, amount));
    return { span, amounts };
  });
  const matches = (amount: ReturnType<typeof amountsIn>[number]) =>
    amount.value === target && (unit === undefined || amount.format === "number" ||
      (amount.format === "currency" ? unit === "USD" || unit === "USD_per_SOL" : unit === "percent"));
  const valueFound = cited.some(({ amounts }) => amounts.some(matches));
  if (!passageFound || !valueFound || !dateFound) return { passageFound, valueFound, dateFound, dateBound: false };

  const segments = sentences.segment(normalized);
  const dateBound = cited.some(({ span, amounts }) => amounts.some(amount => {
    if (!matches(amount)) return false;
    const [explicitDate] = citedDates;
    const amountEnd = amount.end - span.start;
    if (unit === "shares" && citedDates.length === 1 && explicitDate.date === asOf &&
      shareDateConnector.test(passage.slice(amountEnd, explicitDate.start))) return true;
    const local = amounts.filter(other => other.format === amount.format);
    const segment = segments.containing(amount.start);
    const context = segment?.segment ?? passage;
    const contextualDates = datesIn(context);
    const respectively = /\brespectively\b/i.exec(context);
    if (respectively && contextualDates.length > 1 && segment) {
      const listed = amountsIn(context, contextualDates).filter(candidate => candidate.format === amount.format &&
        candidate.start >= contextualDates.at(-1)!.end && candidate.end <= respectively.index);
      return listed.length === contextualDates.length && listed.some((candidate, index) =>
        candidate.start + segment.index === amount.start && contextualDates[index].date === asOf);
    }
    if (normalizedDate) {
      for (const table of tables) {
        const rows = table.map(normalizePassage);
        const rowIndex = rows.findIndex(row => [...passageSpans(row, passage)].some(cited => {
          const offset = span.start - cited.start;
          return offset >= 0 && normalized.startsWith(row, offset);
        }));
        if (rowIndex < 0) continue;
        const header = rows.slice(0, rowIndex).findLast(row => datesIn(row).length > 1);
        if (!header) continue;
        const dates = datesIn(header);
        if (!header.includes(normalizedDate) || !dates.every(date =>
          supportDates.some(cited => cited.date === date.date))) return false;
        const row = rows[rowIndex];
        const rowValues = amountsIn(row).filter(candidate => candidate.format === amount.format);
        return dates.length === rowValues.length && rowValues.some((candidate, index) =>
          dates[index].date === asOf && candidate.value === target &&
          [...passageSpans(row, passage)].some(cited => candidate.start === cited.start + amount.start - span.start &&
            normalized.startsWith(row, span.start - cited.start)));
      }
      if (supportDates.length > 1 && dateSpans.some(header =>
        header.end <= span.start && !normalized.slice(header.end, span.start).trim())) {
        return supportDates.length === local.length && supportDates[local.indexOf(amount)]?.date === asOf;
      }
    }
    if (local.length !== 1) return false;
    if (citedDates.length) {
      if (citedDates.length !== 1) return false;
      const [date] = citedDates;
      if (!segment || !contains({ start: segment.index, end: segment.index + segment.segment.length },
        { start: span.start + date.start, end: span.start + date.end })) return false;
      return date.date === asOf || (!date.year && date.day === asOf.slice(5) &&
        supportDates.some(support => support.date === asOf) &&
        dateSpans.some(support => support.end >= span.start - 650 && support.start <= span.end + 650));
    }
    if (measure === "net_sol_per_share_constant_price" && amount.format === "percent") {
      return dateSpans.some(support => {
        if (support.start >= amount.start || amount.start - support.start > 650) return false;
        const comparison = normalized.slice(Math.max(0, support.start - 35), amount.start);
        return /\bboth dates\b/i.test(comparison) && datesIn(comparison).at(-1)?.date === asOf;
      });
    }
    return Boolean(segment && supportDates.length === 1 && supportDates[0].date === asOf &&
      dateSpans.some(support => contains({ start: segment.index, end: segment.index + segment.segment.length }, support)));
  }));
  return { passageFound, valueFound, dateFound, dateBound };
}
