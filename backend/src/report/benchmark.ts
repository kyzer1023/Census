import { decimal, display, rational } from "../calc/rational.ts";
import type { Rational } from "../calc/rational.ts";
import { dfdvFilings } from "../companies/profiles.ts";
import { manualVerifications } from "../verify/manual-verifications.ts";
import { isRecord } from "../tools/live.ts";

export const dates = ["2026-08-12", "2026-09-30"] as const;
export const closeTime = (date: string) => Date.parse(date + "T20:00:00Z"); // Both are regular sessions in EDT.
const valid = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

export function stockPrices(raw: unknown) {
  const chart = isRecord(raw) && isRecord(raw.chart) ? raw.chart : undefined;
  const result: unknown = chart && Array.isArray(chart.result) && chart.result[0];
  if (!isRecord(result) || !isRecord(result.meta) || result.meta.symbol !== "DFDV" ||
    result.meta.currency !== "USD" || result.meta.instrumentType !== "EQUITY" ||
    result.meta.exchangeTimezoneName !== "America/New_York" || result.meta.dataGranularity !== "1d" ||
    (isRecord(result.events) && result.events.splits) || !isRecord(result.indicators) ||
    !Array.isArray(result.indicators.quote) || !Array.isArray(result.timestamp)) throw Error("Invalid DFDV price series or stock split.");
  const times: unknown[] = result.timestamp;
  const quote: unknown = result.indicators.quote[0];
  if (!isRecord(quote) || !Array.isArray(quote.close)) throw Error("Missing stock closes.");
  const closes: unknown[] = quote.close;
  return dates.map(date => {
    const open = Date.parse(date + "T13:30:00Z") / 1000;
    const close = closes[times.indexOf(open)];
    if (times.indexOf(open) !== times.lastIndexOf(open) || !valid(close)) throw Error("Missing or conflicting trading session.");
    return close.toFixed(2); // The exchange quotes these prices in cents. Remove float32 noise.
  });
}

export function solPrice(raw: unknown, date: string) {
  if (!isRecord(raw) || !Array.isArray(raw.prices)) throw Error("Missing SOL quotes.");
  const exact = raw.prices.filter(row => Array.isArray(row) && row[0] === closeTime(date));
  if (exact.length !== 1 || !valid(exact[0][1])) throw Error("No unique SOL quote at the stock close.");
  return String(exact[0][1]);
}

function change(start: Rational, end: Rational) {
  const base = start.numerator * end.denominator;
  const delta = rational(end.numerator * start.denominator - base, base);
  return (delta.numerator > 0n ? "+" : "") + display(delta, "fraction");
}

export function benchmark(letter: string, prices: { stock: string; sol: string }[], retrievedAt: string) {
  const evidence = /Our SOL-denominated liabilities totaled ([\d,]+) SOL as of September 30, 2026, versus ([\d,]+) SOL as of August 12, 2026, a [\d.]+% reduction\./.exec(letter);
  if (!evidence || prices.length !== dates.length) throw Error("Missing matched evidence.");
  function reviewed(date: string, measure: string) {
    const row = manualVerifications.find(r => r.companyId === "dfdv" && r.measuredAt === date && r.measure === measure);
    if (!row) throw Error("Missing reviewed benchmark figure.");
    return row.value;
  }
  const points = dates.map((date, i) => {
    const holdings = BigInt(reviewed(date, "sol_holdings"));
    const shares = BigInt(reviewed(date, "adjusted_common_shares"));
    const borrowed = BigInt(evidence[2 - i].replaceAll(",", ""));
    const { stock, sol } = prices[i];
    if (decimal(stock).numerator <= 0n || decimal(sol).numerator <= 0n) throw Error("Invalid price.");
    return { date, stock, sol, holdings, shares, borrowed, gross: rational(holdings, shares),
      after: rational(holdings - borrowed, shares) };
  });
  const [a, b] = points;
  return {
    retrievedAt, excerpt: evidence[0], letter: dfdvFilings.letter, earnings: dfdvFilings.earnings,
    stockSource: "https://finance.yahoo.com/quote/DFDV/history/?period1=1786492800&period2=1790812800",
    solSource: "https://www.coingecko.com/en/coins/solana/historical_data",
    grossChange: change(a.gross, b.gross), afterChange: change(a.after, b.after),
    issuerChange: "+" + reviewed(b.date, "net_sol_per_share_constant_price") + "%",
    stockChange: change(decimal(a.stock), decimal(b.stock)), solChange: change(decimal(a.sol), decimal(b.sol)),
    points: points.map(p => ({ date: p.date, at: new Date(closeTime(p.date)).toISOString(),
      stock: p.stock, sol: p.sol, holdings: String(p.holdings), shares: String(p.shares), borrowed: String(p.borrowed),
      gross: display(p.gross, "SOL_per_share"), after: display(p.after, "SOL_per_share") })),
  };
}
