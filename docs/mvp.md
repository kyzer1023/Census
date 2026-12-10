# Census MVP plan

**Hackathon track** · CoinGecko Long Tail, Analytics, Data & Media

Census helps retail investors understand what a public company's crypto holdings mean for them as shareholders.
A backend agent researches each company with read-only tools, checks its figures against the sources, and publishes insight reports with evidence and source links.
DFDV (DeFi Development Corp.) is the first company and the benchmark that Selina verifies by hand.
Develop the Expo app on a phone and use its web build for the shareable Analytics demo. [Track criteria and submission requirements](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data/)

## How the agent works

Census does not code a calculation method for each company or metric.
The agent chooses figures and formulas based on what each company discloses. It uses the same tools and checks for every company.
Kyzer's backend runs the agent for each company on a schedule and can run it on demand for one company. The app reads the latest completed report even during a run.

All tools are read-only.

- Fetch an SEC filing and extract holdings and share counts with their cited passages.
- Read CoinGecko treasury data through `/entities/list`, `/public_treasury/{id}`, and `/public_treasury/{id}/transaction_history`.
- Read the CoinGecko SOL price through `/simple/price`.
- Read stake pool accounts through Solana RPC.
- Compute figures with the calculation tool.

The agent does all arithmetic through the calculation tool. The report trace records the tool result for every figure.
The runtime drops any insight that cites a figure no tool produced.

The agent checks each insight before publishing it.

1. Check each disclosed input against its cited passage or tool result. Recompute each derived figure from its inputs at full precision, and round only for display.
2. Cross-check figures that more than one source reports for the same date. Compare CoinGecko holdings with the filing's holdings.
   Compare the share count implied by CoinGecko's SOL per share with the filing's adjusted common shares.
3. Name the measure each insight uses. Census's gross SOL per adjusted share and DFDV's net SOL per share at a constant SOL price measure different things. Flag comparisons across the two.
4. Record each input's measurement date separately from its publication date. Check current figures, quotes, and on-chain reads against the staleness limits in Selina's verification criteria.
   Match historical figures, such as the benchmark snapshots, to their stated dates instead.
5. For DFDV, confirm that the stake pool account's mint matches the `dfdvSOL` mint. Record the epoch and time of the read.

Each check records `pass`, `flag`, `fail`, or `unavailable`.
A `flag` marks a problem the reader should see, such as two sources that disagree or a stale input. The report keeps the insight and shows the evidence behind the flag.
A disagreement shows both sourced values. A stale input shows its time and the staleness limit.
A `fail` means an input does not match its cited source, a recomputation differs, or the pool identity check fails. The runtime drops each insight that depends on the failed check.
An `unavailable` result means a tool failed. The runtime drops only the insights that need that tool, and the report lists the unavailable tools.

Each insight has a one-sentence claim, the figures behind it, the checks and their results, and source links.
Each figure lists its inputs, its formula, and the date or time of each input. The API contract defines the report JSON.
The `verified` badge means Selina checked the figure against a filing. The report labels agent results as checks.

The MVP excludes chat, Q&A, and tools that act outside Census, such as alerts, notifications, transactions, and posts.
The model provider key stays on the backend in `LLM_API_KEY`.

## DFDV benchmark

Did growth in DFDV's SOL treasury translate into more SOL exposure per share?
Selina verifies the finding by hand. The agent's DFDV report must reproduce the finding before Census runs the agent on other companies.

| Measure | August 12, 2026 | September 30, 2026 | Change |
| --- | ---: | ---: | ---: |
| Reported SOL and equivalents | 2,311,523 | 2,549,137 | About +10% |
| Adjusted common shares | About 32.8M | About 40.3M | About +23% |
| Gross SOL and equivalents per adjusted share | About 0.0705 | About 0.0633 | About −10% |

The agent calculates the gross figure by dividing disclosed holdings by disclosed adjusted shares at each date. The share count grew faster than the holdings. Separately, DFDV reported net SOL per adjusted share rose 22.8% at a constant SOL price. Link to its methodology, which accounts for cash, debt, and preferred claims. [DFDV Q3 results](https://www.sec.gov/Archives/edgar/data/1805526/000180552626000166/dfdv-exx991_3q26.htm) · [DFDV shareholder letter and methodology](https://www.sec.gov/Archives/edgar/data/1805526/000180552626000166/dfdvq32026shareholderlet.htm)

## Build order and ownership

### 1. Reproduce the DFDV finding with the agent

- **Kyzer** shares a `dfdv-report.json` fixture for the app. It uses the API's report shape and includes the DFDV insight, its checks, and source links.
  Kyzer builds the runtime with the filing and calculation tools, runs it on DFDV, and compares the report with Selina's figures.
  Kyzer owns the API contract and deploys a read-only API that returns the latest completed report and the time and outcome of the latest run.
  Until the first DFDV run completes, the API returns the fixture.
- **Selina** verifies both filing snapshots and the adjusted common share definition. Selina calculates the gross per-share change independently.
  Selina writes verification criteria that specify which checks must pass, the tolerance for cross-source matches, and the staleness limit for each source.
  Selina checks that the report attributes the net figure and its constant-price method to DFDV.
- **Chin Qian** builds the DFDV screen from the fixture. Its expandable **See evidence** section lists each check with its result and sources.
  When Kyzer's API is ready, Chin Qian connects the screen to it and tests the complete flow on a phone.

**Done when** the agent's DFDV report matches Selina's figures, and someone can open it on a physical phone, explain why gross holdings per share fell, and tap through to the dated inputs, the calculation, the checks, and the filings.

### 2. Add live CoinGecko and Solana tools

- **Selina** confirms the CoinGecko quote and holdings fields, verifies the identity of the `dfdvSOL` stake pool, and checks the validator concentration against the pool data. [CoinGecko Treasury API](https://www.coingecko.com/en/api/treasuries) · [Sanctum's dfdvSOL description](https://sanctum.so/blog/partnership-dfdv)
- **Kyzer** adds the CoinGecko and Solana tools to the runtime and keeps credentials on the backend.
  The agent cross-checks CoinGecko holdings against the filing for the same date. It calculates the estimated gross dollar value from the latest disclosed holdings and the timestamped SOL quote.
  The agent reports the pool's validator concentration with the time of the on-chain read.
- **Chin Qian** shows the disclosure date, quote time, and on-chain read time separately. Chin Qian attributes CoinGecko wherever its data appears.
  Chin Qian links the staking section to the pool, labels validator concentration as a pool-wide metric, and shows flagged checks next to the figures they affect.
  If the latest run failed, Chin Qian shows the last completed report with its run time, or the fixture if no run has completed, and says that the latest run failed.
  Chin Qian names the unavailable data from the report's list of unavailable tools.

**Done when** the phone screen shows both live sources with dates and links. If a live source or an agent run fails, the screen still shows the verified DFDV comparison and identifies the unavailable data.

### 3. Run the agent across SOL treasury companies

- **Kyzer** runs the agent and its tools with the same code for each SOL treasury company in CoinGecko's treasury list. Kyzer serves the reports to the **Companies** and **Insights** screens.
- **Selina** uses the verification criteria to spot-check reports for other companies against their filings. Selina reports each mismatch to Kyzer as a missing or incorrect check.
- **Chin Qian** shows each company's insights in **Companies** and **Insights** and keeps the DFDV finding first. Chin Qian distinguishes CoinGecko's reported figures from figures Selina verified.

**Done when** the **Companies** screen lists each SOL treasury company with its latest report, every insight shows its checks and sources, and only figures Selina checked carry the verified label.

### 4. Prepare the Analytics submission

- **Kyzer** deploys the Expo web build and backend, verifies the public demo link, and prepares the repository setup instructions and environment template.
- **Selina** checks the demo figures, source links, and CoinGecko attribution. Selina writes the README section that explains how Census uses CoinGecko and Solana data and how the agent checks the figures.
- **Chin Qian** rehearses the phone walkthrough, captures the screenshots, and records the demo video. Chin Qian opens DFDV, explains the per-share finding, and taps through to the evidence and the agent's checks.

**Done when** the demo link works on a phone, the README has setup steps, the CoinGecko and Solana explanations, and screenshots, and the team has a public repository and a walkthrough of up to three minutes ready for the submission form. [Analytics submission checklist](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data/)

## Follow-up work

Start the exposure comparison after step 1 is done. Prioritize steps 2 to 4 if time is tight.

- **Selina** sources the SOL benchmark and checks DFDVx's issuer terms for holder rights and redemption. [DFDVx issuer details](https://assets.backed.fi/products/dfdv-xstock)
- **Kyzer** adds the comparison data as agent tools. For the next insight, the agent splits the change in gross treasury value into the part from holdings and the part from SOL's price. Selina checks the split for DFDV.
- **Chin Qian** adds the SOL comparison alongside DFDV common stock and places DFDVx in an expandable explanation. Keep the first DFDV finding visible above the comparison.

The comparison is done when someone can explain what exposure each product gives them and open the supporting sources. A stock-to-treasury valuation comparison is stretch work.
