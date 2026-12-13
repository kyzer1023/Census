# Census report API

Kyzer owns the API contract. These backend files are the source of truth:

- [backend/README.md](../backend/README.md) lists the endpoints, run states and evidence rules.
- [backend/src/report/types.ts](../backend/src/report/types.ts) defines the TypeScript shapes.
- [backend/fixtures/dfdv-report.json](../backend/fixtures/dfdv-report.json) is a sample payload. The API serves it with `usingFixture: true` until the first DFDV run completes.

## How the app uses it

The mobile data layer imports the backend report and market contracts as types.

| Endpoint | Screens |
| --- | --- |
| `GET /api/companies` | Companies, Watchlist, company header holdings and run status |
| `GET /api/companies/{id}/report` | Home "Checked finding", Company key finding and "Checked insights", Evidence sheet |
| `GET /api/insights` | Insights by issuer |

- **Every figure comes from a recorded tool result.** The app renders `figure.display` and never recalculates.
- **The Evidence sheet shows how each figure was made:** its formula, its inputs, each input's `measuredAt` and `publishedAt`, the source passage and link, and every check with its outcome and summary.
- **The Verified badge appears only for figures with `verification.status: "verified"`.** CoinGecko figures carry `figure.attribution` next to them.
- **The app shows run state:** `usingFixture`, a failed latest run with `lastRunError`, and outages from `unavailableTools`.
- **Base URL:** the app reads `EXPO_PUBLIC_API_URL`, for example `http://<your-LAN-IP>:8787` when testing on a phone. The production web build is served by the backend and uses the same origin. When the API can't be reached, the app shows the bundled DFDV fixture and says so on screen.
- **No secrets in `EXPO_PUBLIC_*`.** API keys live only in the backend `.env`.

## Market endpoints

[Shared market types](../backend/src/report/market-types.ts) define the responses. Public GET and HEAD routes use the same company IDs as the research reports.

| Route | Contents |
| --- | --- |
| `/api/summary?coin=SOL` | SOL holder count, change history coverage, latest change per company in `listing`, monthly net changes, concentration and CoinGecko mNAV |
| `/api/changes?coin=SOL&since=YYYY-MM-DD` | Changes in descending record date order, inclusive from the supplied date. The default cutoff is 90 days before the snapshot. |
| `/api/companies/{id}` | Current reported balance, fetch time, estimated USD value with quote time if available, mNAV, cost, history and sourced changes |

The server requests at most four companies’ histories and treasury details concurrently, with one shared snapshot for five minutes. Market routes return 503 when the directory is unavailable. A missing history leaves the last change null and excludes that company from the quiet count and median. The response distinguishes the directory size, the number with change records, and the number with treasury details.

The market views report CoinGecko record dates. A change in balance alone does not establish that a trade occurred. The research report uses the stricter filing measurement date for comparisons. The offline demo serves a labelled capture, while the normal app shows missing market data explicitly.
