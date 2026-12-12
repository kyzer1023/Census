import { readFileSync } from "node:fs";
import { ScriptedModel } from "../src/agent/model.ts";
import { runAgent } from "../src/agent/runtime.ts";
import { dfdvFilings, dfdvProfile } from "../src/companies/profiles.ts";
import { parseConfig } from "../src/config.ts";
import type { MeasureId, Unit } from "../src/report/types.ts";
import { isReport } from "../src/report/validate.ts";
import { isRecord } from "../src/tools/live.ts";
import { createServices } from "../src/tools/services.ts";
import { recordedDir, replayRecordings } from "./recordings.ts";

const start = "2026-08-12";
const end = "2026-09-30";
const latest = "2026-12-04";
const shares = "The August 12 and September 30, 2026 calculations use approximately 32.8 million and 40.3 million adjusted shares, respectively.";
const holding = "Total SOL and SOL equivalents increased to 2,549,137 at September 30";
const net = "The constant-price comparison uses SOL at $117.99 on both dates and deducts both the April 2030 and July 2030 convertible notes at outstanding principal. This produces approximately 22.8% SPS growth.";
const startHoldings = "August 12, 2026 (Q2’26 Update) 2,311,523 +13%";
const latestHoldings = "SOL and SOL equivalents 2,628,799 2,633,717 NM";
const latestDates = "November 27, 2026 December 4, 2026 % Change";
const endDate = "increasing over 300% from August 12 through September 30, 2026.";

const call = (name: string, args: Record<string, unknown>) => ({ name, arguments: args });
function payload(previous: unknown[], index: number) {
  return isRecord(previous[index]) ? previous[index] : undefined;
}
function document(previous: unknown[], index: number) {
  const result = payload(previous, index);
  const data = isRecord(result) ? result.data : undefined;
  return isRecord(data) && typeof data.documentId === "string" ? data.documentId : "";
}
function figure(previous: unknown[], index: number, position = 0): string {
  const result = payload(previous, index);
  if (!isRecord(result) || !Array.isArray(result.figures)) return "";
  const item: unknown = result.figures[position];
  return isRecord(item) && typeof item.id === "string" ? item.id : "";
}
const history = { kind: "historical", dates: [start, end] };
const current = { kind: "current" };

type ReplayOptions = { includeProviderObservation?: boolean };

export function benchmarkModel(poolAddress: string, options: ReplayOptions = {}) {
  return new ScriptedModel((i, prior) => {
    const f = (turn: number, position?: number) => figure(prior, turn, position);
    const extract = (doc: number, label: string, measure: MeasureId, unit: Unit, value: string,
      asOf: string, passage: string, datePassage?: string) =>
      call("sec_extract_figure", { documentId: document(prior, doc), label, measure, unit, value, asOf, passage, datePassage });
    const calculate = (label: string, measure: MeasureId, unit: Unit, expression: string, inputs: Record<string, string>) =>
      call("calculate", { label, measure, unit, expression, inputs });
    if (i === 0) return [
      call("sec_fetch_document", { url: dfdvFilings.earnings }),
      call("sec_fetch_document", { url: dfdvFilings.letter }),
      call("sec_fetch_document", { url: dfdvFilings.update }),
    ];
    if (i === 3) return [
      extract(1, "August SOL and equivalents", "sol_holdings", "SOL", "2311523", start, startHoldings),
      extract(0, "September SOL and equivalents", "sol_holdings", "SOL", "2549137", end, holding, endDate),
      extract(1, "August adjusted common shares", "adjusted_common_shares", "shares", "32800000", start, shares, startHoldings),
      extract(1, "September adjusted common shares", "adjusted_common_shares", "shares", "40300000", end, shares),
      extract(1, "DFDV's reported net SPS change at a constant SOL price", "net_sol_per_share_constant_price",
        "percent", "22.8", end, net, shares),
      extract(2, "Latest disclosed SOL and equivalents", "sol_holdings", "SOL", "2633717", latest, latestHoldings, latestDates),
      call("coingecko_sol_price", {}),
      call("solana_stake_pool", { poolAddress }),
    ];
    if (i === 11) return [
      calculate("August gross SOL per adjusted share", "gross_sol_per_adjusted_share", "SOL_per_share",
        "sol / shares", { sol: f(3), shares: f(5) }),
      calculate("September gross SOL per adjusted share", "gross_sol_per_adjusted_share", "SOL_per_share",
        "sol / shares", { sol: f(4), shares: f(6) }),
      calculate("Estimated gross treasury USD", "gross_treasury_usd", "USD",
        "sol * quote", { sol: f(8), quote: f(9) }),
    ];
    if (i === 14) return [
      calculate("Gross SOL per adjusted share change", "relative_difference", "fraction",
        "(end - start) / start", { start: f(11), end: f(12) }),
      calculate("SOL holdings growth", "relative_difference", "fraction", "(end - start) / start", { start: f(3), end: f(4) }),
      calculate("Adjusted common share growth", "relative_difference", "fraction", "(end - start) / start", { start: f(5), end: f(6) }),
      ...(options.includeProviderObservation ? [call("coingecko_treasury", { entityId: "defi-dev" })] : []),
    ];
    const gross = f(11) && f(12) && f(14) && f(15) && f(16) ? [{
      claim: "DFDV's gross SOL per adjusted share moved from {" + f(11) + "} to {" + f(12) + "}, a change of {" + f(14) +
        "}, as SOL holdings grew {" + f(15) + "} and adjusted common shares grew {" + f(16) + "}.",
      figureIds: [f(3), f(4), f(5), f(6), f(11), f(12), f(14), f(15), f(16)],
      measure: "gross_sol_per_adjusted_share", period: history,
    }] : [];
    const companyReported = f(7) ? [{
      claim: "DFDV reported that net SOL per share at a constant SOL price rose {" + f(7) + "}.",
      figureIds: [f(7)], measure: "net_sol_per_share_constant_price", period: history,
    }] : [];
    const dollars = {
      claim: f(13) ? "DFDV's estimated gross treasury value was {" + f(13) + "} at the CoinGecko SOL quote."
        : "DFDV's estimated gross treasury value uses the CoinGecko SOL quote.",
      figureIds: f(13) ? [f(13)] : [], measure: "gross_treasury_usd", period: current,
    };
    const pool = {
      claim: f(10, 2) ? "Across the dfdvSOL pool, the top validator accounted for {" + f(10, 2) +
        "} of stake, the top-five validator share was {" + f(10, 3) + "}, and HHI was {" + f(10, 4) + "}, the maximum possible concentration."
        : "The largest validator's share measures concentration across the dfdvSOL pool.",
      figureIds: [f(10, 2), f(10, 3), f(10, 4)].filter(Boolean), measure: "pool_validator_concentration", period: current,
    };
    const providerShare = options.includeProviderObservation && f(17, 1);
    const provider = providerShare ? [{
      claim: "CoinGecko reports {" + providerShare + "} SOL per share with an unconfirmed effective date and share denominator.",
      figureIds: [providerShare], measure: "coingecko_sol_per_share", period: current,
    }] : [];
    return [call("submit_report", { insights: [...gross, ...companyReported, dollars, pool, ...provider] })];
  });
}

export async function generateFixture(fetchOverride?: typeof fetch, options: ReplayOptions = {}) {
  const metadata: unknown = JSON.parse(readFileSync(new URL("capture.json", recordedDir), "utf8"));
  if (!isRecord(metadata) || typeof metadata.capturedAt !== "string" || typeof metadata.poolAddress !== "string") {
    throw new Error("The fixture capture metadata is invalid.");
  }
  const clock = Date.parse(metadata.capturedAt);
  const config = parseConfig({ DFDVSOL_STAKE_POOL_ADDRESS: metadata.poolAddress });
  const services = createServices(config, { now: () => clock, fetch: fetchOverride ?? replayRecordings(config.solanaRpcUrl) });
  const result = await runAgent({
    services, config, model: benchmarkModel(config.stakePoolAddress, options), profile: dfdvProfile(config),
    trigger: "fixture", id: "fixture-" + metadata.capturedAt.slice(0, 10),
  });
  if (result.status !== "completed") throw new Error("The DFDV fixture failed with " + result.error.code + ".");
  if (!isReport(result.report)) throw new Error("The generated DFDV report is invalid.");
  return result.report;
}
