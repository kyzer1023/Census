import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { dfdvFilings, dfdvProfile } from "../src/companies/profiles.ts";
import { parseConfig } from "../src/config.ts";
import { sourceRecomputation } from "../src/verify/checks.ts";
import { filingMatch } from "../src/tools/evidence.ts";
import { createServices } from "../src/tools/services.ts";
import { createToolSession } from "../src/tools/session.ts";
import { replayRecordings } from "../scripts/recordings.ts";

const config = parseConfig({});
const replay = replayRecordings(config.solanaRpcUrl);

test("SEC companies require issuer identity even when another issuer has the directory ticker", async () => {
  const requested: string[] = [];
  const services = createServices(config, { fetch: async input => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/company_tickers.json")) return Response.json({
      0: { ticker: "HODL", cik_str: 1838028, title: "VanEck Bitcoin ETF" },
      1: { ticker: "STKE", cik_str: 1846839, title: "SOL Strategies Inc." },
      2: { ticker: "BTC", cik_str: 2015034, title: "Grayscale Bitcoin Mini Trust ETF" },
      3: { ticker: "SKYA", cik_str: 1737995, title: "SkyAI, Inc." },
    });
    requested.push(url.pathname);
    return Response.json({ filings: { recent: {
      accessionNumber: [], filingDate: [], reportDate: [], form: [], primaryDocument: [],
    } } });
  } });
  const company = (name: string, ticker: string) =>
    createToolSession({ company: { id: ticker.toLowerCase(), name, ticker } }, services, () => false);
  const strategies = company("SOL Strategies", "HODL");
  for (const ticker of ["HODL", "STKE"]) {
    const listing = await strategies.call("sec_list_filings", { ticker }, "agent");
    assert.equal(listing.status, "ok");
    assert.deepEqual(listing.data, { cik: "1846839", ticker: "STKE", filings: [] });
  }
  assert.equal((await strategies.call("sec_list_filings", { cik: "1838028" }, "agent")).status, "invalid");
  assert.equal((await strategies.call("sec_fetch_document", {
    url: "https://www.sec.gov/Archives/edgar/data/1838028/000183802826000012/test.htm",
  }, "agent")).status, "invalid");
  const sky = company("SkyAI Inc (formerly Sharps Technology)", "SKYA");
  assert.equal((await sky.call("sec_list_filings", {}, "agent")).status, "ok");
  for (const [name, ticker] of [["Phoenix Group PLC", "PHX"], ["Brooker Group", "BTC"]]) {
    const session = company(name, ticker);
    assert.deepEqual(await session.call("sec_list_filings", { ticker }, "agent"), {
      status: "unsupported", message: "No SEC registrant for this company.",
    });
    assert.equal(session.toolCalls[0].status, "unsupported");
    assert.equal(session.unavailable.size, 0);
  }
  assert.deepEqual(requested, ["/submissions/CIK0001846839.json", "/submissions/CIK0001737995.json"]);
});

test("filing evidence rejects passages that clip a number and accepts full numeric tokens", () => {
  const datePassage = "As of September 30, 2026";
  const claim = { asOf: "2026-09-30", datePassage };
  const filing = datePassage + ", holdings were 2,633,717 SOL and the SOL price was $120.34.";
  for (const [passage, value] of [
    ["holdings were 2,633", "2633"],
    ["holdings were 2,633,", "2633"],
    ["717 SOL", "717"],
    ["price was $12", "12"],
    ["price was $120", "120"],
    ["34.", "34"],
  ]) assert.equal(filingMatch(filing, { ...claim, passage, value }).passageFound, false, passage);
  assert.deepEqual(filingMatch(filing, { ...claim, passage: "price was $120.34", value: "120.34" }),
    { passageFound: true, valueFound: true, dateFound: true, dateBound: true });
  assert.equal(filingMatch(filing + " Another company held 717 SOL.", {
    ...claim, passage: "717 SOL", value: "717",
  }).passageFound, true);
});

test("filing evidence requires the cited passage to contain the complete number mention", () => {
  const datePassage = "As of September 30, 2026";
  const claim = { asOf: "2026-09-30", datePassage };
  const filing = datePassage + ", there were 32.8 million shares outstanding, adjusted shares were 32.8M, " +
    "the net change,−938 SOL, and reserves, $1.2bn, appeared next to the yield of 4.5% and a charge of $-.5. " +
    "An unrelated count was 938.";
  const cases: [passage: string, value: string, valueFound: boolean][] = [
    ["million shares outstanding", "32800000", false],
    ["there were 32.8", "32.8", false],
    ["there were 32.8", "32800000", false],
    ["32.8 million shares", "32800000", true],
    ["adjusted shares were 32.8", "32.8", false],
    ["adjusted shares were 32.8", "32800000", false],
    ["adjusted shares were 32.8M", "32800000", true],
    ["938 SOL", "938", false],
    ["938 SOL", "-938", false],
    ["−938 SOL", "-938", true],
    ["reserves, $1.2", "1.2", false],
    ["reserves, $1.2", "1200000000", false],
    ["1.2bn", "1200000000", false],
    ["$1.2bn", "1200000000", true],
    ["the yield of 4.5", "4.5", false],
    ["the yield of 4.5%", "938", false],
    ["the yield of 4.5%", "4.5", true],
    ["charge of $-.5", "5", false],
    ["charge of $-.5", "-0.5", true],
  ];
  for (const [passage, value, valueFound] of cases) {
    assert.equal(filingMatch(filing, { ...claim, passage, value }).valueFound, valueFound, `${passage} with value ${value}`);
  }
  assert.equal(filingMatch(filing + " Another balance was 938 SOL.", {
    ...claim, passage: "938 SOL", value: "938",
  }).valueFound, true);
});

test("Selina's five handoff passages bind to their filing dates", async () => {
  const { manualVerificationHandoff: handoff } = JSON.parse(readFileSync(
    new URL("../../docs/research/dfdv-evidence.json", import.meta.url), "utf8"));
  const services = createServices(config, { fetch: replay });
  for (const record of handoff.records) {
    const passage = handoff.passages[record.passageId];
    const support = handoff.passages[record.datePassageId];
    const url = passage.sourceId === "dfdv-q3-results" ? dfdvFilings.earnings : dfdvFilings.letter;
    const result = await services.sec.document(url);
    assert.equal(result.status, "ok");
    // The Q2 release is not recorded. The same dated August balance is in the Q3 letter.
    const cited = passage.sourceId === "dfdv-q2-results" ? "August 12, 2026 (Q2’26 Update) 2,311,523" : passage.text;
    const match = filingMatch(result.data.text, {
      measure: record.measure, value: record.value, asOf: record.measuredAt, passage: cited, datePassage: support?.text,
    }, result.data.tables);
    assert.deepEqual(match, { passageFound: true, valueFound: true, dateFound: true, dateBound: true }, record.metricId);
  }
});

test("a respectively sentence still requires the citation to name its date", () => {
  const passage = "32.8 million and 40.3 million adjusted shares, respectively.";
  const filing = "The August 12 and September 30, 2026 calculations use approximately " + passage;
  const quote = { passage, asOf: "2026-09-30", value: "40300000" };
  assert.deepEqual(filingMatch(filing, quote),
    { passageFound: true, valueFound: true, dateFound: false, dateBound: false });
  assert.equal(filingMatch(filing, { ...quote, passage: filing }).dateBound, true);
});

test("filing dates follow the full sentence or row when a citation clips a date-value pair", () => {
  const sentence = "The company held 100 SOL on June 30, 2026 and 200 SOL on September 30, 2026.";
  const wrong = { passage: "June 30, 2026 and 200 SOL", value: "200", asOf: "2026-06-30", unit: "SOL" as const };
  for (const tables of [[], [[sentence]]]) {
    assert.deepEqual(filingMatch(sentence, wrong, tables),
      { passageFound: true, valueFound: true, dateFound: true, dateBound: false });
    assert.equal(filingMatch(sentence, { ...wrong, passage: "200 SOL on September 30, 2026",
      asOf: "2026-09-30" }, tables).dateBound, true);
  }
});

test("filing evidence pairs date and value lists in either order", () => {
  for (const sentence of [
    "100 SOL and 200 SOL as of June 30, 2026 and September 30, 2026, respectively.",
    "As of June 30, 2026 and September 30, 2026, holdings were 100 SOL and 200 SOL, respectively.",
    "100 SOL and 200 SOL as of June 30, 2026 and September 30, 2026.",
    "June 30, 2026 and September 30, 2026: 100 SOL and 200 SOL.",
  ]) {
    for (const [value, asOf, binds] of [
      ["100", "2026-06-30", true], ["200", "2026-09-30", true], ["100", "2026-09-30", false], ["200", "2026-06-30", false],
    ] as const) {
      assert.equal(filingMatch(sentence, { passage: sentence, value, asOf, unit: "SOL" }).dateBound, binds);
    }
  }
});

test("filing comparisons bind values only to dates in their own clauses", () => {
  const comparison = "As of June 30, 2026, we held 100 SOL, compared with 200 SOL at the end of the previous quarter.";
  const interval = "Between June 30, 2026 and September 30, 2026, holdings reached 200 SOL, up from 100 SOL";
  const datedComparison = "As of June 30, 2026, we held 100 SOL, versus 200 SOL on March 31, 2026.";
  const ambiguous = "As of June 30, 2026, the report discussed 100 SOL and 200 SOL.";
  for (const [passage, value, asOf, dateBound] of [
    [comparison, "100", "2026-06-30", true],
    [comparison, "200", "2026-06-30", false],
    [interval, "200", "2026-06-30", false],
    [datedComparison, "100", "2026-06-30", true],
    [datedComparison, "200", "2026-03-31", true],
    [datedComparison, "200", "2026-06-30", false],
    [ambiguous, "100", "2026-06-30", false],
  ] as const) {
    assert.deepEqual(filingMatch(passage, { passage, value, asOf, unit: "SOL" }),
      { passageFound: true, valueFound: true, dateFound: true, dateBound }, passage + " (" + value + ")");
  }
});

test("a table row can bind to its single dated header", () => {
  const datePassage = "As of June 30, 2026";
  const passage = "SOL holdings 200";
  const claim = { passage, datePassage, value: "200", asOf: "2026-06-30", unit: "SOL" as const };
  const filing = datePassage + " " + passage;
  assert.equal(filingMatch(filing, claim, [[datePassage, passage]]).dateBound, true);
  assert.equal(filingMatch(filing, claim, [[passage]]).dateBound, false);
});

test("an intervening dated data row blocks date inheritance from the table header", () => {
  const header = "As of September 30, 2026";
  const passage = "SOL collateral held 200";
  const claim = { passage, value: "200", unit: "SOL" as const };
  for (const row of ["Original loan maturity: June 30, 2026", "As of June 30, 2026 $ 50"]) {
    const rows = [header, row, passage];
    for (const [asOf, datePassage] of [["2026-06-30", row], ["2026-09-30", header]]) {
      assert.equal(filingMatch(rows.join(" "), { ...claim, asOf, datePassage }, [rows]).dateBound, false);
    }
  }
  const rows = [header, passage];
  assert.equal(filingMatch(rows.join(" "), {
    ...claim, asOf: "2026-09-30", datePassage: header,
  }, [rows]).dateBound, true);
});

test("one balance-sheet row date applies across its columns", () => {
  const passage = "Balance, June 30, 2026 899,431 $ 141,912,320 352,543 $ 51,637,122 4,000 $ 289,639 " +
    "1,084,176 $ 166,415,463 2,340,150 $ 360,254,544";
  const claim = { passage, value: "2340150", asOf: "2026-06-30", unit: "SOL" as const };
  assert.equal(filingMatch(passage, claim, [[passage]]).dateBound, true);
  assert.equal(filingMatch(passage, claim).dateBound, false);
});

test("a dated caption applies only to the table that follows it", () => {
  const caption = "The following table presents the Company's digital assets holdings as of September 30, 2026:";
  const rows = ["Quantity Quantity Staked Cost Basis (in thousands) Fair Value (in thousands)",
    "SOL(1) 1,911,358 1,733,490 $ 386,835 $ 225,636", "Locked PIPE SOL 217,741 217,741 46,335 25,704",
    "Total digital assets 2,129,099 1,951,231 $ 433,170 $ 251,340"];
  const table = rows.join(" ");
  const passage = caption + " " + table;
  const claim = { passage, value: "2129099", asOf: "2026-09-30", unit: "SOL" as const };
  assert.equal(filingMatch(passage, claim, [rows]).dateBound, true);
  assert.equal(filingMatch(passage, { ...claim, passage: rows[3], datePassage: caption }, [rows]).dateBound, true);
  const unrelated = caption + " An unrelated sentence separates the caption and the data. " + table;
  assert.equal(filingMatch(unrelated, { ...claim, passage: rows[3], datePassage: caption }, [rows]).dateBound, false);
  const valueBearing = "The company held 500 SOL as of September 30, 2026:";
  assert.equal(filingMatch(valueBearing + " " + table, {
    ...claim, passage: rows[3], datePassage: valueBearing,
  }, [rows]).dateBound, false);
});

test("a multi-date caption binds only to a matching value column by position", () => {
  const datePassage = "The following table presents holdings as of June 30, 2026 and as of September 30, 2026:";
  const passage = "SOL holdings 100 200";
  const rows = ["First date Second date", passage];
  const filing = datePassage + " " + rows.join(" ");
  for (const [value, asOf, dateBound] of [
    ["100", "2026-09-30", false], ["200", "2026-06-30", false],
    ["100", "2026-06-30", true], ["200", "2026-09-30", true],
  ] as const) {
    assert.equal(filingMatch(filing, { passage, datePassage, value, asOf, unit: "SOL" }, [rows]).dateBound, dateBound);
  }
  for (const ambiguousRow of ["SOL holdings 200", "SOL holdings $100 200 300",
    "SOL holdings (1) 200 -", "SOL holdings 100 N/A 200"]) {
    const rows = ["First date Second date", ambiguousRow];
    assert.equal(filingMatch(datePassage + " " + rows.join(" "), {
      passage: ambiguousRow, datePassage, value: "200", asOf: "2026-09-30", unit: "SOL",
    }, [rows]).dateBound, false, ambiguousRow);
  }
});

test("filing units recognize SOL per fully diluted share and other qualified shares", () => {
  for (const basis of ["fully diluted", "basic", "diluted", "adjusted"]) {
    const passage = "As of June 30, 2026, the issuer reported 0.25 SOL per " + basis + " share.";
    const claim = { passage, value: "0.25", asOf: "2026-06-30" };
    assert.equal(filingMatch(passage, { ...claim, unit: "SOL_per_share" }).dateBound, true);
    assert.equal(filingMatch(passage, { ...claim, unit: "SOL" }).valueFound, false);
  }
});

test("filing numbers reject adjacent unit and currency conflicts even outside the citation", () => {
  for (const [amount, passage, value, unit, binds] of [
    ["200 shares outstanding", "200", "200", "SOL", false],
    ["200 shares outstanding", "200 shares", "200", "shares", true],
    ["200 million dollars", "200 million", "200000000", "SOL", false],
    ["$200 million", "$200 million", "200000000", "SOL", false],
    ["$200 million", "$200 million", "200000000", "USD", true],
    ["€200", "€200", "200", "USD", false],
    ["£200", "£200", "200", "USD", false],
    ["200", "200", "200", "SOL", true],
  ] as const) {
    const datePassage = "As of June 30, 2026";
    const sentence = datePassage + ", the company reported " + amount + ".";
    const match = filingMatch(sentence, { passage, datePassage, value, unit, asOf: "2026-06-30" });
    assert.equal(match.valueFound && match.dateBound, binds, amount + " as " + unit);
  }
});

test("dated outstanding share clauses bind within a row that separately lists redeemable shares", () => {
  const september = "61,438,645 shares issued and 57,061,210 outstanding as of September 30, 2026";
  const december = "43,744,207 shares issued and outstanding as of December 31, 2025";
  const row = "Class A common stock, $0.001 par value; 800,000,000 shares authorized; " +
    september + " and " + december +
    " (excluding 3,674,008 and 0 shares subject to possible redemption as of September 30, 2026 and December 31, 2025, respectively)";
  const tables = [[row]];
  for (const [passage, value, asOf] of [
    [september, "57061210", "2026-09-30"], [december, "43744207", "2025-12-31"],
  ]) {
    const claim = { passage, asOf, value, unit: "shares" as const };
    assert.equal(filingMatch(row, claim, tables).dateBound, true);
    assert.equal(filingMatch(row, { ...claim, asOf: asOf === "2026-09-30" ? "2025-12-31" : "2026-09-30" }, tables).dateBound, false);
  }
  assert.equal(filingMatch(row, {
    passage: row, value: "43744207", asOf: "2026-09-30", unit: "shares",
  }, tables).dateBound, false);
});

test("SEC rejects URLs outside its allowlist before sending a request, and never follows redirects", async () => {
  const accessed: string[] = [];
  const session = createToolSession(dfdvProfile(config), createServices(config, {
    fetch: async (input, init) => {
      accessed.push(String(input));
      assert.equal(init?.redirect, "manual");
      assert.match(new Headers(init?.headers).get("user-agent") ?? "", /research@example\.com/);
      return new Response(null, { status: 302, headers: { location: "https://unrelated.example/secret" } });
    },
  }), () => false);
  for (const url of [
    "http://www.sec.gov/Archives/edgar/data/1805526/000180552626000166/dfdv-exx991_3q26.htm",
    dfdvFilings.earnings.replace("www.sec.gov", "www.sec.gov.unrelated.example"),
    dfdvFilings.earnings.replace("www.sec.gov", "root@www.sec.gov"),
    dfdvFilings.earnings + "?key=value", dfdvFilings.earnings + "#section",
    dfdvFilings.earnings.replace("1805526/", "555/"),
    dfdvFilings.earnings.replace("dfdv-exx991_3q26", "..%2fdfdv-exx991_3q26"),
  ]) assert.equal((await session.call("sec_fetch_document", { url }, "agent")).status, "invalid");
  assert.equal(accessed.length, 0);
  const result = await session.call("sec_fetch_document", { url: dfdvFilings.earnings }, "agent");
  assert.equal(result.status, "unavailable");
  assert.equal(result.error.code, "http_error");
  assert.deepEqual(accessed, [dfdvFilings.earnings]);
});

test("the SEC document reader caches a success, classifies timeouts and expires cached failures", async () => {
  let now = 0;
  let calls = 0;
  const secret = "fake-private-transport-data";
  const services = createServices(config, { now: () => now, timeoutMs: 20, fetch: async (input, init) => {
    if (String(input) === dfdvFilings.earnings) {
      calls++;
      if (calls === 1) return new Promise(() => {});
      if (calls === 3) return new Response(secret, { status: 403 });
    }
    return replay(input, init);
  } });
  const first = await services.sec.document(dfdvFilings.earnings);
  assert.equal(first.status, "unavailable");
  assert.equal(first.error.code, "timeout");
  assert.deepEqual(await services.sec.document(dfdvFilings.earnings), first);
  now += 15_000;
  const second = await services.sec.document(dfdvFilings.earnings);
  assert.equal(second.status, "ok");
  assert.equal(second.data.filingDate, "2026-11-12");
  assert.match(second.data.text, /2,549,137/);
  assert.deepEqual(await services.sec.document(dfdvFilings.earnings), second);
  assert.equal(calls, 2);
  now += 3_600_000;
  const third = await services.sec.document(dfdvFilings.earnings);
  assert.equal(third.status, "unavailable");
  assert.equal(third.error.code, "unauthorized");
  assert.doesNotMatch(JSON.stringify(third), new RegExp(secret));
});

test("treasury history selects the dated balance, preserves attribution and caches treasury reads", async () => {
  let now = Date.parse("2026-12-10T19:34:05Z");
  const calls: string[] = [];
  const session = createToolSession(dfdvProfile(config), createServices(config, {
    now: () => now,
    fetch: (input, init) => { calls.push(new URL(String(input)).pathname); return replay(input, init); },
  }), () => false);
  const treasury = await session.call("coingecko_treasury", { entityId: "defi-dev" }, "agent");
  assert.equal(treasury.status, "ok");
  assert.equal(treasury.figures.length, 2);
  const [holding, share] = treasury.figures;
  assert.ok(holding.kind === "input" && share.kind === "input");
  assert.equal(holding.measuredAt, "2026-10-30");
  assert.equal(holding.source.recordDate, "2026-11-02");
  assert.equal(holding.publishedAt, "2026-11-02");
  assert.equal(holding.retrievedAt, "2026-12-10T19:34:05.000Z");
  assert.equal(holding.value, "2600948");
  assert.equal(share.value, "0.07973476639284999");
  assert.equal(share.measuredAt, null);
  assert.equal(share.publishedAt, null);
  assert.equal(share.retrievedAt, holding.retrievedAt);
  assert.equal(share.source.recordDate, undefined);
  assert.match(share.label, /effective date and share basis unconfirmed/);
  assert.equal(holding.attribution?.text, "Data provided by CoinGecko");
  const history = await session.call("coingecko_holdings_history", { entityId: "defi-dev", asOf: "2026-09-30" }, "agent");
  assert.equal(history.status, "ok");
  const [record] = history.figures;
  assert.ok(record.kind === "input");
  assert.ok(record.source.recordDate && record.source.recordDate <= "2026-09-30");
  assert.match(record.source.disclosureUrl ?? "", /^https:\/\//);
  assert.notEqual(record.value, holding.value);
  assert.equal(calls.length, 2);
  now += 300_000;
  assert.equal((await session.call("coingecko_treasury", { entityId: "defi-dev" }, "agent")).status, "ok");
  assert.equal(calls.length, 4);
});

test("the CoinGecko treasury emits no undated figures when transaction history is unavailable", async () => {
  const session = createToolSession(dfdvProfile(config), createServices(config, {
    fetch: (input, init) => String(input).endsWith("/transaction_history")
      ? Promise.resolve(new Response(null, { status: 503 })) : replay(input, init),
  }), () => false);
  const result = await session.call("coingecko_treasury", { entityId: "defi-dev" }, "agent");
  assert.equal(result.status, "unavailable");
  assert.equal(result.error.code, "http_error");
  assert.deepEqual([...session.unavailable.keys()], ["coingecko_treasury"]);
  assert.equal(session.toolCalls[0].status, "unavailable");
  assert.deepEqual(session.toolCalls[0].figureIds, []);
  assert.equal(session.figures.size, 0);
});

test("filing extraction accepts only measures backed by a filing", async () => {
  const session = createToolSession(dfdvProfile(config), createServices(config, { fetch: replay }), () => false);
  const document = await session.call("sec_fetch_document", { url: dfdvFilings.earnings }, "agent");
  assert.equal(document.status, "ok");
  const data = document.data;
  assert.ok(data && typeof data === "object" && "documentId" in data);
  const extract = {
    documentId: data.documentId, label: "September SOL and equivalents", unit: "SOL", value: "2549137",
    asOf: "2026-09-30", passage: "Total SOL and SOL equivalents increased to 2,549,137 at September 30",
  };
  for (const measure of ["pool_validator_concentration", "coingecko_sol_per_share", "gross_treasury_usd"]) {
    assert.equal((await session.call("sec_extract_figure", { ...extract, measure }, "agent")).status, "invalid");
  }
  const filing = await session.call("sec_extract_figure", { ...extract, measure: "sol_holdings" }, "agent");
  assert.equal(filing.status, "ok");
});

test("re-extracting the same filing citation keeps a corrected label and reporter", async () => {
  const session = createToolSession(dfdvProfile(config), createServices(config, { fetch: replay }), () => false);
  const document = await session.call("sec_fetch_document", { url: dfdvFilings.letter }, "agent");
  assert.equal(document.status, "ok");
  assert.ok(document.data && typeof document.data === "object" && "documentId" in document.data);
  const original = {
    documentId: document.data.documentId, label: "August SOL", measure: "sol_holdings", unit: "SOL",
    value: "2311523", asOf: "2026-08-12", passage: "August 12, 2026 (Q2’26 Update) 2,311,523",
  };
  const results = [];
  for (const args of [original, { ...original, label: "August SOL and equivalents" },
    { ...original, label: "August SOL and equivalents", reportedBy: "DFDV" }]) {
    const result = await session.call("sec_extract_figure", args, "agent");
    assert.equal(result.status, "ok");
    const [figure] = result.figures;
    assert.equal(figure.kind, "input");
    assert.equal(sourceRecomputation(result.figures, session).outcome, "pass");
    results.push([figure.label, figure.reportedBy]);
  }
  assert.deepEqual(results, [
    ["August SOL", undefined], ["August SOL and equivalents", undefined], ["August SOL and equivalents", "DFDV"],
  ]);
});

test("a CoinGecko quote using milliseconds in its seconds field returns invalid_response with no figure", async () => {
  const now = Date.parse("2026-12-10T00:00:00.000Z");
  const session = createToolSession(dfdvProfile(config), createServices(config, {
    fetch: async () => Response.json({ solana: { usd: 60, last_updated_at: now } }),
    now: () => now,
  }), () => false);
  const result = await session.call("coingecko_sol_price", {}, "agent");
  assert.equal(result.status, "unavailable");
  assert.equal(result.error.code, "invalid_response");
  assert.equal(session.figures.size, 0);
  assert.deepEqual(session.toolCalls[0].figureIds, []);
});

test("calculation accepts only derived measures", async () => {
  const session = createToolSession(dfdvProfile(config), createServices(config, { fetch: replay }), () => false);
  const quote = await session.call("coingecko_sol_price", {}, "agent");
  assert.equal(quote.status, "ok");
  const calculation = { label: "Calculation", unit: "fraction", expression: "price / price",
    inputs: { price: quote.figures[0].id } };
  for (const measure of ["pool_validator_concentration", "coingecko_sol_per_share", "adjusted_common_shares"]) {
    assert.equal((await session.call("calculate", { ...calculation, measure }, "agent")).status, "invalid");
  }
  assert.equal((await session.call("calculate", { ...calculation, measure: "relative_difference" }, "agent")).status, "ok");
});

test("Forward's dollar loan cannot back SOL holdings or a treasury valuation formed by adding SOL", async () => {
  const url = "https://www.sec.gov/Archives/edgar/data/38264/000168316826008965/forward_8k.htm";
  const passage = "On November 16, 2026 (the “Borrowing Date”), the Company borrowed $50,000,000 under the Facility (the “Loan”).";
  const profile = { company: { id: "fwdi-us", name: "Forward Industries", ticker: "FWDI", secCik: "38264" } };
  const session = createToolSession(profile, createServices(config, { fetch: async input => String(input) === url
    ? new Response(passage) : new Response(null, { status: 404 }) }), () => false);
  const result = await session.call("sec_fetch_document", { url }, "agent");
  assert.equal(result.status, "ok");
  assert.ok(result.data && typeof result.data === "object" && "documentId" in result.data);
  const extract = { documentId: result.data.documentId, label: "Forward loan", value: "50000000", asOf: "2026-11-16", passage };
  assert.equal((await session.call("sec_extract_figure", { ...extract, measure: "sol_holdings", unit: "USD" }, "agent")).status, "invalid");
  const loan = await session.call("sec_extract_figure", { ...extract, measure: "other", unit: "USD" }, "agent");
  assert.equal(loan.status, "ok");
  assert.equal(sourceRecomputation(loan.figures, session).outcome, "pass");
  const holdings = await session.call("sec_extract_figure", { ...extract, measure: "sol_holdings", unit: "SOL" }, "agent");
  assert.equal(holdings.status, "ok");
  assert.equal(sourceRecomputation(holdings.figures, session).outcome, "fail");
  const valuation = { label: "Gross treasury USD", measure: "gross_treasury_usd", unit: "USD",
    expression: "sol + sol", inputs: { sol: holdings.figures[0].id } };
  assert.equal((await session.call("calculate", valuation, "agent")).status, "invalid");
  const sum = await session.call("calculate", { ...valuation, measure: "other", unit: "SOL" }, "agent");
  assert.equal(sum.status, "ok");
  const relabelled = sum.figures.map(figure => ({ ...figure, measure: "gross_treasury_usd", unit: "USD" } as const));
  const check = sourceRecomputation([...relabelled, ...holdings.figures], session);
  assert.equal(check.check, "source_recomputation");
  assert.deepEqual(check.evidence.mismatches.map(mismatch => mismatch.figureId), [relabelled[0].id, holdings.figures[0].id]);
});

test("the Solana tool reads only the pool configured on the company profile", async () => {
  let requests = 0;
  const services = createServices(config, { fetch: (input, init) => {
    requests++;
    return replay(input, init);
  } });
  const profile = dfdvProfile(config);
  const withoutPool = createToolSession({ company: profile.company }, services, () => false);
  const configured = createToolSession(profile, services, () => false);
  assert.equal((await withoutPool.call("solana_stake_pool", { poolAddress: config.stakePoolAddress }, "agent")).status, "invalid");
  assert.equal((await configured.call("solana_stake_pool", { poolAddress: "11111111111111111111111111111111" }, "agent")).status, "invalid");
  assert.equal(requests, 0);
  assert.equal((await configured.call("solana_stake_pool", { poolAddress: config.stakePoolAddress }, "agent")).status, "ok");
});
