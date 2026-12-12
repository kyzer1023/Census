import { decimal, serialize } from "../calc/rational.ts";
import type { MeasureId, Unit } from "../report/types.ts";
import { isDate, normalizePassage } from "./sec.ts";

export interface FilingMatch { passageFound: boolean; valueFound: boolean; dateFound: boolean; dateBound: boolean }
type Span = { start: number; end: number };
const scales: Record<string, number> = {
  thousand: 3, k: 3, million: 6, m: 6, billion: 9, b: 9, bn: 9, trillion: 12, t: 12,
};
const numeric = /(?:(?<!\d)[-+](?:\p{Sc}\s*)?|\p{Sc}\s*[-+]?|(?<![\p{L}\d.,]))(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:\s*(?:thousand|million|billion|trillion|bn|[kmbt])\b)?(?:\s*%)?(?![\p{L}\d]|[.,]\d)/giu;
const solUnit = /^\s*(?:SOL\b|solana\b)(?:\s+(?:per\s+(?:(?:adjusted|common|basic|diluted|fully diluted)\s+)*shares?\b|and\s+(?:SOL\s+)?equivalents\b))?/i;
const shareUnit = /^\s*(?:(?:adjusted|common|ordinary|preferred|fully diluted)\s+)*shares?\b/i;
const dollarUnit = /^\s*(?:(?:U\.?S\.?)\s+)?(?:USD|dollars?)\b/i;
const foreignUnit = /^\s*(?:EUR|GBP|JPY|CAD|AUD|CHF|euros?|pounds?|yen|(?:Canadian|Australian) dollars?)\b/i;
const prefixCurrency = /\b(USD|EUR|GBP|JPY|CAD|AUD|CHF)\s*$/i;
const perSol = /^\s*(?:\/|per\s+)SOL\b/i;
const monthNames = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];
const months = monthNames.map(name => name.length > 3 ? name.slice(0, 3) + "(?:" + name.slice(3) + "|\\.?)" : name);
const datePattern = new RegExp("\\b(?:(\\d{4})-(\\d{2})-(\\d{2})|(" + months.join("|") +
  ") (\\d{1,2})(?:,? (\\d{4}))?)(?!\\d)", "gi");
const quarterLabel = /\bQ[1-4](?:['’]\d{2}|\s+\d{4})\b/gi;
const dateConnector = /^(?:[,\s-]|and\b|through\b|to\b|versus\b|vs\.?\b)+$/i;
const headingDateConnector = /^\s*,?\s*(?:and\s+)?(?:as (?:of|at)\s+)?$/i;
const headerStart = /^(?:as (?:of|at)\s+)?$/i;
const headerEnd = /^(?:\s*\((?:un)?audited\))?(?:\s*%\s*change)?\s*:?$/i;
const listConnector = /^\s*(?:,\s*(?:and\s+)?|and\s+)$/i;
const comparisonMarker = /\b(?:(?:as\s+)?compared\s+(?:with|to)|(?:up|down)\s+from|versus|vs\.?|relative\s+to|from(?=\s+(?:about\s+|approximately\s+)?[-+\d.\p{Sc}])(?!\s+\d{4}-\d{2}-\d{2}\b))(?=\s)/giu;
const followingDate = /^\s*(?:(?:issued and\s+)?outstanding\s+)?(?:on|at|as of|as at)\s+$/i;
const precedingDate = /^\s*(?:\([^()]+\)\s*)?:?\s*$/;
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
    const raw = match[0].replace(/[\p{Sc},%+\s]/gu, "").replace(/^-?\./, prefix => prefix.replace(".", "0."));
    const suffix = /[a-z]+$/i.exec(raw)?.[0];
    const number = suffix ? raw.slice(0, -suffix.length) + "e" + scales[suffix.toLowerCase()] : raw;
    const tail = text.slice(end);
    const sol = solUnit.exec(tail)?.[0];
    const shares = shareUnit.exec(tail)?.[0];
    const dollars = dollarUnit.exec(tail)?.[0];
    const foreign = foreignUnit.exec(tail)?.[0];
    const prefix = prefixCurrency.exec(text.slice(Math.max(0, start - 8), start))?.[1].toUpperCase();
    const symbol = /\p{Sc}/u.exec(match[0])?.[0];
    const currency = symbol || prefix || dollars || foreign;
    const format = match[0].endsWith("%") ? "percent" : currency ? "currency" : "number";
    const supported: readonly Unit[] | undefined = foreign || (symbol && symbol !== "$") || (prefix && prefix !== "USD") ? []
      : format === "percent" ? ["percent"]
      : currency ? sol || shares ? [] : perSol.test(tail.slice(dollars?.length ?? 0)) ? ["USD_per_SOL"] : ["USD", "USD_per_SOL"]
      : sol ? [/\bper\b/i.test(sol) ? "SOL_per_share" : "SOL"] : shares ? ["shares"] : undefined;
    const unitEnd = end + (sol ?? shares ?? dollars ?? foreign ?? "").length;
    try { return [{ start, end, unitEnd, format, supported, value: serialize(decimal(number)).value }]; } catch { return []; }
  });
}

/** Issuers often print a positive magnitude for a decline. Read the direction
 * next to the percentage, never from the draft or the sign alone. */
export function netChange(passage: string, datePassage: string, value: string, end: string | null) {
  if (!/\b(?:constant|fixed)[ -](?:SOL )?price\b/i.test(passage)) return;
  const dates = [...new Set(datesIn(datePassage || passage).flatMap(item => item.date ?? []))];
  if (dates.length !== 2 || dates[1] !== end || dates[0] >= end) return;
  const matches = amountsIn(passage).filter(amount => amount.format === "percent" && amount.value === value);
  if (matches.length !== 1) return;
  const [{ start, end: stop }] = matches;
  const before = passage.slice(0, start);
  const after = passage.slice(stop);
  const prefix = /\b(grew|rose|increased|fell|decreased|declined|growth|increase|decrease|decline)(?: by| of)?(?: approximately| about)?\s*$/i.exec(before);
  const suffix = /^\s+(?:(?:net )?(?:SPS|SOL per (?:adjusted )?share) )?(growth|increase|decrease|decline)\b/i.exec(after);
  const direction = prefix?.[1] ?? suffix?.[1];
  if (!direction || !/\b(?:SPS|SOL per (?:adjusted )?share)\b/i.test(passage)) return;
  const falls = /^(?:fell|decreas|declin)/i.test(direction);
  if (value.startsWith("-") && !falls) return;
  return { start: dates[0], verb: value === "0" ? "was unchanged" : falls ? "fell" : "rose" };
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
  type Amount = ReturnType<typeof amountsIn>[number];
  const compatible = (amount: Amount) => unit === undefined || !amount.supported || amount.supported.includes(unit);
  const matches = (amount: Amount) => amount.value === target && compatible(amount);
  const valueFound = cited.some(({ amounts }) => amounts.some(matches));
  if (!passageFound || !valueFound || !dateFound) return { passageFound, valueFound, dateFound, dateBound: false };

  const segments = sentences.segment(normalized);
  const layouts = tables.map(table => {
    let start = 0;
    const rows = table.map(normalizePassage).filter(Boolean).map(text => {
      const row = { text, start };
      start += text.length + 1;
      return row;
    });
    return { rows, text: rows.map(row => row.text).join(" ") };
  });
  const dateBound = cited.some(({ span, amounts }) => amounts.some(amount => {
    if (!matches(amount)) return false;
    const sameKind = (candidate: Amount) => compatible(candidate) && candidate.format === amount.format;
    const segment = segments.containing(amount.start);
    let offset = segment?.index ?? span.start;
    let context = segment?.segment ?? passage;
    let tableStart: number | undefined;
    let datedRow: (typeof layouts)[number]["rows"][number] | undefined;
    const token = normalized.slice(amount.start, amount.end);
    for (const layout of layouts) {
      const rowIndex = layout.rows.findIndex(row => [...passageSpans(row.text, token)].some(location => {
        const start = amount.start - location.start - row.start;
        if (start < 0 || !normalized.startsWith(layout.text, start)) return false;
        tableStart = start;
        offset = start + row.start;
        return true;
      }));
      if (rowIndex < 0) continue;
      context = layout.rows[rowIndex].text;
      datedRow = layout.rows.slice(0, rowIndex).findLast(row => datesIn(row.text).length);
      break;
    }

    // A number in a table may have no unit suffix. The containing row still
    // constrains it even if the submitted excerpt cuts off the row label.
    if (!amount.supported) {
      const shares = /\b(?:shares?|common stock)\b/i.test(context);
      const sol = /\b(?:SOL|Solana)\b/i.test(context);
      if (measure === "adjusted_common_shares" && !shares) return false;
      if (measure === "sol_holdings" && shares && !sol) return false;
      if (sol && !shares && unit && unit !== "SOL" && unit !== "percent") return false;
      if (shares && !sol && unit === "SOL") return false;
    }
    const markers = [...context.matchAll(comparisonMarker)];
    const position = amount.start - offset;
    const clause = {
      start: markers.findLast(marker => marker.index < position)?.index ?? 0,
      end: markers.find(marker => marker.index > position)?.index ?? context.length,
    };
    const contextualDates = datesIn(context);
    const dates = contextualDates.filter(date => contains(clause, date));
    const rowAmounts = amountsIn(context, contextualDates).filter(candidate => contains(clause, candidate));
    const local = rowAmounts.filter(sameKind);
    const current = local.findIndex(candidate => candidate.start + offset === amount.start);
    if (current === -1) return false;
    const citesDate = (date: Span, start: number) => {
      const absolute = { start: date.start + start, end: date.end + start };
      return contains(span, absolute) || dateSpans.some(support => contains(support, absolute));
    };
    const dateMatches = (date: ReturnType<typeof datesIn>[number]) => {
      const absolute = { start: date.start + offset, end: date.end + offset };
      if (date.date === asOf) return citesDate(date, offset);
      return !date.year && date.day === asOf.slice(5) && contains(span, absolute) &&
        supportDates.some(support => support.date === asOf) &&
        dateSpans.some(support => support.end >= span.start - 650 && support.start <= span.end + 650);
    };
    if (dates.length === 1 && (local.length === 1 ||
      (tableStart !== undefined && !markers.length && dates[0].end <= local[0].start))) return dateMatches(dates[0]);
    if (dates.length) {
      if (!markers.length && dates.length > 1 && local.length === dates.length) {
        if (/\brespectively\b/i.test(context)) return dates[current].date === asOf;
        const grouped = local[local.length - 1].end < dates[0].start || dates[dates.length - 1].end < local[0].start;
        const listed = (items: Span[]) => items.slice(1).every((item, i) =>
          listConnector.test(context.slice(items[i].end, item.start)));
        if (grouped && listed(dates) && listed(local.map(value => ({ ...value, end: value.unitEnd })))) {
          return dateMatches(dates[current]);
        }
      }
      if (markers.length && dates.length !== 1) return false;
      const value = local[current];
      const linked = dates.filter(date =>
        (value.unitEnd <= date.start && followingDate.test(context.slice(value.unitEnd, date.start))) ||
        (date.end <= value.start && precedingDate.test(context.slice(date.end, value.start))));
      return linked.length === 1 && dateMatches(linked[0]);
    }
    if (markers.length) return false;
    if (tableStart !== undefined) {
      const start = datedRow ? tableStart + datedRow.start : segments.containing(tableStart - 1)?.index ?? tableStart;
      const heading = datedRow?.text ?? (tableStart - start <= 800 ? normalized.slice(start, tableStart).trimEnd() : "");
      const headingDates = datesIn(heading);
      const first = headingDates[0];
      const last = headingDates.at(-1);
      if (first && last) {
        const before = heading.slice(0, first.start);
        const after = heading.slice(last.end);
        const isHeading = datedRow ? headerStart.test(before) && headerEnd.test(after)
          : /\bas (?:of|at)\s+$/i.test(before) && /^\s*:$/.test(after) && !amountsIn(heading, headingDates).length;
        if (isHeading) {
          if (!headingDates.slice(1).every((date, i) =>
            headingDateConnector.test(heading.slice(headingDates[i].end, date.start)))) return false;
          const singleDateCaption = !datedRow && headingDates.length === 1;
          if (!singleDateCaption && (headingDates.length !== rowAmounts.length ||
            rowAmounts.slice(1).some((cell, i) => !/^\s+$/.test(context.slice(rowAmounts[i].unitEnd, cell.start))))) {
            return false;
          }
          const pairedDate = headingDates[singleDateCaption ? 0 : rowAmounts.indexOf(local[current])];
          return pairedDate.date === asOf && headingDates.every(date => date.date && citesDate(date, start));
        }
      }
      if (datedRow) return false;
    }
    if (measure === "net_sol_per_share_constant_price" && amount.format === "percent") {
      return dateSpans.some(support => {
        if (support.start >= amount.start || amount.start - support.start > 650) return false;
        const comparison = normalized.slice(Math.max(0, support.start - 35), amount.start);
        return /\bboth dates\b/i.test(comparison) && datesIn(comparison).at(-1)?.date === asOf;
      });
    }
    return false;
  }));
  return { passageFound, valueFound, dateFound, dateBound };
}
