# DFDV SOL treasury validation

**Census CoinGecko Hackathon · Research reviewed 11 December 2026**  
**Historical comparison · 12 August to 30 September 2026 (49 days)**

## Executive summary

DeFi Development Corp. (DFDV) added **237,614 SOL and equivalents (+10.28%)**. Its rounded adjusted common share count grew **22.87%**, so gross SOL per adjusted share fell from **0.0705 to 0.0633 (-10.24%)**. The decline survives plausible share-count rounding and the September share reconstruction. [Q2 results][q2-release] · [Q3 results][q3-release] · [Q3 shareholder letter, p. 14][q3-letter] · [Census MVP][mvp]

The treasury updates reconcile the timing of the increase. They identify a purchase of about **19,000 SOL** and leave about **218,614 SOL equivalents** unattributed on a net basis. DFDV confirms that September CHAD preferred offering proceeds funded SOL purchases and working capital. The disclosures leave the split between financed purchases, retained yield and other treasury movements open. [27 August treasury update][aug-update] · [Q3 Form 10-Q, Note 10 and MD&A][q3-10q]

SOL per adjusted share **after deducting SOL borrowings** fell **4.07%**. DFDV separately reported **+22.8%** on its broader constant-price net basis. Census checked the claim and methodology against the filing. The model's eligible balances and historical net endpoints remain incomplete, so the published net growth remains unreproduced. [Q3 results][q3-release] · [Q3 shareholder letter, pp. 6 and 14–15][q3-letter]

## Research question and hypotheses

Did DFDV's treasury growth increase gross SOL exposure per adjusted common share?

| Hypothesis | Test and result |
| --- | --- |
| H1. Treasury growth increased gross SOL per adjusted share. | Rejected. September gross SOL per adjusted share was lower. |
| H2. Adjusted share growth more than offset treasury accumulation. | Supported. The share count grew faster than holdings. Gross exposure rises if shares are held fixed and falls using the observed share counts. |
| H3. The decline survives plausible rounding of share counts. | Supported. The upper bound remains negative, including with the reconstructed September count. |

## Sources, snapshots and share counts

The Q2 results report **2,311,523 SOL and equivalents as of 12 August**, and the Q3 results report **2,549,137 as of 30 September**. The Q3 letter supplies the same adjusted-share definition for both dates. Disclosure dates belong to the source records. For example, the Q3 results published **12 November** provide a **30 September** measurement. The October update's 2,564,212 is as of **2 October** and the Q3 letter's 2,609,829 is as of **9 November**. Both sit outside the comparison. [Q2 results][q2-release] · [Q3 results][q3-release] · [Q3 shareholder letter, pp. 6 and 14][q3-letter] · [5 October Form 8-K, Item 8.01][oct-8k] · [5 October Exhibit 99.1][oct-update]

Gross holdings include SOL, locked SOL and dfdvSOL. Adjusted shares include outstanding common shares, shares underlying restricted stock units (RSUs), and vested options. The definition excludes assumed note conversion and incremental warrant shares and makes no separate prepaid-forward adjustment. The Q2 release's **0.066 SPS** used a fully converted basis with different note and prepaid-forward treatment. Use the Q3 definition on both dates. [Q2 results][q2-release] · [Q2 shareholder letter, pp. 9 and 23][q2-letter] · [Q3 shareholder letter, p. 14][q3-letter]

The August letter reports about **30,997,790 ordinary shares** on 12 August. The Q2 10-Q cover gives the same number on **13 August**. The 12 August award detail is unavailable. For September, **38,382,831 common shares + 508,515 outstanding RSUs + 1,376,202 exercisable options = 40,267,548**. This reconstruction assumes one share per RSU and uses exercisable options as a proxy for vested options. It rounds to the issuer's **40.3 million**. [Q2 shareholder letter, p. 20][q2-letter] · [Q2 Form 10-Q, cover][q2-10q] · [Q3 Form 10-Q, balance sheet and Note 12][q3-10q]

## Gross exposure, counterfactual and sensitivity

Gross SOL per adjusted share equals reported holdings divided by the same date's adjusted shares. Growth equals `100 × (September / August − 1)`. Calculations use the unrounded quotients and the issuer's rounded share counts as point estimates.

| Measure | 12 Aug actual | 30 Sep actual | 30 Sep with August shares |
| --- | ---: | ---: | ---: |
| Gross SOL and equivalents | 2,311,523 | 2,549,137 | 2,549,137 |
| Adjusted common shares | 32,800,000 | 40,300,000 | 32,800,000 |
| Gross SOL per adjusted share | 0.070473 | 0.063254 | 0.077718 |
| Change from 12 Aug | — | -10.24% | +10.28% |

Holding September holdings constant, the higher share count reduced the ratio by **0.014464 SOL per adjusted share** and lowered growth by **20.52 percentage points**. This mechanical comparison leaves open how DFDV would have financed the same holdings with fewer shares.

Assuming whole share counts rounded to the nearest 100,000 with upward ties, the implied ranges are **32,750,000–32,849,999** in August and **40,250,000–40,349,999** in September. Varying both denominators independently gives a growth range of **-10.492% to -9.995%**. The September reconstruction gives **0.063305 SOL/share** and **-10.172%** growth at August's midpoint. Across the August range it gives **-10.309% to -10.035%**. These are arithmetic bounds under the stated rounding assumption.

Break-even holdings equal August's gross SOL per adjusted share multiplied by the September share count. The base case requires about **2,840,072 SOL and equivalents**, **290,935** above actual holdings. With the September reconstruction the benchmark is **2,837,785**, a **288,648** shortfall. Each uses August's midpoint and is rounded to the nearest SOL equivalent for display.

## Treasury and financing attribution

| Financial snapshot | Reported SOL and equivalents | Net change from previous snapshot |
| --- | ---: | ---: |
| 12 Aug | 2,311,523 | — |
| 27 Aug | 2,333,432 | +21,909 |
| 11 Sep | 2,388,923 | +55,491 |
| 18 Sep | 2,490,304 | +101,381 |
| 25 Sep | 2,538,010 | +47,706 |
| 30 Sep | 2,549,137 | +11,127 |

The 8-K tables supply the measurement dates. September updates describe purchases and organic accumulation without separating the amounts. The August purchase averaged **$98.14 per SOL**, implying about **$1.86 million** before any undisclosed fees. DFDV identifies its ZeroStack divestment as a partial funding source. The Q3 10-Q shows **$146,200** of remaining ZeroStack shares sold in the quarter, with no trade-level cash allocation. [27 August update][aug-update] · [14 September 8-K][sep14-8k] · [14 September exhibit][sep14-update] · [21 September 8-K][sep21-8k] · [21 September exhibit][sep21-update] · [28 September 8-K][sep28-8k] · [28 September exhibit][sep28-update] · [Q3 Form 10-Q, Note 13][q3-10q]

- **Common equity.** The calendar-Q3 equity statement reconciles **30,581,114 + 7,760,968 ATM shares + 51,390 employee-plan shares − 10,641 withheld shares = 38,382,831**. Subtracting the rounded August ATM disclosure from the September cumulative total implies about **7.37 million** ATM shares after the August update, close to the observed **7.39 million** common-share increase. DFDV disclosed working capital as the use of common ATM and equity-line proceeds. The estimate leaves the exact settlement cutoff open. [Q2 shareholder letter, p. 11][q2-letter] · [Q2 Form 10-Q, Notes 10–11][q2-10q] · [Q3 Form 10-Q, equity statement, Notes 11–12 and MD&A][q3-10q]
- **Preferred equity.** September's CHAD initial offering and over-allotment raised **$12.650 million gross** and **$11.447 million net** under the final Note 10 roll-forward. The issuer reported using proceeds for SOL purchases and working capital, with no allocation by trade. The **$300 million** CHAD ATM was capacity, with **zero sales** through 30 September. CHAD creates a preferred claim outside the common share denominator. [CHAD initial offering 8-K][chad-ipo] · [CHAD ATM 8-K][chad-atm] · [Q3 Form 10-Q, Note 10 and MD&A][q3-10q]
- **Quarterly accounting context.** Calendar Q3 shows **$34.525 million** of SOL purchases, **$2.121 million** from validator, staking and other additions, and **$6.892 million** of operating cash used. The additions row and separately reported **$2.379 million** treasury revenue can overlap. Quarter-wide dollar values, term-loan repayments and collateral movements cannot be assigned to the 49-day SOL bridge. The observed borrowing decline measures a change in liabilities. [Q2 Form 10-Q, Note 5 and cash flows][q2-10q] · [Q3 Form 10-Q, Notes 5 and 9 and cash flows][q3-10q] · [Q3 shareholder letter, pp. 5–7][q3-letter]

## Gross-to-net reconciliation

DFDV's historical model adds eligible cash, stablecoins and marketable securities and deducts SOL borrowings, convertible principal, other included debt and preferred stated amounts. It translates the dollar balances at **$117.99 per SOL** on both dates, then divides net SOL by adjusted shares. [Q3 results, methodology][q3-release] · [Q3 shareholder letter, pp. 14–15][q3-letter]

| Input or result | 12 Aug | 30 Sep | Basis |
| --- | ---: | ---: | --- |
| Gross SOL and equivalents | 2,311,523 | 2,549,137 | Issuer-reported |
| SOL borrowings | 562,000 | 487,000 | Issuer-reported |
| Gross less SOL borrowings | 1,749,523 | 2,062,137 | Calculated, +17.87% |
| SOL per adjusted share after SOL borrowings | 0.053339 | 0.051170 | Calculated, -4.07% |
| Eligible cash | $1.28M | Unavailable | September GAAP cash $11.241M includes a $2.1M CHAD dividend reserve |
| Eligible stablecoins | Unavailable | Unavailable | September GAAP $9.597M |
| Eligible marketable securities | Unavailable | Unavailable | September GAAP $0.631M |
| Convertible principal | $126.052M inferred candidate | $126.052M | June and September filed note balances agree. August model amount unconfirmed |
| Other included debt | Unavailable | Unavailable | Model scope and collateral mapping open |
| Preferred equity | CHAD $0. Other scope unavailable | CHAD $15.8125M. Other scope unavailable | 1,581,250 CHAD shares at $10 stated amount in September |
| Constant reference price | $117.99/SOL | $117.99/SOL | Issuer methodology |
| Adjusted common shares | About 32.8M | About 40.3M | Issuer-rounded counts |
| Net SOL and net SPS | Unavailable | Unavailable | Historical management inputs incomplete |

SOL borrowings fell **75,000 SOL (13.35%)**. At fixed September holdings and shares, the smaller deduction improved exposure by **0.001861 SOL per adjusted share** versus keeping August's borrowing balance. The post-borrowing ratio still fell. [Q3 results][q3-release] · [Q3 shareholder letter, p. 6][q3-letter]

Applying verified inputs and the labelled August principal inference gives **partial subtotals** of about **692,044 SOL** in August and **859,794 SOL** in September, before unknown adjustments and without net SPS endpoints. September's three GAAP liquid asset lines total **$21.469M**, consistent with the later CHAD scenario's rounded $21.5M. Eligibility in historical SPS remains unconfirmed. Note 9 reports **$225.933M** each of posted collateral assets and collateralized financing obligations. Substituting the GAAP liability total for model debt risks counting SOL claims twice. [Q2 Form 10-Q, Note 8][q2-10q] · [Q3 Form 10-Q, balance sheet and Notes 8–10, 13 and 15][q3-10q] · [Q3 shareholder letter, pp. 14–16][q3-letter]

The **+22.8%** figure is issuer-reported, with claim and methodology source-verified, inputs partially verified, and independent reproduction unavailable. The JSON keeps both net SOL values, both net SPS values, and the independently reproduced growth as `null` with reasons. The Phase 1 implication of roughly **51% aggregate net SOL growth** is an inference from the reported rate and rounded denominators. The appendix's **+165.4% SPS** and **+314.7% NAV per share** use its separate date-specific market-price method. [November earnings 8-K, exhibit index][q3-8k-index] · [Q3 shareholder letter, pp. 14–15][q3-letter]

## Evidence classification and limitations

The [evidence file](dfdv-evidence.json) records precision independently of origin and verification. `REPORTED` values come from disclosures, `CALCULATED` values from arithmetic, `RECONSTRUCTED` values from component balances, and `INFERRED` values from indirect evidence. `SOURCE_VERIFIED` confirms a disclosure. `REPRODUCED` confirms arithmetic under its recorded inputs. `ASSUMED`, `PARTIALLY_VERIFIED`, and `UNAVAILABLE` preserve the scope of scenarios and missing evidence.

| Remaining gap | Evidence needed and impact |
| --- | --- |
| Purchase and yield attribution | A dated lot, wallet and custody ledger, plus financing allocation and repayment details, would separate retained rewards, purchases and conversions. The reported gross comparison survives this gap. |
| Share timing and rounding | A dated award schedule and ATM settlement ledger would determine exact adjusted counts and issuance timing. The stated rounding ranges leave the direction unchanged. |
| Net SPS reproduction | Management's two historical worksheets must reconcile eligible dollar assets, August note principal, collateral, other debt and all preferred claims. The [issuer earnings page][issuer-earnings] redirected to an investor tab without an extractable worksheet or transcript during review. The SEC exhibits were accessible. |

## Investor implications

A company can hold more SOL while each adjusted share corresponds to less of the gross treasury. Debt repayment reduces a deduction in the net model, and preferred financing adds a senior claim. Those effects can make gross and net measures move differently. The findings describe exposure through the company's holdings and capital structure. They leave token ownership, shareholder returns, liquidation proceeds and intrinsic value outside the analysis.

## Backend handoff and reproduction

Reviewed against repository `main` at `5a5fc50`. The backend publishes **Report Schema Version 2**. [Backend report reference](https://github.com/kyzer1023/Census/blob/5a5fc50/backend/README.md) · [MVP plan][mvp]

| Area | Schema v2 integration |
| --- | --- |
| Historical inputs | Extract through `sec_fetch_document` and `sec_extract_figure`. Use `kind: "input"`, `sourceKind: "filing"`, canonical decimal-string `value`, measure and unit. Set `measuredAt` to the financial date and `publishedAt` to the selected document's EDGAR date. Supply `source.sourceId`, URL and a passage supporting the exact value and its date. Use `datePassage` for nearby date evidence in the same filing. August holdings can cite the August Q2 release or the November Q3 letter's dated table. |
| Derivations | Call generic `calculate` with named bindings to run-local figure IDs. Use `sol / shares` for `gross_sol_per_adjusted_share` in `SOL_per_share`. For each growth use `(end - start) / start` in `fraction`. A `DerivedFigure` carries its formula and operand figure IDs. Keep `value` at tool precision and round through `display`. The report's `exact` describes numeric serialization. Disclosure precision is separate. |
| Evidence trail | Each figure links to a successful `toolCalls` entry by `callId`. Follow derived inputs to each source passage or API record. Use the historical insight period dates `2026-08-12` and `2026-09-30`. API `publishedAt` can be retrieval time, so retain the provider's `source.recordDate` and underlying disclosure date where established. For current quotes and pool reads show quote or read times separately from holdings dates and report generation. |
| Net SPS | Store `"22.8"` with unit `percent`, measure `net_sol_per_share_constant_price`, `measuredAt: "2026-09-30"` and `reportedBy: "DFDV"`. Display in a separate issuer-reported insight and cite the fixed **$117.99** comparison. The production value is **22.8**, while **0.228** is its equivalent only in a fraction field. The underlying endpoints and independent growth remain null in the research JSON. |
| Manual status | `dfdv-evidence.json` → `manualVerificationHandoff.records` contains the five ready-to-review rows for `companyId: "dfdv"`, with passages linked by ID. Copy the registry fields `companyId`, `measure`, `measuredAt`, `value`, `verifiedAt`, and `note` after owner review. Keep provenance in the linked evidence and on the filing figure. The current matcher uses that exact tuple of company, measure, date and value for filing inputs only. A manual badge on net SPS covers attribution and methodology, with no claim of reproduction. Derived figures keep their agent check outcomes and no manual badge. |

The independent [research data](dfdv-evidence.json) keeps numeric values and its own identifiers and verification classifications. Its decimal-string handoff fields are an explicit adapter for the production registry. Keep result objects, runtime tool-call IDs and report/API versions in the backend. Run the [offline validator](dfdv-calculations.py) from the repository root.

```text
python -m json.tool docs/research/dfdv-evidence.json
python docs/research/dfdv-calculations.py
```

The independently checked results use absolute tolerances of **0 shares**, **1e-6 SOL or SOL equivalents**, **1e-12 SOL equivalents per share**, **1e-8 percent or percentage points**, and **$0.005** for USD. Normal MVP display is **0.0705**, **0.0633**, and **-10.24%**. The other expected rates are **+10.28% holdings** and **+22.87% adjusted shares**. Use tool figure placeholders for numerical claims.

### Schema v2 fixture and run acceptance

The committed `backend/fixtures/dfdv-report.json` uses Schema v2, `run.trigger: "fixture"` and `run.model.model: "scripted"`. The recorded responses were captured on **10 December 2026 at 19:34:04.473 UTC**. The fixture and the replay exercise tool provenance and report checks. A completed autonomous model run requires its own trace.

| Benchmark | Fixture evidence |
| --- | --- |
| Treasury +10.28% and adjusted shares +22.87% | Reproduced independently from the four filing inputs `f1–f4`. The fixture cites these inputs, but emits neither growth rate as a derived figure. Compute both with generic `calculate` in the next acceptance run. |
| August 0.0705, September 0.0633, change -10.24% | `f13`, `f14`, and `f16`, calculated from filing inputs with the declared two-date historical period. |
| DFDV-reported +22.8% net SPS | Filing input `f5` is explicitly attributed to DFDV. Its source check passes for the reported claim. No historical net endpoints are claimed. |
| Live-style USD estimate and pool evidence | Both are recorded. The quote and pool time are capture-era values. Two cross-source passes use mismatched dates, and the pool check's `epoch` is the pool's last-update epoch. See [recorded source validation](live-source-validation.md) and [verification criteria](verification-criteria.md). |

The fixture's retained figures link to successful tool calls and source or operand evidence. Its manual registry is empty, so all figures are unverified in the manual-badge field even where arithmetic checks pass. No completed non-fixture model report or confirmed deployed demo was available for inspection. Next, Kyzer can run DFDV with configured tools and confirm the API envelope has `usingFixture: false`, a completed run and trace, all required benchmark figures, correctly qualified optional checks, and filing-only badges. Chin Qian can then verify the phone's **See evidence** view, recorded or stale labels, and CoinGecko attribution. Verify a small set of other companies only after these reports are available.

The Python validator passed **70 arithmetic checks** and skipped five unavailable net-model results. The serialized fixture replay matched the committed V2 report, and all five manual keys matched filing figures. The focused backend suite passed **49 tests** using Node 22 type stripping on an unmodified export of main. The broader run passed **55 of 56**. The Windows sandbox denied creation of a symlink in the static-site test. Main declares Node 24 or later for supported builds.

[q3-release]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000166/dfdv-exx991_3q26.htm
[q3-letter]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000166/dfdvq32026shareholderlet.htm
[q2-release]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000052/dfdv-exx991_2q26.htm
[q2-letter]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000052/dfdvq22026shareholderlet.htm
[q2-10q]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000055/dfdv-20260630.htm
[q3-10q]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000168/dfdv-20260930.htm
[oct-update]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000125/dfdv-exx991_10526.htm
[mvp]: https://github.com/kyzer1023/Census/blob/main/docs/mvp.md
[aug-update]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000058/dfdv-exx991_82726.htm
[sep14-8k]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000107/dfdv-20260914.htm
[sep14-update]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000107/dfdv-exx991_91426.htm
[sep21-8k]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000109/dfdv-20260921.htm
[sep21-update]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000109/dfdv-exx991_92126.htm
[sep28-8k]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000119/dfdv-20260928.htm
[sep28-update]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000119/dfdv-exx991_92826.htm
[oct-8k]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000125/dfdv-20261005.htm
[chad-ipo]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000098/dfdv-20260903.htm
[chad-atm]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000104/dfdv-20260911.htm
[q3-8k-index]: https://www.sec.gov/Archives/edgar/data/1805526/000180552626000166/0001805526-26-000166-index.htm
[issuer-earnings]: https://defidevcorp.com/earnings
