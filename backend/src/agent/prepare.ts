import { readFileSync } from "node:fs";
import type { CompanyProfile } from "../companies/profiles.ts";
import type { InsightDraft } from "../report/types.ts";
import { isRecord } from "../tools/live.ts";
import type { ToolSession } from "../tools/session.ts";
import { isReport } from "../report/validate.ts";

// Reuse the citation locations and formulas of an already reviewed historical
// comparison. Fetch the documents again and never import values as tool results.
async function recheckHistory(session: ToolSession) {
  const saved: unknown = JSON.parse(readFileSync(new URL("../../fixtures/dfdv-report.json", import.meta.url), "utf8"));
  if (!isReport(saved) || saved.company.id !== "dfdv") return [];
  const figures = saved.figures;
  const history = saved.insights.filter(i => i.period.kind === "historical");
  const ids = new Map<string, string>();
  const documents = new Map<string, string>();
  async function resolve(id: string): Promise<string | undefined> {
    if (ids.has(id)) return ids.get(id);
    const input = figures[id];
    if (!input) return;
    if (input.kind === "input") {
      if (input.sourceKind !== "filing" || input.verification.status !== "verified") return;
      const { url, passage, datePassage } = input.source;
      if (!documents.has(url)) {
        const doc = await session.call("sec_fetch_document", { url }, "runtime");
        if (doc.status !== "ok" || !isRecord(doc.data) || typeof doc.data.documentId !== "string") return;
        documents.set(url, doc.data.documentId);
      }
      const result = await session.call("sec_extract_figure", {
        documentId: documents.get(url), passage, datePassage, value: input.value, asOf: input.measuredAt,
        label: input.label, measure: input.measure, unit: input.unit,
      }, "runtime");
      if (result.status !== "ok" || !isRecord(result.data) || !result.data.dateBound) return;
      ids.set(id, result.figures[0].id);
    } else {
      const inputs: Record<string, string> = {};
      for (const item of input.inputs) {
        const key = await resolve(item.figureId);
        if (!key) return;
        inputs[item.name] = key;
      }
      const result = await session.call("calculate", { label: input.label, measure: input.measure,
        unit: input.unit, expression: input.formula, inputs }, "runtime");
      if (result.status !== "ok") return;
      ids.set(id, result.figures[0].id);
    }
    return ids.get(id);
  }
  const drafts: InsightDraft[] = [];
  for (const insight of history) {
    const figureIds: string[] = [];
    for (const id of insight.figureIds) {
      const next = await resolve(id);
      if (next) figureIds.push(next);
    }
    if (figureIds.length === insight.figureIds.length) {
      drafts.push({ measure: insight.measure, period: insight.period, figureIds, claim: "Reviewed historical comparison." });
    }
  }
  return drafts;
}

export async function prepareResearch(profile: CompanyProfile, session: ToolSession) {
  const drafts = profile.company.id === "dfdv" ? await recheckHistory(session) : [];
  const sheet = await session.call("sec_balance_sheet", {}, "runtime");
  const rows = sheet.status === "ok" ? sheet.figures.map(f => [f.id, f.label, f.value]) : [];
  const entityId = profile.company.coingeckoEntityId;
  if (entityId) {
    const treasury = await session.call("coingecko_treasury", { entityId }, "runtime");
    if (treasury.status === "ok") {
      const share = treasury.figures.find(f => f.measure === "coingecko_sol_per_share");
      if (share) drafts.push({ measure: share.measure, figureIds: [share.id], period: { kind: "current" },
        claim: "Provider observation." });
    }
  }
  if (profile.stakePool) {
    const pool = await session.call("solana_stake_pool", { poolAddress: profile.stakePool.address }, "runtime");
    if (pool.status === "ok") drafts.push({ measure: "pool_validator_concentration",
      figureIds: pool.figures.filter(f => f.measure === "pool_validator_concentration").map(f => f.id),
      period: { kind: "current" }, claim: "Pool concentration." });
  }
  const ready = drafts.map(draft => draft.measure);
  const prompt = [
    "The runtime has already prepared these measures for verification: " + JSON.stringify(ready) + ". Do not repeat them.",
    rows.length ? "Here are the latest SEC balance sheet USD balances as [figure ID, row label, dollars]. " +
      JSON.stringify({ sheet: sheet.status === "ok" && sheet.data, rows }) +
      " Choose one or two informative pairs for shareholders, e.g. pledged or restricted assets versus total assets, debt versus liquid assets. " +
      "Pass each pair as {numerator: figure ID, denominator: figure ID} in submit_report.comparisons. The runtime will call calculate and check the results. Use exact IDs, no labels. " : "",
    "Research additional SOL observations if available. Do not assume a cash balance is SOL. After up to six additional tool calls, call submit_report. You can submit comparisons with an empty insights array. No prose outside tool calls.",
  ].join(" ");
  return { prompt, drafts };
}

export async function selectedRatios(pairs: unknown, session: ToolSession): Promise<InsightDraft[]> {
  if (!Array.isArray(pairs)) return [];
  const drafts: InsightDraft[] = [];
  for (const pair of pairs.slice(0, 3)) {
    if (!isRecord(pair) || typeof pair.numerator !== "string" || typeof pair.denominator !== "string") continue;
    const left = session.figures.get(pair.numerator);
    if (left?.kind !== "input" || !left.measuredAt) continue;
    const result = await session.call("calculate", { label: "Balance sheet comparison", measure: "filing_ratio",
      unit: "fraction", expression: "numerator / denominator",
      inputs: { numerator: pair.numerator, denominator: pair.denominator } }, "agent");
    if (result.status !== "ok") continue;
    drafts.push({ claim: "Selected balance sheet comparison.", measure: "filing_ratio",
      period: { kind: "historical", dates: [left.measuredAt] }, figureIds: [result.figures[0].id] });
  }
  return drafts;
}
