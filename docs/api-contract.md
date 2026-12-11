# Census report API

Kyzer owns the API contract. These backend files are the source of truth:

- [backend/README.md](../backend/README.md) lists the endpoints, run states and evidence rules.
- [backend/src/report/types.ts](../backend/src/report/types.ts) defines the TypeScript shapes.
- [backend/fixtures/dfdv-report.json](../backend/fixtures/dfdv-report.json) is a sample payload. The API serves it with `usingFixture: true` until the first DFDV run completes.

## How the app uses it

`mobile/src/data/types.ts` is a copy of the backend types plus the three response envelopes. When the backend types change, copy them again.

| Endpoint | Screens |
| --- | --- |
| `GET /api/companies` | Companies, Watchlist, company header holdings |
| `GET /api/companies/{id}/report` | Home (DFDV), Company report, Evidence sheet |
| `GET /api/insights` | Home (latest insights), Insights |

- **Every figure comes from a recorded tool result.** The app renders `figure.display` and never recalculates.
- **The Evidence sheet shows how each figure was made:** its formula, its inputs, each input's `measuredAt` and `publishedAt`, the source passage and link, and every check with its outcome and summary.
- **The Verified badge appears only for figures with `verification.status: "verified"`.** CoinGecko figures carry `figure.attribution` next to them.
- **The app shows run state:** `usingFixture`, a failed latest run with `lastRunError`, and outages from `unavailableTools`.
- **Base URL:** the app reads `EXPO_PUBLIC_API_URL`, for example `http://<your-LAN-IP>:8787` when testing on a phone. The production web build is served by the backend and uses the same origin. When the API can't be reached, the app shows the bundled DFDV fixture and says so on screen.
- **No secrets in `EXPO_PUBLIC_*`.** API keys live only in the backend `.env`.

## Not served yet

The design has summary cards (biggest sale, net change since a date, gone quiet, monthly net flow, concentration, mNAV), a holdings history chart and an activity timeline. No endpoint serves this data, so the app hides them. Agree on an endpoint with Kyzer before bringing any of them back.
