# Census report API

Kyzer owns the API contract. These backend files are the source of truth:

- [backend/README.md](../backend/README.md) lists the endpoints, run states and evidence rules.
- [backend/src/report/types.ts](../backend/src/report/types.ts) defines the TypeScript shapes.
- [backend/fixtures/dfdv-report.json](../backend/fixtures/dfdv-report.json) is a sample payload. The API serves it with `usingFixture: true` until the first DFDV run completes.

## How the app uses it

`mobile/src/data/types.ts` is a copy of the backend types plus the three response envelopes. When the backend types change, copy them again.

| Endpoint | Screens |
| --- | --- |
| `GET /api/companies` | Companies, Watchlist, company header holdings and run status |
| `GET /api/companies/{id}/report` | Home "Checked finding", Company key finding and "Checked insights", Evidence sheet |
| `GET /api/insights` | Home "Latest insights", Insights "Checked insights" |

- **Every figure comes from a recorded tool result.** The app renders `figure.display` and never recalculates.
- **The Evidence sheet shows how each figure was made:** its formula, its inputs, each input's `measuredAt` and `publishedAt`, the source passage and link, and every check with its outcome and summary.
- **The Verified badge appears only for figures with `verification.status: "verified"`.** CoinGecko figures carry `figure.attribution` next to them.
- **The app shows run state:** `usingFixture`, a failed latest run with `lastRunError`, and outages from `unavailableTools`.
- **Base URL:** the app reads `EXPO_PUBLIC_API_URL`, for example `http://<your-LAN-IP>:8787` when testing on a phone. The production web build is served by the backend and uses the same origin. When the API can't be reached, the app shows the bundled DFDV fixture and says so on screen.
- **No secrets in `EXPO_PUBLIC_*`.** API keys live only in the backend `.env`.

## Requested endpoints (not served yet)

The app keeps the original UI design and adds the report sections above. These design sections need CoinGecko market data the backend does not serve yet. Until each endpoint exists, the app shows a bundled sample (`mobile/src/data/market-sample.ts`, CoinGecko snapshot of 5 Dec 2026) and labels the section "Sample data · waiting for <endpoint>". Types are in `mobile/src/data/market-types.ts`. Company IDs are the same as in `/api/companies`.

All of this is CoinGecko-reported data. The app labels it as CoinGecko's ("Reported"), never as Verified, and shows each value's date.

| Endpoint | Returns | Screens | CoinGecko source |
| --- | --- | --- | --- |
| `GET /api/summary?coin=SOL` | `Summary` | Home highlight cards (gone quiet), Insights (monthly net, who holds it, mNAV, data freshness), Companies coin chip counts, Settings snapshot and coverage | `/entities/list`, `/public_treasury/{id}`, `/public_treasury/{id}/transaction_history` |
| `GET /api/changes?coin=SOL&since=YYYY-MM-DD` | `{ since, changes: Change[] }`, newest first | Home highlight cards, "Also moved" and timeline, Activity, Company "Reported changes" | `/public_treasury/{id}/transaction_history` |
| `GET /api/companies/{id}` | `MarketCompany` | Company hero (exchange, last change), holdings chart, "At a glance" (mNAV, cost basis, report count) | `/public_treasury/{id}`, `/public_treasury/{id}/transaction_history` |
| Extra fields on each `/api/companies` item | `lastChange { date, delta, sourceUrl? }`, `exchange`, `holdings.asOf` | Companies rows (last change), Bought/Sold/Quiet filters, "Recent" sort, Watchlist | `/public_treasury/{id}/transaction_history` |

Notes for the backend:

- The CoinGecko client already calls these endpoints. Its `history` reader keeps only date and balance, so it would also need to keep `holding_net_change` and `source_url`. Its `treasury` reader would need mNAV and `total_entry_value_usd`.
- `Summary` fields: `snapshotDate`, `coinCounts`, `treasuryCount`, `datasetCompanyCount`, `medianDaysSinceLastChange`, `quiet` (no change in 90 days), `noCostBasisCount`, `monthlyNet`, `concentration` (top 3 plus others), `mnav` and `mnavCount`. Totals are sums over CoinGecko records, not report figures.
- The app picks the highlight cards (latest add of at least 100k SOL, biggest sale, net change, buy streak) from `/api/changes`. The backend can serve them precomputed instead if preferred.
- The key-finding tiles show the served per-share change. The SOL held and shares tiles would also show a % change if the report included `relative_difference` figures for holdings and shares; until then they show the from → to values.
- BTC and ETH chips show CoinGecko counts from `/api/summary`. Their company lists need the backend to cover those coins, which is outside the SOL-only MVP.
- Watchlist alerts need a notification service, which the MVP plan excludes.
