// Date formatting only. Figures arrive pre-formatted from the backend (`figure.display`).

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

/** Holdings value strings like "2600948" → "2,600,948". Formatting only, no arithmetic. */
export function groupDigits(value: string): string {
  const [whole, frac] = value.split('.');
  const sign = whole.startsWith('-') ? '−' : '';
  const digits = whole.replace('-', '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return sign + digits + (frac ? `.${frac}` : '');
}
