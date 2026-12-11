export interface Rational {
  numerator: bigint;
  denominator: bigint;
}

export function rational(numerator: bigint, denominator = 1n): Rational {
  if (denominator === 0n) throw new Error("Division by zero.");
  if (denominator < 0n) return rational(-numerator, -denominator);
  let a = numerator < 0n ? -numerator : numerator;
  let b = denominator;
  while (b !== 0n) [a, b] = [b, a % b];
  return { numerator: numerator / a, denominator: denominator / a };
}

export function decimal(value: string): Rational {
  const match = /^(-?)(\d{1,120})(?:\.(\d{1,120}))?(?:e([-+]?\d{1,3}))?$/i.exec(value);
  if (!match) throw new Error("Expected a decimal.");
  const [, sign, whole, fraction = "", exponent = "0"] = match;
  const places = fraction.length - Number(exponent);
  const n = BigInt(sign + whole + fraction);
  return places < 0 ? rational(n * 10n ** BigInt(-places)) : rational(n, 10n ** BigInt(places));
}

function fixed(value: Rational, places: number): string {
  const { numerator, denominator } = value;
  const unsigned = numerator < 0n ? -numerator : numerator;
  const scaled = unsigned * 10n ** BigInt(Math.max(0, places));
  const divisor = denominator * 10n ** BigInt(Math.max(0, -places));
  const rounded = (scaled * 2n + divisor) / (divisor * 2n);
  const digits = rounded.toString().padStart(places + 1, "0");
  const magnitude = places > 0
    ? (digits.slice(0, -places) + "." + digits.slice(-places)).replace(/\.?0+$/, "")
    : digits + (rounded === 0n ? "" : "0".repeat(Math.max(0, -places)));
  return (numerator < 0n && rounded !== 0n ? "-" : "") + magnitude;
}

export function serialize(value: Rational): { value: string; exact: boolean } {
  let remaining = value.denominator;
  let twos = 0;
  let fives = 0;
  while (remaining % 2n === 0n) { remaining /= 2n; twos++; }
  while (remaining % 5n === 0n) { remaining /= 5n; fives++; }
  if (remaining === 1n) return { value: fixed(value, Math.max(twos, fives)), exact: true };

  const n = value.numerator < 0n ? -value.numerator : value.numerator;
  const d = value.denominator;
  let exponent = n.toString().length - d.toString().length;
  if (exponent >= 0 ? n < d * 10n ** BigInt(exponent) : n * 10n ** BigInt(-exponent) < d) exponent--;
  return { value: fixed(value, 29 - exponent), exact: false };
}

export function display(value: Rational, unit: string): string {
  if (unit === "fraction") return fixed(rational(value.numerator * 100n, value.denominator), 2) + "%";
  if (unit === "percent") return fixed(value, 2) + "%";
  if (unit === "index") {
    const [whole, fraction = ""] = fixed(value, 2).split(".");
    return whole + "." + fraction.padEnd(2, "0");
  }
  if (unit === "SOL_per_share") return fixed(value, 4);
  const number = fixed(value, unit === "count" || unit === "shares" ? 0 : 2);
  const [whole, fraction] = number.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction ? "." + fraction : "");
  return unit === "USD" || unit === "USD_per_SOL" ? "$" + grouped : grouped + (unit === "SOL" ? " SOL" : "");
}
