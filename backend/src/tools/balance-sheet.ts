import { isDate } from "./sec.ts";
import type { SecDocument } from "./sec.ts";

// Read only a two-date consolidated balance sheet whose first column agrees
// with EDGAR's period of report. Some issuers put both years on a second row.
export function balanceSheet(document: SecDocument, period: string) {
  if (!isDate(period)) return [];
  for (const table of document.tables) {
    const rows = table.filter(Boolean);
    const assets = rows.findIndex(row => /^assets:?$/i.test(row));
    if (assets < 1 || assets > 6 || !rows.some(row => /^total assets\s+\$/i.test(row))) continue;
    const offset = document.text.indexOf(rows.join(" "));
    if (offset < 0 || document.text.lastIndexOf(rows.join(" ")) !== offset) continue;
    const title = document.text.slice(Math.max(0, offset - 160), offset);
    const caption = /(?:consolidated )?balance sheets?\b[^.]{0,105}$/i.exec(title)?.[0];
    if (!caption) continue;
    const dates = rows.slice(0, assets).join(" ");
    const datePassage = (caption + dates).trim();
    if (/\b(?:euros?|eur|gbp|canadian|cad|yen|aud|jpy|billions?|hundreds?|thousand|million|000s?)\b/i.test(datePassage) ||
      /[£€¥]/.test(datePassage) || (/\bthousands\b/i.test(datePassage) && /\bmillions\b/i.test(datePassage))) continue;
    const scale = /\bthousands\b/i.test(datePassage) ? 1000n : /\bmillions\b/i.test(datePassage) ? 1000000n : 1n;
    const header = dates.replace(/\([^()]*\)/g, "").replace(/^(\s*as of)?\s*/i, "").trim();
    const paired = /^([a-z]+ \d{1,2},) (\d{4}) ([a-z]+ \d{1,2},) (\d{4})$/i.exec(header);
    const split = /^([a-z]+ \d{1,2},) ([a-z]+ \d{1,2},) (\d{4}) (\d{4})$/i.exec(header);
    const date = (day: string, year: string) => {
      const time = Date.parse(day + " " + year + " UTC");
      if (!Number.isFinite(time)) return;
      const formatted = new Date(time).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });
      if (formatted.toLowerCase() === (day + " " + year).toLowerCase()) return new Date(time).toISOString().slice(0, 10);
    };
    const first = paired ? date(paired[1], paired[2]) : split && date(split[1], split[3]);
    const prior = paired ? date(paired[3], paired[4]) : split && date(split[2], split[4]);
    if (first !== period || !prior || prior >= first) continue;
    const candidates = rows.slice(assets + 1).flatMap(passage => {
      const match = /^([A-Za-z][A-Za-z &()\-/,.'’]{1,85}?)\s*:?\s+\$?\s*(\d{1,3}(?:,\d{3})*|\d+)\s+\$?\s*(?:\d{1,3}(?:,\d{3})*|\d+|[—–-])$/.exec(passage);
      if (!match || /[-(]$/.test(match[1]) || /\b(?:shares?|per|units?|tokens?|SOL|stock|warrants?)\b/i.test(match[1])) return [];
      const value = BigInt(match[2].replaceAll(",", "")) * scale;
      if (value <= 0n) return [];
      return [{ label: match[1], value: String(value), measuredAt: first, passage, datePassage }];
    });
    return candidates.filter(row => candidates.filter(r => r.label.toLowerCase() === row.label.toLowerCase()).length === 1).slice(0, 48);
  }
  return [];
}
