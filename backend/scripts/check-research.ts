import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { display, rational } from "../src/calc/rational.ts";
import { parseConfig } from "../src/config.ts";
import { coverage, researchCompanies } from "../src/report/coverage.ts";
import { filingRatio } from "../src/report/comparison.ts";
import { createStore } from "../src/runs/store.ts";
import { balanceSheet } from "../src/tools/balance-sheet.ts";
import { createServices } from "../src/tools/services.ts";

const config = parseConfig(process.env);
const store = await createStore(null, config.reportStoreDir ?? fileURLToPath(new URL("../../.census/reports/", import.meta.url)));
const services = createServices(config);
for (const id of researchCompanies) {
  const company = store.companies().find(item => item.id === id);
  assert.ok(company, "Missing report for " + id);
  const { report } = store.response(company);
  assert.ok(report && report.run.model.model === "gpt-6-luna" && coverage(report).sufficient, "Insufficient research for " + id);
  const figures = new Map(Object.entries(report.figures));
  for (const insight of report.insights.filter(i => i.measure === "filing_ratio")) {
    const result = insight.figureIds.map(key => figures.get(key)).find(f => f?.measure === "filing_ratio");
    assert.ok(result?.kind === "derived");
    const pair = filingRatio(result, figures);
    assert.ok(pair?.date);
    const { left, right, date } = pair;
    const source = await services.sec.document(left.input.source.url);
    assert.equal(source.status, "ok");
    const filings = await services.sec.filings(source.data.cik);
    assert.equal(filings.status, "ok");
    assert.ok(filings.data.some(f => f.url === source.data.url && f.reportDate === date && ["10-K", "10-Q"].includes(f.form)));
    const rows = balanceSheet(source.data, date);
    for (const { input } of [left, right]) {
      assert.ok(rows.some(row => row.passage === input.source.passage && row.datePassage === input.source.datePassage &&
        row.label === input.label && row.value === input.value), "Source mismatch for " + id);
    }
    assert.equal(result.display, display(rational(BigInt(left.input.value), BigInt(right.input.value)), "fraction"));
    assert.ok(insight.claim.includes(result.display));
    console.log(id, date, result.label, result.display, source.data.url);
  }
}
