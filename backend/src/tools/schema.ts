import type { MeasureId, ToolId } from "../report/types.ts";
import { measures, units } from "../report/types.ts";
import { isRecord } from "../tools/live.ts";

const str = { type: "string" };
const int = { type: "integer" };
const measure = { ...str, enum: measures };
export const toolMeasures: Record<ToolId, readonly MeasureId[]> = {
  sec_filing: ["sol_holdings", "adjusted_common_shares", "net_sol_per_share_constant_price", "sol_usd_price", "other"],
  calculation: ["gross_sol_per_adjusted_share", "gross_treasury_usd", "implied_share_count", "relative_difference", "filing_ratio", "other"],
  coingecko_treasury: ["sol_holdings", "coingecko_sol_per_share"],
  coingecko_price: ["sol_usd_price"],
  solana_stake_pool: ["pool_total_sol", "pool_validator_concentration", "pool_validator_count"],
};
const unit = { ...str, enum: units };
const array = (items: object) => ({ type: "array", items });
const obj = (properties: Record<string, object>, required = Object.keys(properties)) =>
  ({ type: "object", properties, required, additionalProperties: false });
function tool(toolId: ToolId | null, description: string, parameters: ReturnType<typeof obj>) {
  return { toolId, description, parameters };
}

export const functions = {
  sec_balance_sheet: tool("sec_filing", "Read dated USD balances from the latest 10-Q or 10-K. Select two row IDs for a filing_ratio.", obj({})),
  sec_list_filings: tool("sec_filing", "List recent SEC filings by ticker or CIK.",
    obj({ ticker: str, cik: str, forms: array(str), limit: int }, [])),
  sec_filing_documents: tool("sec_filing", "List an EDGAR filing's documents and exhibits.",
    obj({ cik: str, accession: str })),
  sec_fetch_document: tool("sec_filing", "Read an EDGAR document. Use sec_find_passages to find precise evidence.",
    obj({ url: str })),
  sec_find_passages: tool("sec_filing", "Find verbatim windows in a fetched document by words or a number.",
    obj({ documentId: str, query: str, maxResults: int }, ["documentId", "query"])),
  sec_extract_figure: tool("sec_filing", "Record one figure with its exact value and cited EDGAR text. Use a separate datePassage for a table heading if needed. Supply value as an unformatted decimal string.",
    obj({ documentId: str, label: str, measure: { ...str, enum: toolMeasures.sec_filing }, unit,
      value: str, asOf: str, passage: str, datePassage: str, reportedBy: str },
      ["documentId", "label", "measure", "unit", "value", "asOf", "passage"])),
  coingecko_treasury: tool("coingecko_treasury", "Read CoinGecko's reported SOL balance and SOL per share for a company.",
    obj({ entityId: str })),
  coingecko_holdings_history: tool("coingecko_treasury", "Read the last reported CoinGecko SOL balance on or before a date.",
    obj({ entityId: str, asOf: str }, ["entityId"])),
  coingecko_sol_price: tool("coingecko_price", "Read CoinGecko's SOL/USD quote and quote time.", obj({})),
  solana_stake_pool: tool("solana_stake_pool", "Read the company's configured stake pool's mint, epoch, balances and pool-wide concentration.",
    obj({ poolAddress: str })),
  calculate: tool("calculation", "Calculate from figure IDs using named operands, +, -, *, / and parentheses. No numeric literals. Use fraction for a ratio you want displayed as a percentage.",
    obj({ label: str, measure: { ...str, enum: toolMeasures.calculation }, unit, expression: str,
      inputs: { type: "object", additionalProperties: str } })),
  submit_report: tool(null, "Finish by submitting one-sentence insights backed by tool figure IDs. Use placeholders such as {f1} for numbers. Optionally select pairs of sec_balance_sheet figure IDs to compare. Report any insights unaffected by outages.",
    obj({ comparisons: array(obj({ numerator: str, denominator: str })), insights: array(obj({
      claim: str, measure, figureIds: array(str),
      period: { anyOf: [obj({ kind: { const: "current" } }), obj({ kind: { const: "historical" }, dates: array(str) })] },
    })) }, ["insights"])),
};

export type FunctionName = keyof typeof functions;
export type ReadFunction = Exclude<FunctionName, "submit_report">;
export const modelTools = Object.entries(functions).map(([name, { description, parameters }]) =>
  ({ type: "function", name, description, parameters, strict: false }));

export function isFunction(value: string): value is FunctionName {
  return Object.hasOwn(functions, value);
}

export function acceptsShape(name: FunctionName, args: unknown): args is Record<string, unknown> {
  const { properties, required } = functions[name].parameters;
  return isRecord(args) && required.every((key) => Object.hasOwn(args, key)) &&
    Object.keys(args).every((key) => Object.hasOwn(properties, key));
}
