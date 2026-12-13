import type { CompanyProfile } from "../companies/profiles.ts";
import { netChange } from "../tools/evidence.ts";
import { endpoint, filingRatio, growthEndpoints, operands } from "./comparison.ts";
import { topFiveValidatorShare } from "./figures.ts";
import type { DerivedFigure, Figure, InputFigure, MeasureId } from "./types.ts";

function movement(change: DerivedFigure) {
  if (change.value === "0") return "was unchanged";
  return change.value.startsWith("-") ? "fell " + change.display.slice(1) : "rose " + change.display;
}

function disclosedAmount(issuer: string, figure: InputFigure) {
  const passage = figure.source.passage ?? "";
  const dated = figure.display + " on " + figure.measuredAt + ".";
  // Use an actual row heading when a nonstandard filing metric has one.
  const heading = /^([\p{L}][\p{L} /-]{1,78}?)\s+(?=\p{Sc}|\d)/u.exec(passage)?.[1];
  if (heading && figure.label.toLowerCase().endsWith(heading.toLowerCase())) {
    return issuer + " reported " + heading.toLowerCase() + " of " + dated;
  }
  const action = /\b(?:the company|the issuer|we) (borrowed|repaid)\s+(\$[\d,]+(?:\.\d+)?)(?=\s|[.;]|$)/i.exec(passage);
  if (action && action[2] === figure.display && figure.unit === "USD") {
    return issuer + " " + action[1].toLowerCase() + " " + dated;
  }
  return issuer + "'s filing reports " + dated;
}

function poolClaim(name: string, inputs: InputFigure[]) {
  const pool = inputs.filter(input => input.sourceKind === "onchain");
  if (!pool.length || pool.some(item => item.callId !== pool[0].callId)) return;
  const details = pool.map(item => {
    if (item.measure === "pool_total_sol") return "total stake was " + item.display;
    if (item.measure === "pool_validator_count") return "the validator count was " + item.display;
    if (item.unit === "index") return "HHI was " + item.display + (item.value === "1" ? ", the maximum possible concentration" : "");
    const label = item.label === topFiveValidatorShare.label ? "top-five validators' combined" : "top validator's";
    return "the " + label + " share was " + item.display;
  });
  return "Across the " + name + " pool, " + new Intl.ListFormat("en").format(details) + ".";
}

// The model selects the evidence. Only verified operands supply numbers, dates,
// ordering and direction in the published sentence.
export function renderClaim(profile: CompanyProfile, measure: MeasureId, figures: Figure[]): string | undefined {
  const byId = new Map(figures.map(item => [item.id, item]));
  const inputs = figures.filter(item => item.kind === "input");
  const selected = figures.filter(item => item.measure === measure);
  const [first] = selected;
  const issuer = profile.company.ticker;
  const unknown = ", with the effective date and share denominator unconfirmed.";
  switch (measure) {
    case "filing_ratio": {
      if (first.kind !== "derived" || selected.length !== 1 || figures.length !== 3) return;
      const pair = filingRatio(first, byId);
      if (!pair) return;
      const { left, right, date } = pair;
      return issuer + " reported “" + left.heading + "” of " + left.input.display + " on " + date +
        ", equivalent to " + first.display + " of “" + right.heading + "” (" + right.input.display + ").";
    }
    case "pool_validator_concentration":
    case "pool_validator_count":
    case "pool_total_sol":
      return poolClaim(profile.stakePool?.name ?? "stake", inputs);
    case "net_sol_per_share_constant_price": {
      if (first.kind !== "input" || selected.length !== 1) return;
      const subject = issuer + " reported that net SOL per share at a constant SOL price ";
      if (first.unit !== "percent") return subject + "was " + first.display + " on " + first.measuredAt + ".";
      const change = netChange(first.source.passage!, first.source.datePassage ?? "", first.value, first.measuredAt);
      if (!change) return;
      const amount = first.value === "0" ? "" : " " + first.display.replace(/^-/, "");
      return subject + change.verb + amount + " from " + change.start + " to " + first.measuredAt + ".";
    }
    case "gross_treasury_usd": {
      if (first.kind !== "derived" || selected.length !== 1) return;
      const direct = operands(first, byId).filter(item => item.kind === "input");
      const balance = direct.find(item => item.measure === "sol_holdings");
      const quote = direct.find(item => item.measure === "sol_usd_price");
      if (!balance?.measuredAt || !quote) return;
      return issuer + "'s estimated gross treasury value was " + first.display + " using " + balance.display +
        " measured on " + balance.measuredAt + " and CoinGecko's " + quote.display + " quote at " + quote.measuredAt + ".";
    }
    case "implied_share_count":
      return "CoinGecko's reported holdings and SOL per share imply " + first.display + " shares" + unknown;
    case "coingecko_sol_per_share":
      return "CoinGecko reported " + first.display + " SOL per share" + unknown;
    case "other":
      if (selected.length !== 1) return;
      return first.kind === "input" ? disclosedAmount(issuer, first)
        : "The calculation using the cited inputs gives " + first.display + ".";
  }

  const changes = figures.filter((item): item is DerivedFigure => item.kind === "derived" && item.measure === "relative_difference");
  const pairs = changes.map(item => ({ item, pair: growthEndpoints(item, byId) }));
  const primary = measure === "relative_difference" ? pairs[0]?.pair?.earlier.figure.measure : measure;
  if (!primary) return;
  const points = figures.filter(item => item.measure === primary).map(item => endpoint(item, byId))
    .filter(point => point !== undefined).sort((a, b) => a.date.localeCompare(b.date));
  if (!points.length || points.length > 2) return;
  const [start, end] = points;
  const provider = start.source === "coingecko_treasury";
  const subject = primary === "gross_sol_per_adjusted_share" ? issuer + "'s gross SOL per " + start.basis + " share"
    : primary === "adjusted_common_shares" ? issuer + "'s " + start.basis + " shares"
    : primary === "sol_usd_price" ? (start.source === "filing" ? issuer + "'s reported SOL price" : "The CoinGecko SOL quote")
    : (provider ? "CoinGecko's reported " : "") + issuer + " SOL holdings";
  const plural = primary === "adjusted_common_shares" || primary === "sol_holdings";
  const amount = (point: typeof start) => {
    const approximate = primary === "adjusted_common_shares" && point.figure.kind === "input" &&
      /\b(approximately|about)\b/i.test(point.figure.source.passage ?? "");
    return (approximate ? "about " : "") + point.figure.display;
  };
  if (!end) {
    if (changes.length) return;
    return subject + (plural ? " were " : " was ") + amount(start) + " on " + start.date + ".";
  }
  if (start.date === end.date || start.basis !== end.basis || start.source !== end.source) return;
  const growth = new Map<MeasureId, DerivedFigure>();
  for (const { item, pair } of pairs) {
    if (!pair || pair.earlier.date !== start.date || pair.later.date !== end.date) return;
    const kind = pair.earlier.figure.measure;
    const belongs = (point: typeof start, id: string) => point.figure.id === id ||
      (point.figure.kind === "derived" && point.figure.inputs.some(input => input.figureId === id));
    if (growth.has(kind) || !belongs(start, pair.earlier.figure.id) || !belongs(end, pair.later.figure.id)) return;
    growth.set(kind, item);
  }
  const main = growth.get(start.figure.measure);
  const details = [];
  if (primary === "gross_sol_per_adjusted_share") {
    const holdings = growth.get("sol_holdings");
    const shares = growth.get("adjusted_common_shares");
    if (holdings) details.push("SOL holdings " + movement(holdings));
    if (shares) details.push(start.basis + " shares " + movement(shares));
  }
  return subject + " " + (main ? movement(main) : "went") + " from " + amount(start) + " on " + start.date +
    " to " + amount(end) + " on " + end.date + (details.length ? ", while " + details.join(" and ") : "") + ".";
}
