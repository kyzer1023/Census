# Census

Census is a CoinGecko hackathon project for researching publicly traded companies with digital asset treasuries.

Its research objective is to investigate whether a company's digital asset treasury strategy translates into meaningful economic value and cryptocurrency exposure for shareholders, and to identify the factors that influence that outcome.

In the Analytics MVP, a backend agent researches each company with read-only tools, checks its figures against the sources, and publishes insight reports with evidence and source links. DFDV is the first company and the benchmark the team verifies by hand. The [MVP plan](docs/mvp.md) records the agent design, team assignments, and follow-up work.

## Run the backend

Install Node.js 24 or later. Copy [.env.example](.env.example) to a Git-ignored root `.env` if you want local overrides. Run from the repository root.

```sh
cd backend
npm ci
npm run dev
```

Open `http://localhost:8787/health`. The DFDV report is available immediately from the bundled fixture. Add `LLM_API_KEY` to enable runs and set `LLM_HTTP_HEADERS` if your provider requires extra headers. Set `AGENT_ADMIN_TOKEN` to enable the server's on-demand trigger.

| Command in `backend/` | Result |
| --- | --- |
| `npm run typecheck` | Check the server, tests, and scripts. |
| `npm test` | Run the backend tests offline. |
| `npm run build` | Compile the server to `backend/dist`. |
| `npm start` | Run the compiled server with the process environment. |
| `npm run agent:run -- dfdv --out report.json` | Run standalone DFDV research and write a new local report file. |
| `npm run fixture` | Regenerate the DFDV fixture offline. |
| `npm run record` | Refresh the recorded DFDV source responses using live read-only requests. |

## Research and verification

CoinGecko supplies the SOL treasury directory, reported balances, historical balances, SOL per share, and the timestamped SOL/USD quote. The SEC tool finds filing passages for holdings and share counts. Solana RPC supplies the stake pool mint, epoch, and validator balances. The agent calculates derived figures with exact rational arithmetic and cites the tool results in each insight.

Before Census publishes an insight, it checks the cited figures and calculations, compares dated CoinGecko and filing figures, distinguishes per-share measures, checks dates and staleness, and verifies the configured stake pool mint when applicable. Flags stay visible with their evidence. A failed check drops the affected insight. The report lists tool outages and keeps insights whose own inputs are available.

The DFDV fixture reproduces the decline from 0.0705 to 0.0633 gross SOL per adjusted share and attributes the separate 22.8% net increase at a constant SOL price to DFDV. The fixture uses recorded EDGAR, CoinGecko, and Solana responses. The verification criteria use provisional tolerances and staleness limits. The `verified` badge comes from Selina's manual registry. The agent publishes its results as checks.

## Read reports

| Route | Response |
| --- | --- |
| `GET /health` | Listener status with no upstream requests. |
| `GET /api/companies` | SOL treasury companies and their latest report summaries. |
| `GET /api/companies/{id}/report` | Latest completed company report and latest run status. |
| `GET /api/reports/dfdv` | The DFDV report and run status. |
| `GET /api/insights` | Published insights across companies, with DFDV first. |
| `POST /admin/runs/{id}` | Start an on-demand server run with the configured bearer token. |

The read routes accept `HEAD` and cross-origin requests. The admin route is available only when `AGENT_ADMIN_TOKEN` is set and has no cross-origin access. The server keeps the last completed report during an active or failed run. It uses the DFDV fixture until the first DFDV run completes.

The scheduler starts a company batch when the configured backend starts and waits between batches. Set `AGENT_SCHEDULE_MINUTES=0` to run on demand. The CLI runs independently and can export a report for inspection. Use the server's admin endpoint to update the reports served by that server. [Backend report reference](backend/README.md)

## Environment variables

| Variable | Default or purpose |
| --- | --- |
| `PORT`, `HOST` | `8787` and `0.0.0.0`. |
| `COINGECKO_API_KEY` | Optional backend key. A key enables the treasury and directory endpoints available to its tier. |
| `COINGECKO_API_TIER` | `demo`. Set `pro` for a Pro key. |
| `SOLANA_RPC_URL` | `https://api.mainnet-beta.solana.com`. |
| `DFDVSOL_STAKE_POOL_ADDRESS` | The mainnet pool address in the environment template. |
| `SEC_USER_AGENT` | `Census Research research@example.com`. Set a project name and contact for deployment. |
| `LLM_BASE_URL` | `https://codex.dexai.link/v1`. The runtime appends `/responses`. |
| `LLM_MODEL` | `gpt-6.2-sol`. |
| `LLM_API_KEY` | Backend bearer key. Leave empty to serve reports with the agent disabled. |
| `LLM_HTTP_HEADERS` | Optional JSON object of extra provider headers. |
| `AGENT_MAX_STEPS` | `40` model turns per run. |
| `AGENT_RUN_TIMEOUT_MS` | `300000` milliseconds per run. |
| `AGENT_SCHEDULE_MINUTES` | `360` minutes between batches. `0` disables scheduling. |
| `AGENT_MAX_COMPANIES` | `10` companies per scheduled batch, starting with DFDV. |
| `AGENT_ADMIN_TOKEN` | Optional bearer token for the server trigger. |
| `REPORT_STORE_DIR` | Optional writable directory for persisted reports and finished run state. The default store is in memory. |
| `CROSS_SOURCE_TOLERANCE` | `0.02` relative difference. |
| `STALE_PRICE_MINUTES`, `STALE_ONCHAIN_MINUTES` | `60` minutes each. |
| `STALE_TREASURY_DAYS`, `STALE_FILING_DAYS` | `30` and `120` days. |
| `STATIC_DIR` | Optional path to an Expo web export. |

Keep credentials in the backend environment. On a phone, use your computer's LAN address or the public API URL to reach the backend.

## Run the Expo starter

```sh
cd mobile
npm ci
npm start
```

Scan the QR code with Expo Go on a phone on the same network. For local web development, run `npm run web` from `mobile/`.

## Serve the Expo web export

Run from the repository root after installing backend dependencies.

```sh
cd mobile
npm ci
npx expo export --platform web
cd ../backend
npm run build
STATIC_DIR=../mobile/dist npm start
```

In PowerShell, set `$env:STATIC_DIR = '../mobile/dist'` before running `npm start`. Open `http://localhost:8787`.

## Deploy the demo

1. In Render, create a Blueprint for this repository. The Docker image includes the Expo web export and the DFDV fixture. [Render Blueprint](render.yaml)
2. Set the backend credentials and provider headers in the service environment. Set `COINGECKO_API_TIER=pro` if you use a Pro key. Set `SOLANA_RPC_URL` if you use a dedicated mainnet endpoint.
3. Check `/health` and `/api/reports/dfdv` on the assigned public URL. Then open the root URL on a phone.

On Railway, connect the repository with its root Dockerfile and configure the service variables. On Fly.io, run `fly launch --no-deploy`, set the internal port to 8787, add the backend secrets, and run `fly deploy`. [Railway Dockerfile guide](https://docs.railway.com/builds/dockerfiles) · [Fly.io Dockerfile guide](https://fly.io/docs/languages-and-frameworks/dockerfile/)
