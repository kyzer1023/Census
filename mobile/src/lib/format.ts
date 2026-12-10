// Number and date formatting. Signed values always use "+" or the true minus sign "−".

const MINUS = '−';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
];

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

function parts(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m: m - 1, d };
}

/** "2026-11-02" → "2 Nov 2026" */
export function date(iso: string): string {
  const { y, m, d } = parts(iso);
  return `${d} ${MONTHS[m]} ${y}`;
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
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000);
}
