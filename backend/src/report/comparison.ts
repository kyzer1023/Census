import type { DerivedFigure, Figure, InputFigure } from "./types.ts";

export function operands(figure: DerivedFigure, byId: ReadonlyMap<string, Figure>) {
  return figure.inputs.flatMap(input => byId.get(input.figureId) ?? []);
}

/** The model picks the balances, but only cited row headings may name them. */
export function filingRatio(figure: DerivedFigure, byId: ReadonlyMap<string, Figure>) {
  if (figure.measure !== "filing_ratio" || figure.unit !== "fraction" || figure.inputs.length !== 2 ||
    !/^\s*numerator\s*\/\s*denominator\s*$/.test(figure.formula)) return;
  function row(name: string) {
    const id = figure.inputs.find(input => input.name === name)?.figureId;
    const input = id && byId.get(id);
    if (!input || input.kind !== "input" || input.sourceKind !== "filing" || input.measure !== "other" ||
      !input.measuredAt || !["USD", "SOL"].includes(input.unit) || input.value.startsWith("-")) return;
    const heading = /^([\p{L}][\p{L} &()\-/,.'’]{1,85}?)\s*:?\s+(?=\$?\s*\d)/u.exec(input.source.passage ?? "")?.[1];
    if (!heading || heading.toLowerCase() !== input.label.toLowerCase()) return;
    return { input, heading };
  }
  const left = row("numerator");
  const right = row("denominator");
  if (!left || !right || left.input.source.url !== right.input.source.url ||
      left.input.measuredAt !== right.input.measuredAt || left.input.unit !== right.input.unit ||
      left.heading.toLowerCase() === right.heading.toLowerCase() || Number(right.input.value) <= 0) return;
  return { left, right, date: left.input.measuredAt };
}

function shareBasis(input: InputFigure) {
  const text = input.source.passage ?? "";
  const shareClass = /\bclass ([A-Z])\b/i.exec(text)?.[1]?.toUpperCase();
  const basis = /\badjusted (?:common )?shares?\b/i.test(text) ? "adjusted"
    : /\bfully[ -]diluted\b/i.test(text) ? "fully diluted"
    : /\bdiluted\b/i.test(text) ? "diluted"
    : /\bbasic\b/i.test(text) ? "basic" : "";
  const common = /\bcommon (?:stock|shares?)\b/i.test(text);
  const parts = [basis, shareClass && "Class " + shareClass,
    common && (!basis || basis === "basic" || shareClass) && "common"];
  return parts.filter(Boolean).join(" ") || "issuer";
}

export function endpoint(figure: Figure, byId: ReadonlyMap<string, Figure>) {
  const inputs = figure.kind === "input" ? [figure] : operands(figure, byId);
  const input = inputs.find((item): item is InputFigure => item.kind === "input");
  if (!input?.measuredAt || inputs.some(item => item.kind !== "input" || item.measuredAt !== input.measuredAt)) return;
  const shares = inputs.find((item): item is InputFigure => item.kind === "input" && item.measure === "adjusted_common_shares");
  return { figure, date: input.measuredAt, source: input.sourceKind, basis: shares && shareBasis(shares) };
}

/** Only the runtime's separate cross-source check compares two sources on the same date. */
export function growthEndpoints(change: DerivedFigure, byId: ReadonlyMap<string, Figure>) {
  const direct = operands(change, byId);
  if (direct.length !== 2) return;
  const [a, b] = direct.map(figure => endpoint(figure, byId));
  if (!a || !b || a.date === b.date || a.source !== b.source || a.basis !== b.basis ||
    a.figure.measure !== b.figure.measure || a.figure.unit !== b.figure.unit ||
    !["gross_sol_per_adjusted_share", "adjusted_common_shares", "sol_holdings", "sol_usd_price"].includes(a.figure.measure)) return;
  return a.date < b.date ? { earlier: a, later: b } : { earlier: b, later: a };
}
