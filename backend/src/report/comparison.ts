import type { DerivedFigure, Figure, InputFigure } from "./types.ts";

export function operands(figure: DerivedFigure, byId: ReadonlyMap<string, Figure>) {
  return figure.inputs.flatMap(input => byId.get(input.figureId) ?? []);
}

export function shareBasis(input: InputFigure) {
  const text = input.source.passage ?? "";
  if (/\badjusted (?:common )?shares?\b/i.test(text)) return "adjusted";
  if (/\bfully[ -]diluted\b/i.test(text)) return "fully diluted";
  if (/\bdiluted\b/i.test(text)) return "diluted";
  if (/\bbasic (?:common )?shares?\b/i.test(text)) return "basic common";
  if (/\bclass [A-Z] (?:common )?shares?\b/i.test(text)) return text.match(/\bclass [A-Z] (?:common )?shares?\b/i)![0].replace(/ shares?$/i, "");
  if (/\bcommon (?:stock|shares?)\b/i.test(text)) return "common";
  return "issuer";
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
