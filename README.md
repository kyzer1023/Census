# Census

Census is a CoinGecko hackathon project for researching publicly traded companies with digital asset treasuries.

Its research objective is to investigate whether a company's digital asset treasury strategy translates into meaningful economic value and cryptocurrency exposure for shareholders, and to identify the factors that influence that outcome.

In the Analytics MVP, a backend agent researches each company with read-only tools, checks its figures against the sources, and publishes insight reports with evidence and source links. DFDV is the first company and the benchmark the team verifies by hand. The [MVP plan](docs/mvp.md) records the agent design, team assignments, and follow-up work.

## Run the backend

Install Node.js 24 or later. Run these commands from the repository root.

```sh
cd backend
npm ci
npm run dev
```

The API listens on port 8787 by default. For local overrides, copy [.env.example](.env.example) to `.env` at the repository root. `npm run dev` and `npm run fixture` read that file. `npm start` reads the process environment.

| Command | Result |
| --- | --- |
| `npm run dev` | Run the TypeScript server and restart on edits. |
| `npm run typecheck` | Check the server, tests, and fixture script. |
| `npm test` | Run the backend tests without network access. |
| `npm run fixture` | Fetch live data and refresh the sample report. |
| `npm run build` | Compile the server to `backend/dist`. |
| `npm start` | Run the compiled server. |

## API and fixture

| Route | Response |
| --- | --- |
| `GET /health` | `{"status":"ok"}` without upstream calls. |
| `GET /api/reports/dfdv` | The historical comparison and two live source results. |

Both routes support `HEAD` and cross-origin requests. The report returns HTTP 200 when either live source is unavailable.

Chin Qian can build against [the recorded DFDV report](backend/fixtures/dfdv-report.json) and copy [the TypeScript contract](backend/src/report/types.ts).

- A live source has either `status: "ok"` with `fetchedAt` and `data`, or `status: "unavailable"` with `checkedAt` and an `error`. Keep the historical comparison visible in both cases. Cached responses retain the original source timestamps.
- Census divides reported SOL and equivalents by adjusted common shares for its gross measure. DFDV's reported SOL per share uses a net calculation with cash, debt, and preferred claims. Both filing snapshots are provisional pending Selina's verification.
- Display the holdings measurement date and CoinGecko quote time separately. Link the provided CoinGecko attribution wherever the quote or estimate appears.
- Label stake pool metrics as pool-wide. Validator shares use total active plus transient stake across the validator list as the denominator. `reserveSol` is the pool's reserve stake account balance in SOL.

## Environment variables

| Variable | Default or purpose |
| --- | --- |
| `PORT` | `8787`. Hosts can supply their own port. |
| `HOST` | `0.0.0.0`. |
| `COINGECKO_API_KEY` | Optional server-side key. An empty value uses the keyless public API. |
| `COINGECKO_API_TIER` | `demo`. Set to `pro` for a paid API key. |
| `SOLANA_RPC_URL` | `https://api.mainnet-beta.solana.com`. |
| `DFDVSOL_STAKE_POOL_ADDRESS` | Mainnet pool address listed in [.env.example](.env.example). |
| `STATIC_DIR` | Optional path to an Expo web export. |
| `LLM_API_KEY` | Reserved for future work. |

Keep keys in the backend environment. On a phone, use your computer's LAN address or the public API URL to reach the backend.

## Run the Expo starter

```sh
cd mobile
npm ci
npm start
```

Scan the QR code with Expo Go on a phone connected to the same network. For local web development, run `npm run web` from `mobile/`.

## Serve the Expo web export

Run these commands from the repository root after installing backend dependencies.

```sh
cd mobile
npm ci
npx expo export --platform web
cd ../backend
npm run build
STATIC_DIR=../mobile/dist npm start
```

In PowerShell, run `$env:STATIC_DIR = '../mobile/dist'` before `npm start`. Open `http://localhost:8787`. The app and API share that origin.

## Deploy the demo

1. In Render, create a Blueprint and connect this repository. [render.yaml](render.yaml) configures a Docker web service and checks `/health`.
2. Set `COINGECKO_API_KEY` in the Render service if Kyzer supplies a key. Set `COINGECKO_API_TIER=pro` for a paid key. Set `SOLANA_RPC_URL` if Kyzer supplies a dedicated mainnet endpoint.
3. Open the assigned public URL. Check `/health` and `/api/reports/dfdv`, then open the root URL on a phone.

On Railway, connect the repository with its root [Dockerfile](Dockerfile) and add the service variables there. On Fly.io, use `fly launch --no-deploy`, set the internal port to 8787, add secrets through Fly, and run `fly deploy`. [Railway Dockerfile guide](https://docs.railway.com/builds/dockerfiles) · [Fly.io Dockerfile guide](https://fly.io/docs/languages-and-frameworks/dockerfile/)
