# Backend report reference

The report JSON uses schema version 2. The implementation types and offline fixture define the fields served to the app. [TypeScript contract](src/report/types.ts) · [DFDV fixture](fixtures/dfdv-report.json)

## Report endpoints

- `GET /api/companies` returns `agentConfigured` and an array of company summaries. `holdings` is CoinGecko's reported SOL balance with its fetch time and attribution, or `null` when unavailable.
- `GET /api/companies/{id}/report` returns the company, `report`, `usingFixture`, `lastRunStatus`, `lastRunAt`, `lastRunFinishedAt`, `lastRunError`, and `unavailableTools`. A known company without a report has `report: null`. An unknown company returns HTTP 404.
- `GET /api/reports/dfdv` returns the same envelope as `GET /api/companies/dfdv/report`.
- `GET /api/insights` returns an `items` array sorted by company with DFDV first. Each item contains an insight, its cited figures, the figures named by its checks, and their formula inputs. The company report includes the full trace and source links.
- `POST /admin/runs/{id}` accepts a bearer token when `AGENT_ADMIN_TOKEN` is set. A request returns HTTP 202 when accepted, 401 for invalid authorization, 404 for an unknown company, 409 while a run is in progress, or 503 without a configured model.

Census reads up to ten pages of 250 CoinGecko entities. A SOL holder without a matching entity still has reported holdings and a company ID derived from its symbol. Its runs skip CoinGecko tools that require an entity ID.

## Run state

`lastRunStatus` is `never_run`, `running`, `completed`, or `failed`. The report stays readable while a new run is active. When a run fails, show the last successful report, its generation time, and a failure notice. For DFDV, show the fixture with `usingFixture: true` until a run completes. Use the envelope's `unavailableTools` to name the outages from the last finished run. During a run, these are the outcomes from the previous finished run.

The server uses one report store per process. `REPORT_STORE_DIR` persists finished run state and reports across restarts. The standalone CLI writes its results to `--out` when requested. Use the server's admin route to update the server's report.

## Insight evidence

- `claim` is ready to display. `measureLabel` names the metric. `reportedBy` attributes company-reported measures such as DFDV's net SOL per share at a constant SOL price.
- `figureIds` points into `report.figures`. Display a figure's `display` text. `value` is a decimal string at full precision when `exact` is true and at 30 significant digits for repeating decimals.
- A derived figure has a `formula` and named `inputs`. Follow the input figure IDs to their timestamps and sources.
- An input's `measuredAt` says when its value applies. `publishedAt` says when EDGAR published it or when Census fetched the API response. Preserve the disclosure date, SOL quote time, and Solana read time separately.
- Follow input `source` and insight `sourceIds` to the filing passages or other source pages. Show the CoinGecko attribution wherever you display a CoinGecko input or an estimate based on it. Mark stake pool figures with `scope: "pool_wide"` as metrics for the whole pool.
- Render check summaries next to the affected `figureIds`. Cross-source evidence includes the tolerance, dates, and relative difference for each comparable pair. The holdings comparison uses the CoinGecko balance in effect on the filing date. Implied shares require a matching date. Staleness evidence gives the measurement time and limit. Pool identity evidence records the pool address, mint, epoch, and read time.
- `pass` marks a confirmed check. `flag` keeps the insight with evidence of the issue. `fail` removes the affected insight. `unavailable` means a required tool call failed. A cross-source outage keeps insights whose cited figures were produced.
- Display a verified badge only for `verification.status: "verified"`. The manual registry supplies this status. Agent checks have their own results.

`toolCalls` records provenance for each figure with its tool name, call time, arguments, and associated IDs. `initiator: "runtime"` marks calls made by a check. `droppedInsights` records why Census removed a submitted claim. `criteria` records the tolerances and staleness windows applied during the run.
