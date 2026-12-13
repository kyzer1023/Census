# Five-company research check

On 12 December 2026 UTC, Census saved 18 findings across five live `gpt-6-luna` reports. Nine are comparisons selected by the model from SEC balance sheets. Each calculation uses two balances from one filing and one reporting date. Census re-fetched the five 10-Qs, checked the dates and scales, and recomputed all nine percentages.

The first attempts with unconstrained extraction often failed to bind figures to the right date. Giving Luna structured rows improved coverage. BitGo required a retry. The five saved reports exclude 25 proposed claims, including duplicates and unsupported citations. A successful report does not imply every proposed finding passed.

| Issuer and SEC filing | As of | Numerator (USD) | Denominator (USD) | Ratio |
| --- | --- | --- | --- | ---: |
| [DFDV][dfdv] | 30 Sep | Digital assets pledged as collateral, 225,933,000 | Total assets, 458,060,000 | 49.32% |
| [DFDV][dfdv] | 30 Sep | Digital assets at carrying value, net, 86,318,000 | Total assets, 458,060,000 | 18.84% |
| [Forward Industries][fwdi] | 30 Jun | Digital assets pledged as collateral with related party, 239,518,295 | Total assets, 602,534,664 | 39.75% |
| [Forward Industries][fwdi] | 30 Jun | Related-party loans payable, 105,000,000 | Digital assets, 335,848,635 | 31.26% |
| [Upexi][upxi] | 30 Sep | Current convertible notes payable, 146,976,334 | Current digital assets at fair value, 192,766,344 | 76.25% |
| [Solana Company][hsdt] | 30 Sep | Restricted digital assets, 40,237,000 | Total assets, 292,648,000 | 13.75% |
| [Solana Company][hsdt] | 30 Sep | Due to broker, 15,000,000 | Total current assets, 38,647,000 | 38.81% |
| [BitGo][btgo] | 30 Sep | Digital intangible assets collateral at fair value, 312,933,000 | Total assets, 5,977,695,000 | 5.24% |
| [BitGo][btgo] | 30 Sep | Borrowings of digital intangible assets, 198,952,000 | Cash and cash equivalents, 143,154,000 | 138.98% |

The companies use different reporting periods and classifications. These ratios describe the relative size of disclosed balances. They cannot establish that an asset is available to meet a liability. A digital asset category can contain assets besides SOL.

## DFDV investor comparison

From 12 August to 30 September 2026, gross SOL per adjusted share fell 10.24%. Subtracting SOL borrowings at both dates reduced the decline to 4.07%. Management reported a 22.8% increase under a broader fixed-price calculation. Historical inputs are incomplete. See the [reconciliation](dfdv-validation.md#gross-to-net-reconciliation).

During the same period DFDV common stock rose 87.11% and SOL rose 54.90%. The stock result uses the Nasdaq close in USD. The SOL result uses CoinGecko hourly quotes at 20:00 UTC, which was 4 pm New York time on both dates. These are price changes only. The calculation cannot isolate how much of the stock move came from treasury management. [Historical prices and calculations](../../backend/fixtures/dfdv-benchmark.json)

## Reproduction

Use the [local instructions](../../README.md#generate-and-check-five-reports). The model can select different ratios on a later run. The independent arithmetic check uses the inputs of each saved selection. The local reports stay in the ignored report store. The offline demo replays the DFDV walkthrough and recorded market data without a model call.

[dfdv]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000168/dfdv-20260930.htm
[fwdi]: https://www.sec.gov/Archives/edgar/data/38264/000168316826006270/forward_i10q-063026.htm
[upxi]: https://www.sec.gov/Archives/edgar/data/1775194/000147793226006820/upxi_10q.htm
[hsdt]: https://www.sec.gov/Archives/edgar/data/1610853/000161085326000017/hsdt-20260930.htm
[btgo]: https://www.sec.gov/Archives/edgar/data/1740604/000174060426000069/btgo-20260930.htm
