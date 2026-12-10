# Census report API contract

The Expo app currently reads a bundled fixture (`mobile/src/data/fixture.ts`). This file describes the endpoints the app needs from the backend so the fixture can be swapped out. TypeScript shapes live in `mobile/src/data/types.ts`. Treat that file as the source of truth, and update both together.

**Owners:** Kyzer builds and deploys the endpoints. Selina verifies the figures marked **Verify**. Chin Qian connects the app in `mobile/src/data/index.ts`.

## Ground rules

- **The CoinGecko key stays on the backend.** The app never calls CoinGecko directly and never ships a key. The backend reads `COINGECKO_API_KEY` from `.env` (git-ignored; see `.env.example`).
- **The app reads one setting:** `EXPO_PUBLIC_API_URL`, the base URL of this API. Nothing secret goes in `EXPO_PUBLIC_*`, because those values are bundled into the app.
- **Dates** are ISO `YYYY-MM-DD` strings. Every figure the app shows has a date next to it.
- **SOL amounts** are plain numbers (not strings, not lamports). Changes are signed: `+` means bought, `−` means sold.
- **Calculations are deterministic.** The backend computes ranks, totals and per-share figures. An LLM may only write `plainEnglish`, and only from already-computed figures.
- **`badge`:** `"verified"` only after Selina has checked the figure against the company's filing. Everything else is `"reported"` (taken as-is from CoinGecko, with its source link).
- If a live source fails, return the last good values with their original dates rather than erroring. The app must still show the verified DFDV comparison.

## Endpoints

### `GET /api/summary?coin=SOL` → `Summary`

Used by: Home (Gone quiet card, header), Companies (coin chip counts), Insights (all cards), Settings (snapshot, coverage).

| Field | Source | Notes |
| --- | --- | --- |
| `snapshotDate` | Time of the dataset build | Shown as "5 Dec 2026" in headers |
| `coinCounts` | `/entities/list` + `/public_treasury/{id}` | Number of companies holding each coin |
| `treasuryCount`, `datasetCompanyCount` | same | SOL holders, and all companies in the dataset |
| `medianDaysSinceLastChange` | `/public_treasury/{id}/transaction_history` | Across all companies, not only SOL |
| `quiet.quietCount`, `quiet.activeCompanyIds` | transaction history | Quiet = no reported change in 90 days |
| `noCostBasisCount` | `/public_treasury/{id}` | Means "none recorded in the dataset", not "never disclosed" |
| `monthlyNet` | transaction history | Net SOL change per month, Jan–Dec. `troughNote` is an optional label for the biggest drop |
| `concentration` | `/public_treasury/{id}` | Top 3 holders plus "N others". Shares sum to 1 |
| `mnav`, `mnavCount` | `/public_treasury/{id}` | CoinGecko's mNAV, shown as given. **Verify** that it is labelled as CoinGecko's figure |

### `GET /api/companies?coin=SOL` → `Company[]`

Used by: Companies list, Watchlist, Home "Also moved" tiles. List items need only `id`, `name`, `shortName`, `ticker`, `badge`, `coin`, `holdings`, `holdingsDate`, and `lastChange`. The app sorts and filters on the client, so the backend can return them in any order.

### `GET /api/companies/{id}` → `Company`

Used by: Company report and Evidence sheet. Same as the list item, plus these optional fields:

| Field | Source | Notes |
| --- | --- | --- |
| `exchange`, `usdValue`, `mnav`, `costBasisUsd` | `/public_treasury/{id}` + `/simple/price` | `usdValue` = holdings × timestamped SOL quote. Return the quote time too, once the app shows it (milestone 2) |
| `reportCount`, `firstReportDate` | transaction history | |
| `history` | transaction history | `{ date, value }` balance after each report, oldest first. The app draws it as a step chart |
| `finding` | **Selina**, from filings | DFDV only for now. See below |
| `plainEnglish` | LLM, from computed figures only | Optional. Omit it rather than send unchecked text |

**`finding` (DFDV, milestone 1). Selina must Verify every field:**

```json
{
  "from": { "date": "2026-08-12", "sol": 2311523, "adjustedShares": 32800000 },
  "to":   { "date": "2026-09-30", "sol": 2549137, "adjustedShares": 40300000 },
  "sources": [
    { "title": "DFDV filing", "detail": "12 Aug 2026 · SOL held and adjusted shares", "url": null },
    { "title": "DFDV filing", "detail": "30 Sep 2026 · SOL held and adjusted shares", "url": "https://www.sec.gov/..." }
  ],
  "caveat": "optional text shown on the Evidence sheet"
}
```

- The app computes `sol / adjustedShares` and the % changes itself, so send raw inputs, not percentages.
- **Open:** CoinGecko's per-share figure implies about 32.6M shares, not 32.8M. Confirm the adjusted share definition for both dates.
- **Open:** the 12 Aug filing URL is still missing (`url: null` shows "Link pending" in the app).
- DFDV's own net-per-share figure (+22.8% at constant SOL price) must stay labelled as the company's figure and method.

### `GET /api/changes?coin=SOL&since=2026-09-01` → `{ since: string; changes: Change[] }`

Used by: Home highlight cards and timeline, Activity screen, Company "Reported changes".

- Newest first. Each change has `companyId`, `date`, signed `delta`, `balanceAfter`, and `sourceUrl` where CoinGecko has one.
- The app derives "latest big add" (≥100k SOL), "biggest sale", net change, buy/sell counts and buy streaks from this list. Don't pre-compute them.

### `GET /api/status` → `{ ok: boolean; snapshotDate: string; sources: { coingecko: string; solana?: string } }`

Optional. The app can use it to show when each source last updated and which live data is unavailable (milestone 2).

## CoinGecko endpoints the backend calls

Taken from the Treasury Pulse prototype (`x-cg-pro-api-key` header, `pro-api.coingecko.com`):

| CoinGecko endpoint | Feeds |
| --- | --- |
| `/entities/list?entity_type=company` | company list, counts |
| `/public_treasury/{entity_id}` | holdings, value, mNAV, cost basis |
| `/public_treasury/{entity_id}/transaction_history` | changes, history, quiet stats, monthly net |
| `/simple/price` | SOL quote for `usdValue` |
| `/onchain/networks/solana/...` | milestone 2: dfdvSOL / DFDVx onchain evidence |

Attribution: the app shows "Data by CoinGecko API" wherever CoinGecko data appears.
