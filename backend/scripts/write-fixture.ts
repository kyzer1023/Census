import { writeFile } from "node:fs/promises";
import { generateFixture } from "./fixture.ts";

const report = await generateFixture();
if (report.insights.length !== 4 || report.droppedInsights.length) {
  const issues = report.droppedInsights.map(insight => insight.reason + " " + insight.checks?.flatMap(check =>
    check.check === "source_recomputation" ? check.evidence.mismatches : []).map(item => item.reason).join(", "));
  throw new Error("The DFDV benchmark fixture lost an insight. " + issues.join("; "));
}
await writeFile(new URL("../fixtures/dfdv-report.json", import.meta.url), JSON.stringify(report, null, 2) + "\n");
