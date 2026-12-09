# Census MVP plan

**Hackathon track** · CoinGecko Long Tail, Analytics, Data & Media

Census helps retail investors understand what a public company's crypto holdings mean for them as shareholders. The first release covers DeFi Development Corp. under the ticker DFDV. Develop the Expo app on a phone and use its web build for the shareable Analytics demo. [Track criteria and submission requirements](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data/)

## First milestone

Build one DFDV screen with an expandable **See evidence** section. Answer whether growth in DFDV's SOL treasury translated into more SOL exposure per share.

| Measure | August 12, 2026 | September 30, 2026 | Change |
| --- | ---: | ---: | ---: |
| Reported SOL and equivalents | 2,311,523 | 2,549,137 | About +10% |
| Adjusted common shares | About 32.8M | About 40.3M | About +23% |
| Gross SOL and equivalents per adjusted share | About 0.0705 | About 0.0633 | About −10% |

Census calculates the gross figure by dividing disclosed holdings by disclosed adjusted shares at each date. The share count grew faster than the holdings. Separately, DFDV reported net SOL per adjusted share rose 22.8% at a constant SOL price. Link to its methodology, which accounts for cash, debt, and preferred claims. [DFDV Q3 results](https://www.sec.gov/Archives/edgar/data/1805526/000180552626000166/dfdv-exx991_3q26.htm) · [DFDV shareholder letter and methodology](https://www.sec.gov/Archives/edgar/data/1805526/000180552626000166/dfdvq32026shareholderlet.htm)

## Build order and ownership

### 1. Get the DFDV finding working on a phone

- **Kyzer** shares a sample `dfdv-report.json` with dated inputs, the comparison, and source links so the app can start from a fixture. Once Selina verifies the inputs, Kyzer implements the calculation, checks it against Selina's result, and deploys a read-only API that returns the report.
- **Selina** verifies both filing snapshots and the adjusted common share definition. She calculates the gross per-share change independently and checks that the finished report labels DFDV's net figure and its constant-price method correctly.
- **Chin Qian** builds the Expo dashboard and **See evidence** from the sample. When Kyzer's API is ready, Chin Qian connects the screen to it and tests the complete flow on a phone.

**Done when** someone can open the report on a physical phone, explain why gross holdings per share fell, and tap through to both dated inputs, the calculation, and the filings.

### 2. Add live CoinGecko and Solana evidence

- **Selina** confirms the CoinGecko quote and holdings fields, verifies the identity of the `dfdvSOL` stake pool, and checks the validator concentration against the pool data. [CoinGecko Treasury API](https://www.coingecko.com/en/api/treasuries) · [Sanctum's dfdvSOL description](https://sanctum.so/blog/partnership-dfdv)
- **Kyzer** keeps credentials on the backend and adds the source reads to the report API. The API uses the latest disclosed holdings and timestamped SOL quote to calculate the estimated gross dollar value. It also returns the pool's validator concentration and the time of the on-chain check.
- **Chin Qian** shows the disclosure date and quote time separately and attributes CoinGecko wherever its data appears. The staking section links to the pool and labels validator concentration as a pool-wide metric. The phone screen keeps the historical comparison available if a live source fails.

**Done when** the phone screen shows both live sources with dates and links. If a live source fails, the screen still shows the verified DFDV comparison and identifies the unavailable data.

### 3. Prepare the Analytics submission

- **Kyzer** deploys the Expo web build and backend, verifies the public demo link, and prepares the repository setup instructions and environment template.
- **Selina** checks the demo figures, source links, and CoinGecko attribution. She writes the submission's explanations of how Census uses CoinGecko and Solana.
- **Chin Qian** rehearses the phone walkthrough, captures the screenshots, and records the demo video. The walkthrough opens DFDV, explains the per-share finding, and taps through to the evidence.

**Done when** the demo link works on a phone, the README has setup steps and screenshots, and the team has a public repository and a walkthrough of up to three minutes ready for the submission form. [Analytics submission checklist](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data/)

## Follow-up work

Start the exposure comparison after the first DFDV finding works on a phone. Prioritize the live data and submission work if time is tight.

- **Selina** sources the SOL benchmark and checks DFDVx's issuer terms for holder rights and redemption. [DFDVx issuer details](https://assets.backed.fi/products/dfdv-xstock)
- **Kyzer** adds the comparison data to the report. For the next analytical finding, Kyzer and Selina calculate how much of the change in gross treasury value came from holdings versus SOL's price.
- **Chin Qian** adds the SOL comparison alongside DFDV common stock and places DFDVx in an expandable explanation. Keep the first DFDV finding visible above the comparison.

The comparison is done when someone can explain what exposure each product gives them and open the supporting sources. A stock-to-treasury valuation comparison and an agent-selected follow-up are stretch work.
