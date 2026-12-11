# CoinGecko and Solana source validation

**Reviewed 11 December 2026** · Repository `main` at `5a5fc50`

The recorded API and RPC inputs were captured at **2026-12-10 19:34:04.473 UTC**. This review checked official documentation and issuer disclosures and independently decoded or calculated from the committed recordings. Direct read-only requests to the public CoinGecko quote and Solana RPC failed DNS resolution in the execution environment. No CoinGecko or model credential was configured there. The findings below describe the recording and its replay. [Recorded inputs at reviewed commit](https://github.com/kyzer1023/Census/tree/5a5fc50/backend/fixtures/recorded) · [Schema v2 fixture](https://github.com/kyzer1023/Census/blob/5a5fc50/backend/fixtures/dfdv-report.json)

## CoinGecko field and identity checks

| Endpoint | Fields verified in the recording and documentation | Use |
| --- | --- | --- |
| `/entities/list` | `id: defi-dev`, `symbol: DFDV.US`, name DeFi Development Corp., country US, FIGI `BBG01B2HGF49`. The SOL treasury list also identifies `DFDV.US`. The issuer's SEC filings identify Nasdaq `DFDV`, CIK `0001805526`. | Match by provider entity ID and exchange-qualified symbol. Census company ID is `dfdv`. [Entities List](https://docs.coingecko.com/reference/entities-list) · [DFDV Form 8-K](https://www.sec.gov/Archives/edgar/data/1805526/000180552626000199/dfdv-20261207.htm) |
| `/public_treasury/{id}` | `holdings[]` row with `coin_id: solana`, `amount: 2600948` and `amount_per_share: 0.07973476639284999`. The holdings row has no explicit measurement date or denominator definition. | Treat the values as provider-reported. A matched history balance is a clue to holdings timing. [Crypto Treasury Holdings by Entity ID](https://docs.coingecko.com/reference/public-treasury-entity) |
| `/public_treasury/{id}/transaction_history` | Each relevant row carries `coin_id`, Unix milliseconds `date`, `holding_balance`, `holding_net_change`, and `source_url` when supplied. The closing balance is the comparison input. | Decode dates in UTC, retain source URLs, and check dates against the underlying issuer disclosure. `type` and net change alone cannot establish the trade composition of a treasury movement. [Crypto Treasury Transaction History](https://docs.coingecko.com/reference/public-treasury-transaction-history) |
| `/simple/price` | `ids=solana&vs_currencies=usd&include_last_updated_at=true` returned `solana.usd: 59.26` with `last_updated_at: 1796931229` in Unix **seconds**. | Quote time **2026-12-10 19:33:49 UTC**, 15.473 seconds before the recorded capture. Use this timestamp for quote freshness. [Simple Price](https://docs.coingecko.com/reference/simple-price) |

The 4 December SEC balance of **2,633,717 SOL equivalents** and the recorded CoinGecko quote of **$59.26/SOL** give **$156,074,069.42** by multiplication, matching fixture `f15`. This is an estimated gross value based on the stated holdings and quote, before liabilities and preferred claims. It values SOL equivalents at the same quote and does not assert a same-time observation. Display CoinGecko attribution near its data and estimates derived from it. Current code emits **Data powered by CoinGecko** with the API link. CoinGecko's published attribution guidance uses **Data provided by CoinGecko** with that link. Use the official wording where the plan requires it. [7 December 8-K, Item 8.01](https://www.sec.gov/Archives/edgar/data/1805526/000180552626000199/dfdv-20261207.htm) · [CoinGecko pricing and attribution](https://www.coingecko.com/en/api/pricing) · [CoinGecko API terms](https://www.coingecko.com/en/api_terms)

### Dated holdings comparisons

Differences are signed as **CoinGecko minus SEC**. The percentage divides by SEC holdings and uses full precision before display rounding.

| SEC measurement and amount | CoinGecko raw date and recorded balance | Issuer measurement behind the CoinGecko row | Signed gap | Exact-date verdict |
| --- | --- | --- | ---: | --- |
| 12 Aug 2026 · 2,311,523 | 12 Aug 2026 · 2,311,523 | 12 Aug · Q2 issuer release | 0 SOL (0.00%) | **Pass** for the disclosed balance. The row originates from the same disclosure. |
| 30 Sep 2026 · 2,549,137 | 28 Sep 2026 · 2,538,010 | **25 Sep** · 28 Sep disclosure, populated in the 8-K table | -11,127 SOL (-0.4365%) | **Unavailable** for 30 Sep. Earlier balance carried forward by five measurement days even though the record label is only two days earlier. |
| 4 Dec 2026 · 2,633,717 | 2 Nov 2026 · 2,600,948 | **30 Oct** · 2 Nov disclosure, populated in the 8-K table | -32,769 SOL (-1.2442%) | **Unavailable** for 4 Dec. Earlier balance carried forward by 35 measurement days, or 32 by record label. Provider balance is also outside 30-day freshness at capture. |

The September and December gaps quantify changes between different dates. They do not establish same-date provider agreement. The earliest and latest rows used here were verified against the original dated filings. The current runtime records `pass` for all three because it selects history on or before the requested date and compares only the relative difference. It also drops the history `source_url` during parsing, so the published generic CoinGecko link cannot independently explain the date mismatch. Preserve the two dates and original link and classify the earlier observations as carried-forward. [12 August Q2 results](https://www.sec.gov/Archives/edgar/data/1805526/000180552626000052/dfdv-exx991_2q26.htm) · [28 September 8-K](https://www.sec.gov/Archives/edgar/data/1805526/000180552626000119/dfdv-20260928.htm) · [Q3 results](https://www.sec.gov/Archives/edgar/data/1805526/000180552626000166/dfdv-exx991_3q26.htm) · [2 November 8-K](https://www.sec.gov/Archives/edgar/data/1805526/000180552626000147/dfdv-20261102.htm) · [7 December 8-K](https://www.sec.gov/Archives/edgar/data/1805526/000180552626000199/dfdv-20261207.htm)

### Implied shares

Divide the recorded **2,600,948 SOL** by **0.07973476639284999 SOL/share** from the same Solana line. This implies approximately **32,619,999 shares** on the provider's basis. Its holdings match the November-labelled history row, whose issuer balance is measured on 30 October. CoinGecko's per-share effective date and whether its denominator includes RSUs and vested options are unconfirmed. Apparent differences versus **32.8M** in August (**-0.55%**) or **40.3M** in September (**-19.06%**) are unmatched-basis arithmetic. The record does not identify how much of either gap comes from dates, rounding, or a definition difference. Neither comparison validates the issuer's adjusted share count. In the fixture, `call-20` produces the same-response values but the cross-source check skips the share comparison without an explicit unavailable result. [CoinGecko holdings reference](https://docs.coingecko.com/reference/public-treasury-entity) · [DFDV Q3 shareholder letter, p. 14](https://www.sec.gov/Archives/edgar/data/1805526/000180552626000166/dfdvq32026shareholderlet.htm)

## dfdvSOL pool verification

The issuer describes dfdvSOL as its branded liquid staking token issued by Sanctum. Sanctum's official registry independently identifies the exact mint and pool corresponding to the recording. The recorded pool owner's address matches Sanctum's deployed single-validator stake pool program. [Issuer shareholder letter](https://www.sec.gov/Archives/edgar/data/1805526/000180552626000005/fy2025shareholderletter.htm) · [Sanctum partnership](https://sanctum.so/blog/partnership-dfdv) · [Sanctum LST registry, dfdvSOL entry](https://raw.githubusercontent.com/igneous-labs/sanctum-lst-list/master/sanctum-lst-list.toml) · [Sanctum deployed programs](https://learn.sanctum.so/docs/for-developers/deployed-programs)

| Evidence | Recorded value |
| --- | --- |
| Pool | `pyZMBjpWsVjKANAYK5mpNbKiws2krjRPZ2N2UYCSnbP` |
| Pool mint | `sctmB7GPi5L2Q5G9tUSzXvhZ4YiDMEGcRov9KfArQpx` |
| Pool and validator-list owner | `SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY` |
| Validator list | `6rVhWZ2JnWd8L7Ar7mJTSBAvDSixpuNSiLYrMMnyDm3d`. One entry, capacity ten. |
| Reserve stake account | `CqVtn1fw7LJQ2u8oNd2KktYy19tZmQFjnNb1pCgKb7bX`, owned by Solana Stake Program. Raw balance **48.396510876 SOL**. |
| Validator vote account | `2iWXwF2Q5W6o7yntV2mkbxncB4rYHnX61y3NU8a8EFMJ` |
| Validator-list balances | **2,179,973.865824235 SOL** active, **0 SOL** transient, status **0** (active). |
| Pool total | **2,180,022.261490511 SOL** from the pool state. |
| Finalized RPC context | Initial account lookup slot **479,918,698**. Batched pool, validator list and reserve slot **479,918,699**. |
| Read evidence time | Fixture uses capture time **2026-12-10 19:34:04.473 UTC** as the read-time proxy. Raw responses supply slots, without a separate per-call wall-clock time. |
| Epoch | Pool last-update and validator-entry last-update **1110**. Current network epoch at read is **unavailable** from this recording. No `getEpochInfo` response was recorded. |

The independent read decoded account bytes and checked the list owner and account tags against the stake-pool layout. Concentration uses the sum of **active plus transient** lamports for all entries in the recorded validator list. A listed inactive entry with positive stake would count under the current calculation. Zero balances contribute nothing. Reserve is excluded and published separately as raw account lamports. The pool-state total is a separate figure. Subtracting listed stake and raw reserve from it leaves a **0.000844600 SOL** difference in magnitude. The evidence here does not reconcile that difference or the reserve's rent treatment. [SPL stake-pool layout](https://github.com/solana-program/stake-pool/blob/main/program/src/state.rs) · [Solana getMultipleAccounts](https://solana.com/developers/docs/rpc/http/getmultipleaccounts) · [Solana getEpochInfo](https://solana.com/developers/docs/rpc/http/getepochinfo)

| Metric | Recomputed from 2,179,973.865824235 SOL of recorded validator-list stake |
| --- | ---: |
| Top validator share | **100%** |
| Top five share | **100%** |
| HHI, sum of squared fractional shares | **1.00** on the 0–1 scale |

The fixture's 100% is supported for **pool-wide validator-list stake** under this denominator. The pool can hold SOL from other depositors and DFDV can hold SOL outside it. Corporate treasury concentration requires separate custody and delegation evidence. HHI is an index. The fixture renders its `fraction` as 100%, so the evidence view should render **1.00** and label the scale. The published pool check exposes address, mint, an `epoch` field and read time. Kyzer should retain slot, owner, linked accounts, stake operands, and current network epoch or a raw capture reference, and label the existing epoch value as **pool last update**. [Current stake-pool reader](https://github.com/kyzer1023/Census/blob/5a5fc50/backend/src/tools/stake-pool.ts) · [Current pool check](https://github.com/kyzer1023/Census/blob/5a5fc50/backend/src/verify/checks.ts)

## Outstanding MVP checks

- **Run and demo.** The repository contains a scripted fixture and captured API/RPC inputs. Neither README identifies a confirmed deployment or a completed model-run artifact. Obtain a completed DFDV report and its API envelope, then verify source passages, dated corroboration, badges and unavailable tool behavior against the [benchmark](dfdv-validation.md).
- **Phone and README.** The README explains the three source types, the fixture and manual badge policy. Update its verification section with the criteria link after Kyzer adopts the date gate. In the deployed **See evidence** view, check measurement versus publication and retrieval times, stale and recorded labels, original CoinGecko source links and attribution, HHI rendering and the pool-wide scope.
- **Other SOL treasuries.** The recording includes 24 directory entries, but no completed comparable report for another company was available. Spot-check a small sample after the DFDV run passes, using the same issuer/date/denominator rules. Record a missing filing or comparison explicitly.
