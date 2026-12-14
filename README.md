# Census

Census is a CoinGecko hackathon project for researching publicly traded companies with digital asset treasuries.

Its research objective is to investigate whether a company's digital asset treasury strategy translates into meaningful economic value and cryptocurrency exposure for shareholders, and to identify the factors that influence that outcome.

In the Analytics MVP, a backend agent researches each company with read-only tools, checks its figures against the sources, and publishes insight reports with evidence and source links. DFDV is the first company and the benchmark the team verifies by hand. The [MVP plan](docs/mvp.md) records the agent design, team assignments, and follow-up work.

- **Live demo:** [census-4fjl.onrender.com](https://census-4fjl.onrender.com) (the free host may take about a minute to wake up)
- **Demo video:** [Watch on YouTube](https://youtu.be/lpuBFveunJs)

## Watch the demo

[Watch the narrated walkthrough](docs/demo/census-walkthrough.mp4) (1:58, 1080p, English captions and 11 chapters). DFDV stock rose 87.11% over 49 days while gross SOL per adjusted share fell 10.24%. Follow the figures back to the filings, see how borrowings affect the calculation, and compare the stock with holding SOL directly.

[![Census walkthrough showing the DFDV comparison, SEC evidence and market charts](docs/demo/census-preview.gif)](docs/demo/census-walkthrough.mp4)

The video shows the local app with [five saved Luna reports](docs/research/luna.md) and live CoinGecko data. The [credential-free demo](#run-the-combined-demo) replays the DFDV report and recorded market data. To see multiple companies in Insights, [generate the reports locally](#generate-and-check-five-reports).

## Screenshots

Captured from the credential-free demo (recorded filings and market data).

![Census company report showing SOL held, adjusted shares and gross SOL per share for DFDV](docs/screenshots/company-report.png)

![Census evidence and math screen with checks and the CoinGecko comparison](docs/screenshots/evidence-check.png)

![Census market overview with CoinGecko attribution](docs/screenshots/market-overview.png)

## Run locally with live market data

Use Node.js 24 or later. Put credentials in the Git-ignored root `.env` using [.env.example](.env.example) as a guide. Set your CoinGecko API tier and SEC contact. The local launcher binds to loopback, reads saved reports at startup and disables scheduled research. Viewing reports and refreshing the market incur no model calls. Live CoinGecko reads still consume provider credits.

```sh
npm --prefix backend ci
npm --prefix mobile ci
npm --prefix mobile run export:web
npm --prefix backend run local
```

Open [the DFDV report](http://127.0.0.1:8787/company/dfdv). Expand **Why did DFDV report a gain?** for the borrowing calculation and **DFDV stock vs holding SOL** for the matched price returns. [Insights](http://127.0.0.1:8787/insights) groups all published reports by issuer.

### Generate and check five reports

The following research command makes paid model calls. It requires `LLM_MODEL=gpt-6-luna` and uses the standard service tier. It runs at most two issuers at once and writes to `.census/reports/` unless `REPORT_STORE_DIR` is set. Stop the local server before refreshing and start it again afterwards to load the saved reports.

```sh
npm --prefix backend run research
npm --prefix backend run research:check
npm --prefix backend run local
```

The batch covers DFDV, Forward Industries, Upexi, Solana Company and BitGo. To retry one issuer use `npm --prefix backend run research -- btgo-us`. A batch result needs a checked SEC ratio and its two sourced inputs. DFDV must also reproduce its historical gross change. Failed or insufficient runs leave the previous report available. `research:check` fetches SEC documents again and checks the saved inputs, period and ratio arithmetic without calling a model. [Five-company findings](docs/research/luna.md)

For the live browser test, use the Playwright CLI commands below with `mobile/test/live.smoke.js` in place of `mobile/test/demo.smoke.js`.

## Run the combined demo

Use Node.js 24 or later. From the repository root, install the Expo dependencies once and start the demo.

```sh
npm --prefix mobile ci
npm --prefix mobile run demo
```

Open [Home](http://127.0.0.1:8787/) and choose **See why** to compare changes in SOL, adjusted shares and SOL per share. Choose **See evidence and math**, then expand **CoinGecko comparison** or **Filing excerpts** to inspect the sources.

Switch to **Holdings** on the [DFDV report](http://127.0.0.1:8787/company/dfdv) for history, or open **Market overview** from Home for highlights and charts. [Insights](http://127.0.0.1:8787/insights) lists the other findings. Open the CoinGecko per-share figure and expand **Source figures** to see the retrieval time separately from the unconfirmed measurement date.

The command exports the web app, replays recorded SEC, CoinGecko and Solana responses through the agent with a scripted model, and serves the UI and API together on loopback. It needs no credentials and keeps the report in memory. Freshness uses the current clock, so old quotes and pool readings will be flagged. Only DFDV has a report. The other companies come from the recorded directory. Market charts, activity and holdings history use a recorded CoinGecko snapshot. Regenerate it with `npm --prefix backend run market:record` using a treasury-enabled key.

Set `PORT` to change the port. Stop with Ctrl+C. Run `npm --prefix mobile test` to check the UI helpers against the replay.

For a browser smoke test, keep the demo running and use a second terminal at the repository root. These commands use Playwright CLI and a local Chrome installation.

```sh
npx --yes --package @playwright/cli@0.1.26 playwright-cli -s=census-demo open http://127.0.0.1:8787/
npx --yes --package @playwright/cli@0.1.26 playwright-cli -s=census-demo run-code --filename=mobile/test/demo.smoke.js
npx --yes --package @playwright/cli@0.1.26 playwright-cli -s=census-demo close
```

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

## Historical investor comparison

The [benchmark](backend/fixtures/dfdv-benchmark.json) is a dated research exhibit bundled with the app. Its two disclosures use DFDV's rounded adjusted shares. Census deducts SOL borrowings separately and uses full precision for changes. The company’s broader constant-price net result remains unreproduced because several historical balance inputs are unavailable.

`npm --prefix backend run benchmark` refreshes the historical prices using CoinGecko Pro and Yahoo Finance, and rebuilds the exhibit from the reviewed figures and the recorded shareholder letter. Re-export the app after an update. Both dates use the DFDV regular close and the exact 20:00 UTC SOL observation. The comparison excludes staking, distributions, tax and costs. A missing session, a split in the interval or an unmatched quote stops generation.

## Research and verification

Census verifies that each filing passage binds its value to the measurement date. It recomputes derived figures with exact rational arithmetic and requires the same measurement date for holdings and issuer-adjusted shares. The measure check distinguishes gross and net per-share figures. Only filing figures with a complete match and a record in Selina's registry receive the `verified` badge.

### How Coingecko API is used

CoinGecko supplies the directory through `/entities/list` and `/companies/public_treasury/solana`. Census reads balances and SOL per share from `/public_treasury/{id}`, dated balances and disclosure links from its `/transaction_history` endpoint, and timestamped SOL/USD quotes from `/simple/price`. The attribution is **Data provided by CoinGecko**.

Census applies the provisional 2% relative-difference tolerance only when both measurements have the same date. A [reviewed disclosure](backend/src/verify/treasury-disclosures.ts) or a proven balance in the linked SEC document can establish the measurement date. Earlier balances retain both their measurement and provider record dates. An unknown date leaves corroboration unavailable. CoinGecko-implied shares remain visible with an unconfirmed denominator and date.

### How Solana is used

The Solana pool check verifies the configured address, mint, and program owner. It reads the pool, validator list, and reserve at one finalized `getMultipleAccounts` slot and checks the current finalized epoch with `getEpochInfo`. Epoch lag flags the insight. Concentration measures use active and transient validator stake across the pool. Validator shares display as percentages and HHI displays as a 0–1 index.

### Check outcomes and reruns

A check can pass, flag a caveat, fail, or report unavailable evidence. A failed check drops the affected insight. Flags and unavailable optional comparisons stay visible. Run-time checks stay frozen. Report routes re-evaluate current freshness from the original observation times with windows of 60 minutes each for price and RPC, 30 days for provider balances, and 120 days for current filing balances.

Run `npm run agent:run -- dfdv --out report.json` from `backend/` with live credentials configured. To update the report served by a running backend, send `POST /admin/runs/dfdv` with the configured bearer token.

## Read reports

| Route | Response |
| --- | --- |
| `GET /health` | Listener status with no upstream requests. |
| `GET /api/companies` | SOL treasury companies and their latest report summaries. |
| `GET /api/summary?coin=SOL` | CoinGecko coverage, concentration, mNAV, monthly flows and latest changes. |
| `GET /api/changes?coin=SOL` | Recent balance changes. Optional inclusive `since=YYYY-MM-DD`. |
| `GET /api/companies/{id}` | Company record, history, and estimated USD value with quote time. |
| `GET /api/companies/{id}/report` | Latest completed company report, current freshness, and latest run status. |
| `GET /api/reports/dfdv` | The DFDV report, current freshness, and run status. |
| `GET /api/insights` | Published insights with current freshness across companies, with DFDV first. |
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
| `LLM_MODEL` | `gpt-6-luna`. |
| `LLM_API_KEY` | Backend bearer key. Leave empty to serve reports with the agent disabled. |
| `LLM_HTTP_HEADERS` | Optional JSON object of extra provider headers. |
| `AGENT_MAX_STEPS` | `40` model turns per run. |
| `AGENT_RUN_TIMEOUT_MS` | `600000` milliseconds per run. |
| `AGENT_SCHEDULE_MINUTES` | `360` minutes between batches. `0` disables scheduling. |
| `AGENT_MAX_COMPANIES` | `10` companies per scheduled batch, starting with DFDV. |
| `AGENT_ADMIN_TOKEN` | Optional bearer token for the server trigger. |
| `REPORT_STORE_DIR` | Optional writable directory for persisted reports and finished run state. The default store is in memory. |
| `CROSS_SOURCE_TOLERANCE` | `0.02` provisional relative-difference threshold for exact-date balances. |
| `STALE_PRICE_MINUTES`, `STALE_ONCHAIN_MINUTES` | `60` minutes each from the provider quote time or finalized RPC read. |
| `STALE_TREASURY_DAYS`, `STALE_FILING_DAYS` | `30` and `120` days from the provider or filing measurement date. |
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
