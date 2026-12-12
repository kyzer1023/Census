// Number and date formatting. Report figures arrive pre-formatted (`figure.display`);
// these helpers format CoinGecko market numbers for the original UI sections.
// Signed values always use "+" or the true minus sign "−".

import type { InputFigure } from '../data/types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const hasTime = (iso: string) => iso.length > 10;

/** "2026-11-02" or "2026-11-02T…" → "2 Nov 2026" (the calendar date as written, no time-zone shift) */
export function date(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Date-time in UTC: "10 Dec 2026, 19:33 UTC". Plain dates stay dates. */
export function dateTime(iso: string): string {
  if (!hasTime(iso)) return date(iso);
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso;
  const hh = String(t.getUTCHours()).padStart(2, '0');
  const mm = String(t.getUTCMinutes()).padStart(2, '0');
  return `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}, ${hh}:${mm} UTC`;
}

/** The dates that apply to an input, kept separate: disclosure vs quote vs on-chain read. */
export function figureDates(figure: InputFigure): string {
  const asOf = figure.measuredAt ? `As of ${date(figure.measuredAt)}` : 'Measurement date unconfirmed';
  switch (figure.sourceKind) {
    case 'filing':
      return [asOf, figure.publishedAt ? `filed ${date(figure.publishedAt)}` : null]
        .filter(Boolean)
        .join(' · ');
    case 'coingecko_price':
      return figure.measuredAt ? `SOL quote at ${dateTime(figure.measuredAt)}` : 'Quote time unconfirmed';
    case 'coingecko_treasury':
      return [asOf, figure.source.recordDate ? `recorded ${date(figure.source.recordDate)}` : null,
        figure.publishedAt ? `published ${dateTime(figure.publishedAt)}` : null, `fetched ${dateTime(figure.retrievedAt)}`]
        .filter(Boolean)
        .join(' · ');
    case 'onchain':
      return figure.measuredAt ? `Read on-chain ${dateTime(figure.measuredAt)}` : 'Read time unconfirmed';
  }
}

/** Holdings value strings like "2600948" → "2,600,948". Formatting only, no arithmetic. */
export function groupDigits(value: string): string {
  const [whole, frac] = value.split('.');
  const sign = whole.startsWith('-') ? '−' : '';
  const digits = whole.replace('-', '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return sign + digits + (frac ? `.${frac}` : '');
}

const MINUS = '−';
const MONTHS_LONG = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
];

function parts(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return { y, m: m - 1, d };
}

export function int(value: number): string {
  const s = Math.round(Math.abs(value)).toLocaleString('en-US');
  return value < 0 ? MINUS + s : s;
}

export function signed(value: number): string {
  if (value === 0) return '0';
  return (value > 0 ? '+' : MINUS) + Math.round(Math.abs(value)).toLocaleString('en-US');
}

/** 2_600_948 → "2.60M", 702_000 → "702k" */
export function compact(value: number, digits = 2): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? MINUS : '';
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(digits)}M`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k`;
  return `${sign}${Math.round(abs)}`;
}

export function signedCompact(value: number, digits = 2): string {
  if (value === 0) return '0';
  return (value > 0 ? '+' : '') + compact(value, digits);
}

export function percent(value: number, digits = 0): string {
  const s = `${Math.abs(value * 100).toFixed(digits)}%`;
  if (value === 0) return s;
  return (value > 0 ? '+' : MINUS) + s;
}

/** "2026-11-02" → "2 Nov" */
export function dayMonth(iso: string): string {
  const { m, d } = parts(iso);
  return `${d} ${MONTHS[m]}`;
}

/** "2026-11-02" → "Nov 2026" */
export function monthYear(iso: string): string {
  const { y, m } = parts(iso);
  return `${MONTHS[m]} ${y}`;
}

/** "2026-11-02" → "NOVEMBER 2026" */
export function monthHeading(iso: string): string {
  const { y, m } = parts(iso);
  return `${MONTHS_LONG[m]} ${y}`;
}

/** "2026-11-02" → "02" */
export function dayPadded(iso: string): string {
  return String(parts(iso).d).padStart(2, '0');
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso.slice(0, 10)) - Date.parse(fromIso.slice(0, 10))) / 86_400_000);
}
